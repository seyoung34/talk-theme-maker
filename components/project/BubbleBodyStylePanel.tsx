"use client";

import { useAppBack } from "@/components/runtime/useAppBack";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Minus, Plus, X } from "lucide-react";
import { ColorWheelPanel } from "./color-picker/ColorWheelPanel";
import { recommendBubbleFills } from "@/lib/theme/paletteRecommendation";
import { HexField } from "./color-picker/HexField";
import { addRecentColor } from "./color-picker/recentColors";
import type { RoleDraft } from "@/lib/theme/role/projection";
import { createDecorationBitmapCache, drawBubbleArtwork, loadCachedDecorations, type DecorationArtwork, type DecorationBitmapCache } from "@/lib/theme/bubbleBuilder/render";
import { getBubbleVariantGeometry } from "@/lib/theme/bubbleBuilder/geometry";
import {
  applyBodyStylePatchForRoles,
  applyBodyStyleToDesignSpec,
  bubbleBodyRoles,
  getMixedBodyStyleFields,
  resolveBodyStyle,
  hasBubbleContrastWarning,
  normalizeBodyColor,
  type BubbleBodyRole,
  type BubbleBodyStyle,
  type BubbleBodyStyleField,
  type BubbleBodyStyleMap,
} from "@/lib/theme/engineResult/compose/bodyStyle";

const labels = ["나의 첫 말풍선", "나의 이어진 말풍선", "상대 첫 말풍선", "상대 이어진 말풍선"];
/** PNG를 만들지 않고 Canvas에 바로 그린다. 최종 PNG는 `적용`에서만 만든다. */
function BubbleCanvas({ draft, style, role, cache }: { draft: RoleDraft; style: BubbleBodyStyleMap; role: BubbleBodyRole; cache?: DecorationBitmapCache }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [loaded, setLoaded] = useState<DecorationArtwork[]>();
  const original = draft.bubble.designs[role];
  const files = draft.bubble.decorationSources;
  const variant = role.endsWith("1") ? "first" : "group";
  useEffect(() => {
    let active = true;
    // 색·두께는 장식 배치를 바꾸지 않으므로 원본 spec 기준으로 한 번만 준비한다.
    if (original && cache) void loadCachedDecorations(original, variant, files, cache)
      .then(result => { if (active) setLoaded(result); })
      .catch(() => { if (active) setLoaded(undefined); });
    return () => { active = false; };
  }, [original, variant, files, cache]);
  // 값이 실제로 바뀐 role만 다시 그리도록 원시값만 의존성에 둔다.
  const { fill, borderColor, borderWidth } = original ? applyBodyStyleToDesignSpec(original, resolveBodyStyle(style, role)).design : { fill: "", borderColor: "", borderWidth: 0 };
  useEffect(() => {
    if (!original || !loaded) return;
    // 한 프레임 안의 연속 변경은 cleanup이 앞 요청을 취소해 마지막 값 한 번만 그린다.
    const frame = requestAnimationFrame(() => {
      const element = canvas.current;
      const context = element?.getContext("2d");
      if (!element || !context) return;
      const spec = { ...original, design: { ...original.design, fill, borderColor, borderWidth } };
      const size = getBubbleVariantGeometry(spec.design, variant).canvas;
      if (element.width !== size.width) element.width = size.width;
      if (element.height !== size.height) element.height = size.height;
      drawBubbleArtwork(context, spec, variant, loaded);
    });
    return () => cancelAnimationFrame(frame);
  }, [original, loaded, variant, fill, borderColor, borderWidth]);
  // Artwork keeps its native aspect ratio, including transparent decoration margins.
  return <>
    <canvas ref={canvas} aria-hidden="true" data-role={role} className={loaded ? "h-full w-full object-contain" : "hidden"} />
    {!loaded && <span className="text-xs text-tt-ink-muted">미리보기 준비 중</span>}
  </>;
}
/** 좁은 화면에서는 펼친 피커가 화면 아래에 생기므로 보이는 곳까지 스크롤한다. */
const revealPicker = (element: HTMLDivElement | null) => {
  // 스와치 목록은 한 프레임 뒤에 채워져 높이가 늘어난다.
  if (element) requestAnimationFrame(() => element.scrollIntoView?.({ block: "nearest" }));
};
const clampBorderWidth = (width: number) => Math.max(0, Math.min(6, width));
export function BubbleBodyStylePanel({ draft, initialRole, onApply, onClose }: { draft: RoleDraft; initialRole?: BubbleBodyRole; onApply: (style?: BubbleBodyStyleMap) => Promise<void>; onClose: () => void }) {
  const validInitial = initialRole && draft.bubble.designs[initialRole] ? initialRole : undefined;
  const fallbackRole = validInitial ?? (draft.bubble.designs.bubble_me_1 ? "bubble_me_1" : bubbleBodyRoles.find(r => draft.bubble.designs[r]) ?? "bubble_me_1");
  const [selected, setSelected] = useState<BubbleBodyRole[]>([fallbackRole]);
  const [baseStyle] = useState<BubbleBodyStyleMap>(draft.bubble.bodyStyle ?? {});
  const [draftPatch, setDraftPatch] = useState<BubbleBodyStyle>({});
  const [touched, setTouched] = useState<Set<BubbleBodyStyleField>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [openKey, setOpenKey] = useState<"fill" | "borderColor" | null>(null);
  // 드래그 중에 견본이 따라 움직이지 않도록 모달을 열 때의 색으로 고정한다.
  const themeColors = useMemo(
    () => bubbleBodyRoles.flatMap(key => {
      const spec = draft.bubble.designs[key];
      if (!spec) return [];
      const current = applyBodyStyleToDesignSpec(spec, resolveBodyStyle(baseStyle, key)).design;
      return [current.fill, current.borderColor, current.textColor].flatMap(color => normalizeBodyColor(color) ?? []);
    }),
    [draft.bubble.designs, baseStyle],
  );
  useAppBack(true, () => { if (!busy) onClose(); });
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  // 장식 bitmap은 모달이 열려 있는 동안 공유하고 닫힐 때 해제한다.
  const [cache, setCache] = useState<DecorationBitmapCache>();
  useEffect(() => {
    const next = createDecorationBitmapCache();
    setCache(next);
    return () => next.dispose();
  }, []);
  const previewStyle = useMemo(
    () => applyBodyStylePatchForRoles(baseStyle, selected, draftPatch, touched),
    [baseStyle, selected, draftPatch, touched],
  );
  const mixed = useMemo(
    () => getMixedBodyStyleFields(draft.bubble.designs, previewStyle, selected),
    [draft.bubble.designs, previewStyle, selected],
  );
  const role = selected[0] ?? fallbackRole;
  const original = draft.bubble.designs[role] ?? draft.bubble.designs.bubble_me_1!;
  const design = applyBodyStyleToDesignSpec(original, resolveBodyStyle(previewStyle, role)).design;
  // 바탕은 패널을 열 때의 글자색이 읽히는 색만 추천한다. 글자색은 바탕을 따라 바뀌므로 편집 중인 값을 쓰면 견본이 끄는 도중에 뒤집힌다.
  const savedTextColor = applyBodyStyleToDesignSpec(original, resolveBodyStyle(draft.bubble.bodyStyle, role)).design.textColor;
  const fillRecommendations = useMemo(() => recommendBubbleFills(savedTextColor), [savedTextColor]);
  const update = (patch: BubbleBodyStyle) => {
    // 선택한 말풍선에 이미 같은 값이면 상태를 바꾸지 않는다. 혼합 값은 하나로 맞춰야 하므로 통과시킨다.
    const keys = (Object.keys(patch) as BubbleBodyStyleField[]).filter(key => mixed[key] || patch[key] !== (key === "borderWidth" ? design.borderWidth : normalizeBodyColor(design[key])));
    if (!keys.length) return;
    setDraftPatch(prev => ({ ...prev, ...patch }));
    setTouched(prev => {
      const next = new Set(prev);
      for (const key of keys) next.add(key);
      return next;
    });
  };
  const stepBorderWidth = (delta: number) => update({ borderWidth: clampBorderWidth(design.borderWidth + delta) });
  const apply = async (next?: BubbleBodyStyleMap) => {
    setBusy(true); setError("");
    try {
      await onApply(next);
      // 적용으로 확정된 색만 최근 색에 남긴다.
      if (next) for (const key of ["borderColor", "fill"] as const) if (touched.has(key) && draftPatch[key]) addRecentColor(draftPatch[key]!);
      onClose();
    } catch { setError("말풍선을 적용하지 못했어요. 다시 시도해 주세요."); } finally { setBusy(false); }
  };
  return <dialog ref={dialog} aria-label="말풍선 색" onCancel={e => { e.preventDefault(); if (busy) return; if (openKey) setOpenKey(null); else onClose(); }} className="m-auto max-h-[calc(var(--tt-dvh)-2rem)] w-[calc(100%_-_2rem)] max-w-xl overflow-y-auto overscroll-contain rounded-tt-panel border-0 bg-tt-surface p-0 text-sm text-tt-ink shadow-xl backdrop:bg-black/30">
    <div className="space-y-5 p-4 sm:p-6">
      <header className="flex items-center justify-between"><strong className="text-lg">말풍선 색</strong><button aria-label="닫기" disabled={busy} onClick={onClose} className="grid size-11 place-items-center rounded-full hover:bg-tt-surface-quiet"><X size={20} aria-hidden="true" /></button></header>
      <div className="grid grid-cols-4 gap-2" aria-label="편집할 말풍선">
        {bubbleBodyRoles.map((key, i) => <button key={key} disabled={busy || !draft.bubble.designs[key]} aria-label={labels[i]} aria-pressed={selected.includes(key)} onClick={() => setSelected(s => s.includes(key) ? s.filter(r => r !== key) : [...s, key])} className={`relative min-w-0 rounded-xl border p-2 text-center text-[11px] disabled:opacity-40 ${selected.includes(key) ? "border-tt-ink ring-1 ring-tt-ink" : "border-tt-line"}`}>
          <span className="flex h-16 items-center justify-center sm:h-20"><BubbleCanvas cache={cache} draft={draft} style={previewStyle} role={key} /></span>
          <span>{labels[i]}</span>{selected.includes(key) && <Check size={14} className="absolute right-1 top-1 rounded-full bg-tt-ink text-tt-surface" aria-hidden="true" />}
        </button>)}
      </div>
      {/* 피커를 펼쳐도 결과가 보이도록 미리보기를 위에 붙여 둔다. */}
      <div className={`flex items-center justify-center rounded-xl bg-tt-surface-quiet p-4 ${openKey ? "sticky top-0 z-20 h-28 sm:h-36" : "h-40 sm:h-52"}`} aria-label="말풍선 미리보기"><BubbleCanvas key={role} cache={cache} draft={draft} style={previewStyle} role={role} /></div>
      <p className="text-xs text-tt-ink-muted">{selected.length ? `${selected.length}개 선택 · 바꾼 항목만 적용` : "편집할 말풍선을 선택해 주세요."}</p>
      <fieldset disabled={busy || !selected.length} className="min-w-0 space-y-3 disabled:opacity-40">
        {(["fill", "borderColor"] as const).map(key => {
          const isMixed = mixed[key];
          const label = key === "fill" ? "바탕색" : "외곽선 색";
          const color = normalizeBodyColor(design[key]) ?? design[key];
          const open = openKey === key;
          return <div key={key} className="space-y-3">
            <div className="flex items-center gap-3">
              <span className="flex-1">{label}{isMixed && <span className="ml-1.5 text-[11px] text-tt-ink-muted">혼합</span>}</span>
              <button type="button" aria-label={`${label} 선택`} aria-expanded={open} onClick={() => setOpenKey(open ? null : key)} className={`size-11 shrink-0 rounded-xl border border-black/15 ${open ? "ring-2 ring-tt-ink ring-offset-2" : ""} ${isMixed ? "opacity-50" : ""}`} style={{ backgroundColor: color }} />
              <HexField key={`${selected.join(",")}-${key}`} label={key === "fill" ? "바탕색 HEX" : "외곽선 HEX"} value={color} mixed={isMixed} normalize={normalizeBodyColor} onCommit={next => update({ [key]: next })} />
            </div>
            {key === "fill" && !isMixed && hasBubbleContrastWarning(design.fill, design.textColor) && <p role="status" className="text-xs">글자색 대비가 4.5:1 미만이에요.</p>}
            {open && !busy && selected.length > 0 && <div ref={revealPicker} className="rounded-xl border border-tt-line p-3">
              <ColorWheelPanel key={key} wide showHex={false} label={label} value={color} mixed={isMixed} suggestions={themeColors} recommended={key === "fill" && fillRecommendations.length ? fillRecommendations : undefined} onChange={next => update({ [key]: next })} />
            </div>}
          </div>;
        })}
        <div className="flex items-center gap-3">
          <span className="flex-1">외곽선 두께{mixed.borderWidth && <span className="ml-1.5 text-[11px] text-tt-ink-muted">혼합</span>}</span>
          <div className="flex items-center rounded-xl border border-tt-line">
            {/* 혼합 상태에서는 다른 말풍선의 값을 알 수 없으므로 경계에서도 잠그지 않는다. */}
            <button type="button" aria-label="외곽선 두께 줄이기" disabled={!mixed.borderWidth && design.borderWidth <= 0} onClick={() => stepBorderWidth(-0.5)} className="grid size-11 place-items-center rounded-l-xl hover:bg-tt-surface-quiet disabled:opacity-30"><Minus size={16} aria-hidden="true" /></button>
            <input
              aria-label="외곽선 두께"
              className="w-11 bg-transparent text-center text-base tabular-nums [appearance:textfield] placeholder:text-xs placeholder:text-tt-ink-muted sm:text-sm [&::-webkit-inner-spin-button]:appearance-none"
              type="number"
              inputMode="decimal"
              min={0}
              max={6}
              step={0.5}
              placeholder={mixed.borderWidth ? "혼합" : undefined}
              value={mixed.borderWidth ? "" : design.borderWidth}
              onChange={e => {
                if (e.target.value === "") return;
                const num = Number(e.target.value);
                if (Number.isFinite(num)) update({ borderWidth: clampBorderWidth(num) });
              }}
            />
            <button type="button" aria-label="외곽선 두께 늘리기" disabled={!mixed.borderWidth && design.borderWidth >= 6} onClick={() => stepBorderWidth(0.5)} className="grid size-11 place-items-center rounded-r-xl hover:bg-tt-surface-quiet disabled:opacity-30"><Plus size={16} aria-hidden="true" /></button>
          </div>
        </div>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <footer className="flex gap-3 border-t border-tt-line pt-4">
        <button disabled={busy || !draft.bubble.bodyStyle} className="min-h-11 flex-1 rounded-lg border border-tt-line px-2 text-xs disabled:opacity-40" onClick={() => void apply()}>AI 원본 복원</button>
        <button disabled={busy || !selected.length} className="min-h-11 flex-1 rounded-lg bg-tt-ink text-tt-surface disabled:opacity-40" onClick={() => void apply(previewStyle)}>{busy ? "적용 중…" : "적용"}</button>
      </footer>
    </div>
  </dialog>;
}
