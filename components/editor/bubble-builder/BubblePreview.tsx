"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FlipHorizontal, RotateCw, X } from "lucide-react";
import { bubblePreviewZoomRange, bubblePreviewZoomStep, clampBubblePreviewPan, clampBubblePreviewZoom, getBubblePreviewFrameFitZoom, getBubblePreviewLayout, getBubblePreviewZoomPan, type BubblePreviewPan, type BubblePreviewSize } from "@/components/editor/bubblePreviewLayout";
import { bubbleCanvasSizeRange, bubbleDecorationMaxScale, getBubbleDecorationTransformedContentBox, getBubbleDecorationHandleRadius, getBubbleDecorationRect, getBubbleVariantGeometry, type BubbleDecorationContentBox, type BubbleDecorationLayer, type BubbleDecorationSourceSize, type BubbleDecorationTransform, type BubbleFamilyDesignSpec } from "@/lib/theme/bubbleBuilder";
import { BubbleCanvasResize } from "./types";
import { FrameDrag, FrameHandle, ZoomControls, BodyMoveAffordance, FrameResizeHandles } from "./PreviewControls";
import { clampNumber } from "./builderUtils";

export type PreviewDrag =
  | { kind: "move" | "resize" | "rotate"; startX: number; startY: number; deco: BubbleDecorationTransform }
  | { kind: "body"; startX: number; startY: number; bodyX: number; bodyY: number };


/** 어느 한 축이라도 범위 끝에 닿았는가. */
export function atCanvasSizeLimit(canvas: { width: number; height: number }, bound: "min" | "max") {
  const limit = bubbleCanvasSizeRange[bound];
  return canvas.width === limit || canvas.height === limit;
}


export const checkerboardStyle: React.CSSProperties = {
  backgroundColor: "#ffffff",
  backgroundImage: "conic-gradient(#e2e8f0 25%, transparent 0 50%, #e2e8f0 0 75%, transparent 0)",
  backgroundSize: "16px 16px",
};


export type BubblePreviewProps = {
  spec: BubbleFamilyDesignSpec;
  variant: "first" | "group";
  layers: BubbleDecorationLayer[];
  decorationUrls: Partial<Record<string, string>>;
  decorationSizes: Partial<Record<string, BubbleDecorationSourceSize>>;
  decorationContentBoxes: Partial<Record<string, BubbleDecorationContentBox>>;
  selectedLayerId: string | null;
  onSelectLayer?: (layerId: string | null) => void;
  onRemoveLayer?: (layerId: string) => void;
  onDecorationChange?: (layerId: string, patch: Partial<BubbleDecorationTransform>) => void;
  onBodyChange?: (patch: { bodyOffsetX: number; bodyOffsetY: number }) => void;
  onCanvasSizeChange?: (size: BubbleCanvasResize) => void;
  compactControls?: boolean;
};


export function BubblePreview({ spec, variant, layers, decorationUrls, decorationSizes, decorationContentBoxes, selectedLayerId, onSelectLayer, onRemoveLayer, onDecorationChange, onBodyChange, onCanvasSizeChange, compactControls = false }: BubblePreviewProps) {
  const geometry = useMemo(() => getBubbleVariantGeometry(spec.design, variant), [spec, variant]);
  /** 배율의 기준은 프레임 **상한**이다. 근거는 `getBubblePreviewFitScale` 주석에 있다. */
  const maxCanvas = { width: bubbleCanvasSizeRange.max, height: bubbleCanvasSizeRange.max };
  const [viewportSize, setViewportSize] = useState<Partial<BubblePreviewSize>>({});
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<BubblePreviewPan>({ x: 0, y: 0 });
  const viewportRef = useRef<HTMLDivElement>(null);
  const { fitScale, scale, stageWidth, stageHeight } = getBubblePreviewLayout(geometry.canvas, maxCanvas, viewportSize, zoom);
  const stretchThickness = Math.max(2, Math.round(3 * scale));
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<PreviewDrag | null>(null);
  const activeLayerRef = useRef<string | null>(null);
  const [bodyDragging, setBodyDragging] = useState(false);
  const frameDragRef = useRef<FrameDrag | null>(null);
  const [frameDragging, setFrameDragging] = useState(false);
  const dragging = frameDragging || bodyDragging;
  /**
   * 한계에 닿았는지 알려 준다. 숫자만 멈추면 "안 움직인다"로 읽혀서, 제한이 있다는 사실 자체를
   * 알 수 없다 — 손잡이만 남기고 슬라이더를 없앤 뒤로는 이게 유일한 통로다.
   */
  const frameLimit = atCanvasSizeLimit(geometry.canvas, "max") ? "최대" : atCanvasSizeLimit(geometry.canvas, "min") ? "최소" : undefined;

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const update = () => setViewportSize({ width: viewport.clientWidth, height: viewport.clientHeight || undefined });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  const stageSizeRef = useRef({ width: stageWidth, height: stageHeight });
  stageSizeRef.current = { width: stageWidth, height: stageHeight };
  const viewportSizeRef = useRef(viewportSize);
  viewportSizeRef.current = viewportSize;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const panRef = useRef(pan);
  panRef.current = pan;

  /*
    보기 상태는 ref에 먼저 쓰고 state에 넘긴다.

    휠과 핀치는 한 번 그리는 사이에 여러 번 들어온다. 렌더가 갱신해 주는 값만 읽으면 그 사이의
    호출이 모두 같은 출발점을 보고 계산해서 중간 단계가 통째로 사라진다. ref를 그 자리에서
    갱신하면 이어지는 호출이 앞의 결과를 이어받는다.
  */
  const movePan = useCallback((next: BubblePreviewPan) => {
    const clamped = clampBubblePreviewPan(next, stageSizeRef.current, viewportSizeRef.current);
    panRef.current = clamped;
    setPan(clamped);
  }, []);

  /**
   * 집은 점을 제자리에 두고 배율만 바꾼다. `anchor`는 뷰포트 중심 기준 좌표다.
   *
   * `setZoom` 업데이터 **안에서** `setPan`을 부르지 않는다. 업데이터는 순수해야 하고, React는
   * 이를 여러 번 실행할 수 있다(개발 모드의 StrictMode에서는 확정적으로 두 번). 그러면 앵커
   * 보정이 두 번 적용돼 집은 지점이 갈 자리의 두 배로 밀려난다 — 측정으로 확인한 값이다.
   */
  const applyZoom = useCallback((nextZoom: number, anchor: BubblePreviewPan = { x: 0, y: 0 }) => {
    const current = zoomRef.current;
    const clamped = clampBubblePreviewZoom(nextZoom);
    if (Math.abs(clamped - current) < 0.0001) return;
    const ratio = clamped / current;
    const stage = { width: stageSizeRef.current.width * ratio, height: stageSizeRef.current.height * ratio };
    const nextPan = clampBubblePreviewPan(
      getBubblePreviewZoomPan(panRef.current, anchor, ratio),
      stage,
      viewportSizeRef.current,
    );
    zoomRef.current = clamped;
    panRef.current = nextPan;
    stageSizeRef.current = stage;
    setZoom(clamped);
    setPan(nextPan);
  }, []);

  const resetToOverview = useCallback(() => {
    zoomRef.current = 1;
    panRef.current = { x: 0, y: 0 };
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const frameFitZoom = getBubblePreviewFrameFitZoom(geometry.canvas, maxCanvas, viewportSize);
  const fitCurrentFrame = () => {
    const nextZoom = getBubblePreviewFrameFitZoom(geometry.canvas, maxCanvas, viewportSizeRef.current);
    zoomRef.current = nextZoom;
    panRef.current = { x: 0, y: 0 };
    setZoom(nextZoom);
    setPan({ x: 0, y: 0 });
  };

  // 프레임을 바꾼 뒤 이전 확대·이동값을 그대로 두면 작은 프레임이 화면 밖으로 밀릴 수 있다.
  // 모바일에서 맞춤 버튼을 기본 노출하지 않는 대신, 프레임 변경 시에는 자동으로 복구한다.
  const previousCanvasRef = useRef({ variant, width: geometry.canvas.width, height: geometry.canvas.height });
  useEffect(() => {
    const previous = previousCanvasRef.current;
    const changed = previous.variant !== variant || previous.width !== geometry.canvas.width || previous.height !== geometry.canvas.height;
    previousCanvasRef.current = { variant, width: geometry.canvas.width, height: geometry.canvas.height };
    if (changed && !frameDragging) resetToOverview();
  }, [frameDragging, geometry.canvas.height, geometry.canvas.width, resetToOverview, variant]);

  /** 뷰포트 중심 기준으로 옮긴 포인터 좌표. 줌 앵커와 핀치 중점이 같은 공간을 쓰게 한다. */
  const viewportPoint = useCallback((clientX: number, clientY: number): BubblePreviewPan => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: clientX - rect.left - rect.width / 2, y: clientY - rect.top - rect.height / 2 };
  }, []);

  /*
    휠은 네이티브로 붙인다. React의 onWheel은 passive로 등록돼 preventDefault가 먹지 않아,
    Ctrl+휠 확대가 브라우저 전체 확대로 새어 나간다.
  */
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) {
        applyZoom(zoomRef.current * Math.exp(-event.deltaY / 240), viewportPoint(event.clientX, event.clientY));
        return;
      }
      movePan({ x: panRef.current.x - event.deltaX, y: panRef.current.y - event.deltaY });
    };
    viewport.addEventListener("wheel", handleWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", handleWheel);
  }, [applyZoom, movePan, viewportPoint]);

  /*
    손가락 두 개는 확대·이동, 하나는 편집. 포인터 장부는 캡처 단계에서 적는다 — 무대 안의
    장식·본체 드래그가 전파를 멈추기 때문에, 버블 단계에서는 두 번째 손가락이 보이지 않는다.
  */
  const pointersRef = useRef(new Map<number, BubblePreviewPan>());
  const pinchRef = useRef<{ distance: number; zoom: number; center: BubblePreviewPan; pan: BubblePreviewPan } | null>(null);
  const viewportPanRef = useRef<{ x: number; y: number; pan: BubblePreviewPan; moved: boolean; canMove: boolean } | null>(null);

  const pinchState = () => {
    const points = [...pointersRef.current.values()];
    if (points.length < 2) return null;
    const [first, second] = points;
    return {
      distance: Math.max(1, Math.hypot(second.x - first.x, second.y - first.y)),
      center: viewportPoint((first.x + second.x) / 2, (first.y + second.y) / 2),
    };
  };

  const handleViewportPointerDownCapture = (event: React.PointerEvent) => {
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const pinch = pinchState();
    if (!pinch) return;
    // 두 번째 손가락이 닿으면 진행 중이던 한 손가락 편집은 취소한다. 핀치 도중 그림이 딸려간다.
    dragRef.current = null;
    activeLayerRef.current = null;
    frameDragRef.current = null;
    viewportPanRef.current = null;
    setBodyDragging(false);
    setFrameDragging(false);
    pinchRef.current = { distance: pinch.distance, zoom: zoomRef.current, center: pinch.center, pan: panRef.current };
  };

  const handleViewportPointerMoveCapture = (event: React.PointerEvent) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const pinch = pinchRef.current;
    if (!pinch) return;
    const next = pinchState();
    if (!next) return;
    const ratio = next.distance / pinch.distance;
    const nextZoom = clampBubblePreviewZoom(pinch.zoom * ratio);
    const applied = nextZoom / pinch.zoom;
    const zoomed = getBubblePreviewZoomPan(pinch.pan, pinch.center, applied);
    // 핀치 시작값(`pinch`)에서 매번 다시 계산하므로 누적 오차가 없다. ref만 따라 갱신한다.
    zoomRef.current = nextZoom;
    const nextPan = clampBubblePreviewPan(
      { x: zoomed.x + (next.center.x - pinch.center.x), y: zoomed.y + (next.center.y - pinch.center.y) },
      { width: geometry.canvas.width * fitScale * nextZoom, height: geometry.canvas.height * fitScale * nextZoom },
      viewportSizeRef.current,
    );
    panRef.current = nextPan;
    setZoom(nextZoom);
    setPan(nextPan);
  };

  const handleViewportPointerUpCapture = (event: React.PointerEvent) => {
    pointersRef.current.delete(event.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;
  };

  /*
    터치·펜으로 빈 자리를 끌면 화면을 밀고, 마우스는 클릭 선택 해제만 받는다.

    확대해 두면 무대가 뷰포트를 넘겨 여백이 사라지므로, 무대 안의 빈 체커보드에서도 밀 수 있어야
    한다. 다만 마우스에는 휠과 보기 버튼이 이미 있고 빈 공간 드래그가 프레임 이동으로 오해되므로
    이동은 막는다 — 장식·본체·손잡이는 전파를 멈추므로 각 직접 조작에는 영향이 없다.
    선택 해제를 pointerdown이 아니라 뗄 때로 미룬 것은, 밀려고 잡은 것까지 선택 해제로
    읽지 않기 위해서다.
  */
  const beginViewportPan = (event: React.PointerEvent) => {
    if (pinchRef.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    viewportPanRef.current = { x: event.clientX, y: event.clientY, pan: panRef.current, moved: false, canMove: event.pointerType !== "mouse" };
  };
  const moveViewportPan = (event: React.PointerEvent) => {
    const drag = viewportPanRef.current;
    if (!drag || pinchRef.current) return;
    if (!drag.canMove) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    movePan({ x: drag.pan.x + dx, y: drag.pan.y + dy });
  };
  /**
   * 두 번 두드리면 확대와 맞춤을 오간다. **손가락과 펜에서만.**
   *
   * 휠이 없고 핀치가 한 손으로 어려운 화면을 위한 통로다. 마우스에는 휠과 버튼이 이미 있는데,
   * 여기서까지 받으면 빈 자리를 두 번 클릭한 것이 배율 초기화로 읽혀 "확대가 안 된다"가 된다.
   */
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const endViewportPan = (event: React.PointerEvent) => {
    const drag = viewportPanRef.current;
    viewportPanRef.current = null;
    try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* noop */ }
    if (!drag || drag.moved || pinchRef.current) return;
    if (event.pointerType === "mouse") {
      clearSelection();
      return;
    }
    const now = Date.now();
    const last = lastTapRef.current;
    if (last && now - last.time < 320 && Math.hypot(event.clientX - last.x, event.clientY - last.y) < 24) {
      lastTapRef.current = null;
      if (zoom > 1.05) resetToOverview();
      else applyZoom(2, viewportPoint(event.clientX, event.clientY));
      return;
    }
    lastTapRef.current = { time: now, x: event.clientX, y: event.clientY };
    clearSelection();
  };

  /**
   * 고르지 않은 장식은 고르기만 하고 움직이지 않는다.
   *
   * 장식은 말풍선 본체 위에 겹쳐 얹는 것이 정상이라, 아무 장식이나 바로 끌리면 본체를 잡으려던
   * 손이 그림을 옮겨 버린다. 한 번 고른 뒤에야 끌리게 하면 실수로 움직이는 일이 사라지고,
   * 고른 장식은 예전처럼 한 번에 끌 수 있다. 손잡이(회전·크기)는 고른 장식에만 나타나므로
   * 여기서 따로 막지 않는다.
   */
  const beginDecoDrag = (kind: "move" | "resize" | "rotate", layer: BubbleDecorationLayer) => (event: React.PointerEvent) => {
    if (!onDecorationChange) return;
    event.preventDefault();
    event.stopPropagation();
    if (kind === "move" && selectedLayerId !== layer.id) {
      onSelectLayer?.(layer.id);
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    activeLayerRef.current = layer.id;
    onSelectLayer?.(layer.id);
    dragRef.current = { kind, startX: event.clientX, startY: event.clientY, deco: layer };
  };
  // 빈 자리를 누르면 선택이 풀린다. 본체를 누를 때도 마찬가지 — 다른 것을 잡았다는 뜻이다.
  const clearSelection = () => onSelectLayer?.(null);
  const beginBodyDrag = (event: React.PointerEvent) => {
    if (!onBodyChange) return;
    event.preventDefault();
    // 본체를 잡았다는 것은 장식에서 손을 뗐다는 뜻이고, 화면 밀기까지 같이 시작하면 안 된다.
    event.stopPropagation();
    clearSelection();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { kind: "body", startX: event.clientX, startY: event.clientY, bodyX: spec.design.bodyOffsetX ?? 0, bodyY: spec.design.bodyOffsetY ?? 0 };
    setBodyDragging(true);
  };
  const handleMove = (event: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    if (drag.kind === "body") {
      onBodyChange?.({ bodyOffsetX: drag.bodyX + (event.clientX - drag.startX) / scale, bodyOffsetY: drag.bodyY + (event.clientY - drag.startY) / scale });
      return;
    }
    const layerId = activeLayerRef.current;
    if (!onDecorationChange || !stageRef.current || !layerId) return;
    if (drag.kind === "move") {
      onDecorationChange(layerId, {
        offsetX: clampNumber(drag.deco.offsetX + (event.clientX - drag.startX) / scale, -geometry.canvas.width / 2, geometry.canvas.width / 2),
        offsetY: clampNumber(drag.deco.offsetY + (event.clientY - drag.startY) / scale, -geometry.canvas.height / 2, geometry.canvas.height / 2),
      });
      return;
    }
    const rect = stageRef.current.getBoundingClientRect();
    const cx = rect.left + (geometry.canvas.width / 2 + drag.deco.offsetX) * scale;
    const cy = rect.top + (geometry.canvas.height / 2 + drag.deco.offsetY) * scale;
    if (drag.kind === "resize") {
      const dist = Math.hypot(event.clientX - cx, event.clientY - cy) / scale;
      onDecorationChange(layerId, { scale: clampNumber(dist / getBubbleDecorationHandleRadius(decorationSizes[layerId], decorationContentBoxes[layerId], drag.deco.flipX), 0.3, bubbleDecorationMaxScale) });
    } else {
      const angle = (Math.atan2(event.clientY - cy, event.clientX - cx) * 180) / Math.PI + 90;
      onDecorationChange(layerId, { rotation: Math.round(((angle + 180) % 360) - 180) });
    }
  };
  const endDrag = (event: React.PointerEvent) => {
    dragRef.current = null;
    activeLayerRef.current = null;
    setBodyDragging(false);
    try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* noop */ }
  };

  /**
   * 잡은 손잡이가 가진 방향만 움직인다.
   *
   * 두 축을 한 값으로 묶으면 대각선으로만 커져서 원본 비율(가로:세로)을 벗어날 수 없다. 축을 나눠
   * 놓으면 모서리는 두 축을 동시에, 변 가운데 손잡이는 한 축만 바꿔서 직사각형 프레임을 만들 수 있다.
   * 잡은 쪽 경계만 포인터를 따라가고 반대쪽 경계는 고정한다. 프레임 중심 이동량의 반대만큼
   * 본체·장식 오프셋을 보정하면 결과물 안의 그림도 제자리에 남는다.
   */
  const beginFrameDrag = (handle: FrameHandle) => (event: React.PointerEvent) => {
    if (!onCanvasSizeChange) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    frameDragRef.current = {
      handle,
      startX: event.clientX,
      startY: event.clientY,
      startWidth: geometry.canvas.width,
      startHeight: geometry.canvas.height,
      lastWidth: geometry.canvas.width,
      lastHeight: geometry.canvas.height,
      startPan: panRef.current,
    };
    setFrameDragging(true);
  };
  const moveFrameDrag = (event: React.PointerEvent) => {
    const drag = frameDragRef.current;
    if (!drag) return;
    // 화면 픽셀을 캔버스 픽셀로 되돌린다. 확대해 둔 상태에서도 손끝과 모서리가 같이 움직인다.
    const dx = ((event.clientX - drag.startX) * drag.handle.dirX) / scale;
    const dy = ((event.clientY - drag.startY) * drag.handle.dirY) / scale;
    const width = Math.round(clampNumber(drag.startWidth + dx, bubbleCanvasSizeRange.min, bubbleCanvasSizeRange.max));
    const height = Math.round(clampNumber(drag.startHeight + dy, bubbleCanvasSizeRange.min, bubbleCanvasSizeRange.max));
    const widthDelta = width - drag.lastWidth;
    const heightDelta = height - drag.lastHeight;
    drag.lastWidth = width;
    drag.lastHeight = height;
    onCanvasSizeChange?.({
      width,
      height,
      contentShiftX: -drag.handle.dirX * widthDelta / 2,
      contentShiftY: -drag.handle.dirY * heightDelta / 2,
    });
    const nextPan = {
      x: drag.startPan.x + drag.handle.dirX * (width - drag.startWidth) * scale / 2,
      y: drag.startPan.y + drag.handle.dirY * (height - drag.startHeight) * scale / 2,
    };
    panRef.current = nextPan;
    setPan(nextPan);
  };
  const endFrameDrag = (event: React.PointerEvent) => {
    frameDragRef.current = null;
    setFrameDragging(false);
    try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* noop */ }
  };
  // 슬라이더를 없앤 대신 키보드로도 조절할 수 있게 남겨 둔다. 손잡이가 가진 축만 움직인다.
  const handleFrameKey = (handle: FrameHandle) => (event: React.KeyboardEvent) => {
    const step = event.key === "ArrowUp" || event.key === "ArrowRight" ? 4 : event.key === "ArrowDown" || event.key === "ArrowLeft" ? -4 : 0;
    if (!step) return;
    event.preventDefault();
    const width = Math.round(clampNumber(geometry.canvas.width + step * Math.abs(handle.dirX), bubbleCanvasSizeRange.min, bubbleCanvasSizeRange.max));
    const height = Math.round(clampNumber(geometry.canvas.height + step * Math.abs(handle.dirY), bubbleCanvasSizeRange.min, bubbleCanvasSizeRange.max));
    onCanvasSizeChange?.({
      width,
      height,
      contentShiftX: -handle.dirX * (width - geometry.canvas.width) / 2,
      contentShiftY: -handle.dirY * (height - geometry.canvas.height) / 2,
    });
  };

  const viewIsFrameFitted = Math.abs(zoom - frameFitZoom) < 0.001 && Math.abs(pan.x) <= 0.5 && Math.abs(pan.y) <= 0.5;
  const viewIsOverview = Math.abs(zoom - 1) < 0.001 && Math.abs(pan.x) <= 0.5 && Math.abs(pan.y) <= 0.5;
  const zoomControls = (
    <ZoomControls
      compact={compactControls}
      percent={Math.round(scale * 100)}
      canZoomOut={zoom > bubblePreviewZoomRange.min + 0.001}
      canZoomIn={zoom < bubblePreviewZoomRange.max - 0.001}
      fitDisabled={compactControls ? viewIsFrameFitted : viewIsOverview}
      onZoomOut={() => applyZoom(zoom / bubblePreviewZoomStep)}
      onZoomIn={() => applyZoom(zoom * bubblePreviewZoomStep)}
      onFit={compactControls ? fitCurrentFrame : resetToOverview}
    />
  );

  return (
    <div className="grid h-full min-h-0 min-w-0 w-full grid-rows-[minmax(0,1fr)_auto_auto] gap-1.5">
      {/*
        뷰포트 크기는 바깥 레이아웃이 정한다(모바일은 화면을 채우고, 데스크톱은 넓은 컬럼을 채운다).
        프레임 크기가 뷰포트를 정하던 시절에는 프레임을 줄일수록 편집할 자리도 같이 줄었다.
      */}
      <div className={compactControls ? "aspect-square min-h-0 min-w-0 w-full self-start" : "contents"}>
        <div
          ref={viewportRef}
          data-testid="bubble-builder-preview-viewport"
          className={`relative min-h-0 min-w-0 w-full touch-none overflow-hidden rounded-xl ${compactControls ? "h-full" : "min-h-[260px]"}`}
          onPointerDownCapture={handleViewportPointerDownCapture}
          onPointerMoveCapture={handleViewportPointerMoveCapture}
          onPointerUpCapture={handleViewportPointerUpCapture}
          onPointerCancelCapture={handleViewportPointerUpCapture}
          onPointerDown={beginViewportPan}
          onPointerMove={moveViewportPan}
          onPointerUp={endViewportPan}
          onPointerCancel={endViewportPan}
        >
        <div className="absolute left-1/2 top-1/2" style={{ transform: `translate(-50%, -50%) translate(${pan.x}px, ${pan.y}px)`, width: stageWidth, height: stageHeight }}>
          {/* 내보내는 PNG는 모서리가 각진 사각형이라 미리보기도 각지게 둔다. 둥글리면 실제와 어긋난다. */}
          <div ref={stageRef} className="absolute inset-0 touch-none overflow-hidden" style={{ ...checkerboardStyle }} onPointerMove={handleMove} onPointerUp={endDrag}>
            {/* 프레임(내보내는 PNG의 경계). 체커보드만으로는 어디까지가 결과물인지 읽히지 않는다. */}
            <span className={`pointer-events-none absolute inset-0 border-2 border-dashed transition ${frameDragging ? "border-tt-ink" : "border-tt-line-strong"}`} aria-hidden="true" />
            <div
              className={onBodyChange ? "group absolute cursor-move" : "absolute"}
              style={{ left: geometry.body.x * scale, top: geometry.body.y * scale, width: geometry.body.width * scale, height: geometry.body.height * scale, borderRadius: geometry.radius * scale, background: spec.design.fill, border: spec.design.borderWidth ? `${spec.design.borderWidth * scale}px solid ${spec.design.borderColor}` : undefined }}
              onPointerDown={onBodyChange ? beginBodyDrag : undefined}
              aria-label={onBodyChange ? "말풍선 본체 (끌어서 이동)" : undefined}
            >
              {onBodyChange ? <BodyMoveAffordance active={bodyDragging} /> : null}
            </div>
            <div className="pointer-events-none absolute grid place-items-center border-2 border-dashed border-emerald-600/80 px-1 text-center text-[11px] font-bold leading-4" style={{ left: geometry.content.x * scale, top: geometry.content.y * scale, width: geometry.content.width * scale, height: geometry.content.height * scale, color: spec.design.textColor }}><span>테스트<br />글자</span></div>
            {layers.map((layer) => {
              const url = decorationUrls[layer.id];
              if (!url) return null;
              // 그림은 원본 파일 전체의 자리에 그린다. 결과물과 같아야 하므로 여기는 건드리지 않는다.
              const rect = getBubbleDecorationRect(layer, geometry.canvas, decorationSizes[layer.id]);
              /*
                잡는 자리와 선택 표시는 **보이는 그림**에만 붙인다.

                원본 둘레의 투명 여백까지 잡히면 그림에서 한참 떨어진 빈자리가 클릭을 먹어 아래의
                말풍선 본체를 잡을 수 없고, 선택 테두리와 손잡이도 그림에서 멀찍이 떠 있게 된다.
              */
              const box = getBubbleDecorationTransformedContentBox(layer, decorationContentBoxes[layer.id]);
              const contentStyle = {
                left: `${box.x * 100}%`,
                top: `${box.y * 100}%`,
                width: `${box.width * 100}%`,
                height: `${box.height * 100}%`,
              };
              const interactive = Boolean(onDecorationChange);
              const isSelected = selectedLayerId === layer.id;
              return (
                <div
                  key={layer.id}
                  className="pointer-events-none absolute"
                  style={{ left: rect.x * scale, top: rect.y * scale, width: rect.width * scale, height: rect.height * scale, transform: `rotate(${layer.rotation ?? 0}deg)` }}
                >
                  <div role="img" aria-label={layer.sourceName ?? "장식 미리보기"} className="absolute inset-0 bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${url})`, transform: layer.flipX ? "scaleX(-1)" : undefined }} />
                  <div
                    className={`absolute ${interactive ? `pointer-events-auto ${isSelected ? "cursor-move" : "cursor-pointer"}` : ""}`}
                    style={contentStyle}
                    onPointerDown={interactive ? beginDecoDrag("move", layer) : undefined}
                  >
                    {interactive && isSelected ? <>
                      <span className="absolute inset-0 rounded-sm ring-1 ring-tt-focus-ring" />
                      <button type="button" aria-label="회전" className="absolute -top-3 left-1/2 grid size-6 -translate-x-1/2 cursor-grab place-items-center rounded-full border border-tt-line-strong bg-tt-surface text-tt-ink shadow" onPointerDown={beginDecoDrag("rotate", layer)}><RotateCw size={13} /></button>
                      <button type="button" aria-label="이미지 제거" className="absolute -right-2.5 -top-2.5 grid size-6 place-items-center rounded-full border border-rose-200 bg-tt-surface text-rose-600 shadow" onPointerDown={(event) => event.stopPropagation()} onClick={() => onRemoveLayer?.(layer.id)}><X size={13} /></button>
                      <button type="button" aria-label="좌우 반전" className="absolute -bottom-2.5 -left-2.5 grid size-6 place-items-center rounded-full border border-tt-line-strong bg-tt-surface text-tt-ink shadow" onPointerDown={(event) => event.stopPropagation()} onClick={() => onDecorationChange?.(layer.id, { flipX: !layer.flipX })}><FlipHorizontal size={13} /></button>
                      <button type="button" aria-label="크기 조절" className="absolute -bottom-2.5 -right-2.5 size-5 cursor-nwse-resize rounded-full border border-tt-line-strong bg-tt-surface shadow" onPointerDown={beginDecoDrag("resize", layer)} />
                    </> : null}
                  </div>
                </div>
              );
            })}
            {/*
              늘어나는 구간(stretch)은 **이미지 전체**를 가른다.
              Android는 마커를 캔버스의 위쪽·왼쪽 변에 찍고(`bubbleGeometryToAndroidMarkers`),
              iOS도 이미지 전체를 그 지점에서 늘린다. 본체 폭만큼만 그리면 이 선을 가로지르는
              장식이 긴 메시지에서 늘어난다는 사실이 미리보기에서 보이지 않는다.

              장식보다 뒤에 그린다. 확인해야 할 것이 "무엇이 이 선을 지나가는가"라서, 장식에
              가려 버리면 전체 폭으로 늘린 의미가 없다.
            */}
            <div className="pointer-events-none absolute inset-y-0 bg-sky-400/70" style={{ left: geometry.stretch.x * scale - stretchThickness / 2, width: stretchThickness }} />
            <div className="pointer-events-none absolute inset-x-0 bg-sky-400/70" style={{ top: geometry.stretch.y * scale - stretchThickness / 2, height: stretchThickness }} />
          </div>
          {/*
            손잡이는 stage 바깥에 둔다. stage는 `overflow-hidden`이라 안에 넣으면 모서리 밖으로
            내민 절반이 잘려 잡을 면적이 줄어든다.
          */}
          {onCanvasSizeChange ? <FrameResizeHandles active={frameDragging} onBegin={beginFrameDrag} onMove={moveFrameDrag} onEnd={endFrameDrag} onKeyDown={handleFrameKey} /> : null}
        </div>
        {!compactControls ? zoomControls : null}
        </div>
      </div>
      {/*
        크기 표시는 상시로 두고 끄는 동안만 강조한다. 모바일에서는 이 줄에 보기 버튼도 둬서
        캔버스 위의 작업 공간을 가리지 않는다.
      */}
      <div className={`${compactControls ? "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5" : "flex min-w-0 items-center justify-center gap-2"}`}>
        <p className={`flex min-w-0 flex-wrap items-center gap-y-1 overflow-hidden transition ${compactControls ? "justify-start gap-x-1 text-left" : "justify-center gap-x-2 text-center"} ${dragging ? "text-xs font-black text-tt-ink" : "text-[10px] font-bold text-tt-ink-muted min-[360px]:text-[11px]"}`} aria-live="polite">
          <span>프레임 {geometry.canvas.width} × {geometry.canvas.height}</span>
          {frameLimit ? <span className="rounded-full bg-amber-100 px-1.5 text-[10px] font-black text-amber-700">{frameLimit}</span> : null}
          <span aria-hidden="true" className="text-tt-ink-muted">·</span>
          <span>말풍선 {geometry.body.width} × {geometry.body.height}</span>
        </p>
        {compactControls ? zoomControls : null}
      </div>
      <div className={`flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10px] font-bold text-tt-ink-soft ${compactControls ? "px-1" : ""}`}>
        <span className="flex items-center gap-1"><span className="inline-block h-2 w-3 rounded-sm border border-dashed border-tt-line-strong" />프레임</span>
        <span className="flex items-center gap-1"><span className="inline-block h-2 w-3 rounded-sm border border-dashed border-emerald-600/80" />글자 영역</span>
        <span className="flex items-center gap-1"><span className="inline-block h-2 w-3 rounded-sm bg-sky-400/70" />늘어나는 구간</span>
      </div>
    </div>
  );
}
