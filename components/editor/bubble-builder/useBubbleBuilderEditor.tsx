"use client";

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { useUnsavedChangesWarning } from "@/components/project/hooks/useUnsavedChangesWarning";
import { createBubbleDecorationLayer, createBubbleFamilyDesignSpec, crossesBubbleStretch, generateBubbleAsset, getBubbleDecorationContentRect, getBubbleDecorationLayers, getBubbleRadiusMax, getBubbleTextColorForFill, getBubbleVariantGeometry, getOpaqueContentBox, rectsOverlap, type BubbleDecorationContentBox, type BubbleDecorationSourceSize, type BubbleDecorationTransform, type BubbleFamilyDesignSpec } from "@/lib/theme/bubbleBuilder";
import { materializeFile } from "@/lib/theme/project/materializeFile";
import { BubbleBuilderEditorProps, DecorationFiles, BubbleCanvasResize } from "./types";
import { useDesktopShell, decorationMimeTypes, getBubbleEditSignature, clampNumber } from "./builderUtils";

export function useBubbleBuilderEditor({ side, variant, platform, initialSpec, initialDecorationFiles, onApply, onDecorationReadPendingChange, active = true, ref, onClose, closeOnApply = true }: BubbleBuilderEditorProps) {
  const [spec, setSpec] = useState(() => initialSpec ?? createBubbleFamilyDesignSpec(side));
  const [decorationFiles, setDecorationFiles] = useState<DecorationFiles>({});
  const [decorationUrls, setDecorationUrls] = useState<Partial<Record<string, string>>>({});
  const [decorationSizes, setDecorationSizes] = useState<Partial<Record<string, BubbleDecorationSourceSize>>>({});
  // 원본 안에서 실제 그림이 차지하는 자리. 클릭 판정·경고·선택 표시가 이걸 본다.
  const [decorationContentBoxes, setDecorationContentBoxes] = useState<Partial<Record<string, BubbleDecorationContentBox>>>({});
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [isApplying, setIsApplying] = useState(false);
  const [error, setError] = useState<string>();
  const [dragActive, setDragActive] = useState(false);
  const [activeTab, setActiveTab] = useState<"bubble" | "decoration">("decoration");
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);
  const isDesktop = useDesktopShell();
  const baselineRef = useRef("");
  // FileList는 입력 순서가 곧 레이어 z-order다. 파일별 읽기 시간이 달라도 그 순서로 반영한다.
  const decorationCommitQueueRef = useRef<Promise<void>>(Promise.resolve());
  const pendingDecorationReadsRef = useRef(0);
  const [pendingDecorationReads, setPendingDecorationReads] = useState(0);

  const updatePendingDecorationReads = useCallback((next: number) => {
    pendingDecorationReadsRef.current = next;
    setPendingDecorationReads(next);
    onDecorationReadPendingChange?.(next > 0);
  }, [onDecorationReadPendingChange]);

  const layers = useMemo(() => spec.design.decorations ?? [], [spec.design.decorations]);
  useUnsavedChangesWarning(pendingDecorationReads > 0);
  useEffect(() => () => onDecorationReadPendingChange?.(false), [onDecorationReadPendingChange]);

  const materializeDecorationFile = useCallback(async (file: File | undefined) => {
    if (!file) return null;
    if (!decorationMimeTypes.has(file.type)) {
      setError("PNG, JPG 또는 WebP 이미지 파일을 사용해 주세요.");
      return null;
    }
    try {
      return await materializeFile(file);
    } catch (error) {
      console.error(error);
      setError("이미지 파일을 읽지 못했습니다. 파일을 다시 선택해 주세요.");
      return null;
    }
  }, []);

  const commitDecorationFile = useCallback((materialized: File) => {
    const layer = createBubbleDecorationLayer(crypto.randomUUID(), materialized.name);
    setDecorationFiles((current) => ({ ...current, [layer.id]: materialized }));
    setSpec((current) => ({
      ...current,
      design: { ...current.design, decorations: [...(current.design.decorations ?? []), layer] },
      updatedAt: Date.now(),
    }));
    setSelectedLayerId(layer.id);
    setError(undefined);
  }, []);

  const enqueueDecorationFile = useCallback((file: File | undefined) => {
    updatePendingDecorationReads(pendingDecorationReadsRef.current + 1);
    // 읽기는 선택 순간 모두 시작한다. 순서를 보존해야 하는 것은 완료된 결과를 state에
    // 붙이는 단계뿐이다.
    const materialization = materializeDecorationFile(file);
    const task = decorationCommitQueueRef.current
      .then(() => materialization)
      .then((materialized) => {
        if (materialized) commitDecorationFile(materialized);
      });
    // 예기치 못한 예외가 나도 뒤에 고른 파일은 계속 처리한다.
    decorationCommitQueueRef.current = task.catch(() => undefined);
    const settle = () => {
      updatePendingDecorationReads(Math.max(0, pendingDecorationReadsRef.current - 1));
    };
    void task.then(settle, settle);
    return task;
  }, [commitDecorationFile, materializeDecorationFile, updatePendingDecorationReads]);

  const removeLayer = useCallback((layerId: string) => {
    setSpec((current) => ({
      ...current,
      design: { ...current.design, decorations: (current.design.decorations ?? []).filter((layer) => layer.id !== layerId) },
      updatedAt: Date.now(),
    }));
    setDecorationFiles((current) => {
      const next = { ...current };
      delete next[layerId];
      return next;
    });
    setSelectedLayerId((current) => (current === layerId ? null : current));
  }, []);

  const patchLayer = useCallback((layerId: string, patch: Partial<BubbleDecorationTransform>) => {
    setSpec((current) => ({
      ...current,
      design: {
        ...current.design,
        decorations: (current.design.decorations ?? []).map((layer) => (layer.id === layerId ? { ...layer, ...patch } : layer)),
      },
      updatedAt: Date.now(),
    }));
  }, []);

  /**
   * 장식이 걸린 곳을 두 가지로 나눠 본다.
   *
   * 글자 영역과 겹치면 메시지를 못 읽으니 적용을 막고, 늘어나는 선을 지나가면 긴 메시지에서
   * 그림이 늘어나니 알리기만 한다. 뒤쪽은 일부러 그러는 경우(말풍선과 이어지는 무늬)가 있어서
   * 막을 일이 아니고, 본체를 덮는 큰 장식은 선을 지나가지 않을 방법이 아예 없다.
   */
  const { collidingLayerIds, stretchedLayerIds } = useMemo(() => {
    const geometry = getBubbleVariantGeometry(spec.design, variant);
    const colliding: string[] = [];
    const stretched: string[] = [];
    for (const layer of layers) {
      // 여백이 아니라 보이는 그림으로 잰다. 여백까지 세면 아무것도 닿지 않았는데 경고가 뜬다.
      const rect = getBubbleDecorationContentRect(layer, geometry.canvas, decorationSizes[layer.id], decorationContentBoxes[layer.id]);
      if (rectsOverlap(rect, geometry.content)) colliding.push(layer.id);
      if (crossesBubbleStretch(rect, geometry.stretch)) stretched.push(layer.id);
    }
    return { collidingLayerIds: colliding, stretchedLayerIds: stretched };
  }, [decorationContentBoxes, decorationSizes, layers, spec.design, variant]);
  const decorationCollision = collidingLayerIds.length > 0;
  const decorationStretched = stretchedLayerIds.length > 0;

  useEffect(() => {
    if (!active) return;
    const source = initialSpec ?? createBubbleFamilyDesignSpec(side);
    const sourceLayers = getBubbleDecorationLayers(source);
    const normalized = {
      ...source,
      design: {
        ...source.design,
        preset: "rounded" as const,
        radius: Math.min(source.design.radius, getBubbleRadiusMax("rounded", variant, source.design.bodyScale)),
        textColor: getBubbleTextColorForFill(source.design.fill),
        syncTextColorOnApply: true,
        decoration: undefined,
        decorations: sourceLayers,
      },
    };
    setSpec(normalized);
    setDecorationFiles({ ...(initialDecorationFiles ?? {}) });
    /*
      "안 바뀌었다"의 기준은 `initialSpec`이 아니라 **여기서 정규화한 결과**다.
      이 효과가 preset을 rounded로 강제하고 반지름을 새 상한으로 누르며 옛 단일 장식을
      배열로 옮기기 때문에, 원본과 비교하면 옛 spec은 아무것도 건드리지 않아도 열자마자
      바뀐 것으로 읽힌다.
    */
    baselineRef.current = getBubbleEditSignature(normalized, initialDecorationFiles ?? {});
    setSelectedLayerId(sourceLayers[0]?.id ?? null);
    setError(undefined);
    setDragActive(false);
    // 모바일은 이 빌더에 들어온 목적이 꾸미기일 가능성이 높다. 데스크톱은 탭을
    // 렌더링하지 않으므로 같은 상태를 써도 두 영역을 동시에 보여 주는 동작에는 영향이 없다.
    setActiveTab("decoration");
    setCloseConfirmOpen(false);
  }, [active, initialDecorationFiles, initialSpec, side, variant]);

  useEffect(() => {
    if (!active) return;
    const handlePaste = (event: ClipboardEvent) => {
      const file = Array.from(event.clipboardData?.files ?? []).find((candidate) => decorationMimeTypes.has(candidate.type));
      if (!file) return;
      event.preventDefault();
      void enqueueDecorationFile(file);
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [active, enqueueDecorationFile]);

  /**
   * Esc는 가장 안쪽 것부터 되돌린다.
   *
   * 되묻기가 떠 있으면 그것부터 닫고, 장식을 고른 상태면 선택만 푼다. 곧장 다이얼로그를 닫으면
   * "선택만 풀려던" 동작이 작업을 통째로 버린다. 캡처 단계에서 잡아 Radix의 닫기 처리로 넘어가지
   * 않게 막고, 되돌릴 것이 없을 때만 평소대로 닫히게 둔다.
   */
  useEffect(() => {
    if (!active || (!selectedLayerId && !closeConfirmOpen)) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      if (closeConfirmOpen) setCloseConfirmOpen(false);
      else setSelectedLayerId(null);
    };
    document.addEventListener("keydown", handleKeyDown, true);
    return () => document.removeEventListener("keydown", handleKeyDown, true);
  }, [active, closeConfirmOpen, selectedLayerId]);

  useEffect(() => {
    const created: Record<string, string> = {};
    for (const [layerId, file] of Object.entries(decorationFiles)) {
      if (file) created[layerId] = URL.createObjectURL(file);
    }
    setDecorationUrls(created);
    /*
      원본 크기를 읽어 둔다. 클릭 영역·겹침 판정·미리보기 상자가 모두 이 값으로 실제 그려지는
      사각형을 잡는다. 이미 읽어 둔 레이어는 그대로 두고 새 레이어만 읽는다 — 전부 비우면
      두 번째 이미지를 추가할 때 첫 번째가 잠깐 정사각형 근사로 되돌아가 상자가 튄다.
    */
    let cancelled = false;
    const prune = <T,>(current: Partial<Record<string, T>>) => Object.fromEntries(
      Object.keys(created).flatMap((layerId) => (current[layerId] ? [[layerId, current[layerId]] as const] : [])),
    );
    setDecorationSizes(prune);
    setDecorationContentBoxes(prune);
    for (const [layerId, url] of Object.entries(created)) {
      const image = new Image();
      image.onload = () => {
        if (cancelled) return;
        setDecorationSizes((current) => ({ ...current, [layerId]: { width: image.naturalWidth, height: image.naturalHeight } }));
        setDecorationContentBoxes((current) => ({ ...current, [layerId]: getOpaqueContentBox(image, image.naturalWidth, image.naturalHeight) }));
      };
      image.src = url;
    }
    return () => {
      cancelled = true;
      for (const url of Object.values(created)) URL.revokeObjectURL(url);
    };
  }, [decorationFiles]);

  const updateDesign = (patch: Partial<BubbleFamilyDesignSpec["design"]>) => {
    setSpec((current) => {
      const design = { ...current.design, ...patch };
      if (patch.fill !== undefined) {
        design.textColor = getBubbleTextColorForFill(patch.fill);
        design.syncTextColorOnApply = true;
      }
      return { ...current, design, updatedAt: Date.now() };
    });
  };

  /**
   * 프레임을 줄이면 장식도 같이 데려온다.
   *
   * 프레임은 그대로 잘라 내보내는 경계라, 밖으로 나간 장식은 조용히 사라진다. 끌어서 옮길 때는
   * 캔버스 안으로 눌러 주면서 프레임을 줄일 때는 두지 않으면, 줄였다 늘리는 사이에 그림이
   * 없어졌다 나타난다. 배율 필드도 함께 지운다 — 픽셀과 배율이 같이 남으면 어느 쪽이 참인지
   * `getBubbleCanvasSize`의 우선순위에만 적혀 있게 된다.
   */
  const updateCanvasSize = useCallback((size: BubbleCanvasResize) => {
    setSpec((current) => ({
      ...current,
      design: {
        ...current.design,
        canvasWidth: size.width,
        canvasHeight: size.height,
        canvasScale: undefined,
        canvasScaleX: undefined,
        canvasScaleY: undefined,
        bodyOffsetX: (current.design.bodyOffsetX ?? 0) + size.contentShiftX,
        bodyOffsetY: (current.design.bodyOffsetY ?? 0) + size.contentShiftY,
        decorations: (current.design.decorations ?? []).map((layer) => ({
          ...layer,
          offsetX: clampNumber(layer.offsetX + size.contentShiftX, -size.width / 2, size.width / 2),
          offsetY: clampNumber(layer.offsetY + size.contentShiftY, -size.height / 2, size.height / 2),
        })),
      },
      updatedAt: Date.now(),
    }));
  }, []);

  const apply = async () => {
    if (pendingDecorationReadsRef.current > 0) {
      setError("꾸미기 이미지를 읽는 중입니다. 완료 후 적용해 주세요.");
      return false;
    }
    if (layers.some((layer) => !decorationFiles[layer.id])) {
      setError("저장된 장식 원본을 찾지 못했습니다. 이미지를 다시 선택하거나 장식을 제거해 주세요.");
      return false;
    }
    // 겹침·늘어남은 막지 않는다. 판정이 보는 것은 이미지의 사각형이라 실제로 걸친 것이 투명한
    // 여백뿐일 수 있고, 글자 위에 무늬를 얹는 것처럼 일부러 겹치는 디자인도 있다.
    try {
      setIsApplying(true);
      setError(undefined);
      const nextSpec = { ...spec, decorationSourceName: undefined, updatedAt: Date.now() };
      const result = await generateBubbleAsset({ spec: nextSpec, platform, variant, decorationFiles });
      const applied = await onApply(result, decorationFiles);
      if (!applied) return false;
      // 적용한 순간이 새 기준이다. 그러지 않으면 적용 직후 닫아도 확인 창이 뜬다.
      baselineRef.current = getBubbleEditSignature(nextSpec, decorationFiles);
      if (closeOnApply) onClose?.();
      return true;
    } catch (cause) {
      console.error(cause);
      setError("말풍선 이미지를 만들지 못했습니다. 장식 이미지를 바꾸거나 다시 시도해 주세요.");
      return false;
    } finally {
      setIsApplying(false);
    }
  };

  /**
   * 닫기는 잃을 것이 있을 때만 되묻는다.
   *
   * 닫는 길이 셋이다 — ✕, Esc, 바깥 클릭. 셋 다 아무 말 없이 편집을 버렸고, 올린 꾸미기
   * 이미지까지 함께 사라졌다. 세 길을 모두 이 함수로 모은다.
   */
  const hasPendingDecorationReads = pendingDecorationReads > 0;
  const dirty = hasPendingDecorationReads || getBubbleEditSignature(spec, decorationFiles) !== baselineRef.current;
  const requestClose = useCallback(() => {
    if (isApplying || pendingDecorationReadsRef.current > 0) return;
    if (dirty) setCloseConfirmOpen(true);
    else onClose?.();
  }, [dirty, isApplying, onClose]);
  useImperativeHandle(ref, () => ({ requestClose, hasUnsavedChanges: () => dirty, isBusy: () => isApplying || hasPendingDecorationReads }), [requestClose, dirty, isApplying, hasPendingDecorationReads]);

  const bodyScale = spec.design.bodyScale ?? 1;
  const radiusMax = getBubbleRadiusMax("rounded", variant, bodyScale);


  return {
    spec,
    decorationUrls,
    decorationSizes,
    decorationContentBoxes,
    selectedLayerId,
    setSelectedLayerId,
    isApplying,
    error,
    dragActive,
    setDragActive,
    activeTab,
    setActiveTab,
    closeConfirmOpen,
    setCloseConfirmOpen,
    isDesktop,
    layers,
    enqueueDecorationFile,
    removeLayer,
    patchLayer,
    collidingLayerIds,
    stretchedLayerIds,
    decorationCollision,
    decorationStretched,
    updateDesign,
    updateCanvasSize,
    apply,
    hasPendingDecorationReads,
    requestClose,
    radiusMax,
  };
}
