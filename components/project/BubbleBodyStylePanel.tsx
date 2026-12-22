"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, X } from "lucide-react";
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
    {!loaded && <span className="text-xs text-neutral-500">미리보기 준비 중</span>}
  </>;
}
export function BubbleBodyStylePanel({ draft, initialRole, onApply, onClose }: { draft: RoleDraft; initialRole?: BubbleBodyRole; onApply: (style?: BubbleBodyStyleMap) => Promise<void>; onClose: () => void }) {
  const validInitial = initialRole && draft.bubble.designs[initialRole] ? initialRole : undefined;
  const fallbackRole = validInitial ?? (draft.bubble.designs.bubble_me_1 ? "bubble_me_1" : bubbleBodyRoles.find(r => draft.bubble.designs[r]) ?? "bubble_me_1");
  const [selected, setSelected] = useState<BubbleBodyRole[]>([fallbackRole]);
  const [baseStyle] = useState<BubbleBodyStyleMap>(draft.bubble.bodyStyle ?? {});
  const [draftPatch, setDraftPatch] = useState<BubbleBodyStyle>({});
  const [touched, setTouched] = useState<Set<BubbleBodyStyleField>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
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
  const apply = async (next?: BubbleBodyStyleMap) => {
    setBusy(true); setError("");
    try { await onApply(next); onClose(); } catch { setError("말풍선을 적용하지 못했어요. 다시 시도해 주세요."); } finally { setBusy(false); }
  };
  return <dialog ref={dialog} aria-label="말풍선 색" onCancel={e => { e.preventDefault(); if (!busy) onClose(); }} className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%_-_2rem)] max-w-xl overflow-y-auto rounded-2xl border-0 bg-white p-0 text-sm text-neutral-900 shadow-xl backdrop:bg-black/30">
    <div className="space-y-5 p-4 sm:p-6">
      <header className="flex items-center justify-between"><strong className="text-lg">말풍선 색</strong><button aria-label="닫기" disabled={busy} onClick={onClose} className="grid size-10 place-items-center rounded-full hover:bg-neutral-100"><X size={20} aria-hidden="true" /></button></header>
      <div className="grid grid-cols-4 gap-2" aria-label="편집할 말풍선">
        {bubbleBodyRoles.map((key, i) => <button key={key} disabled={busy || !draft.bubble.designs[key]} aria-label={labels[i]} aria-pressed={selected.includes(key)} onClick={() => setSelected(s => s.includes(key) ? s.filter(r => r !== key) : [...s, key])} className={`relative min-w-0 rounded-xl border p-2 text-center text-[11px] disabled:opacity-40 ${selected.includes(key) ? "border-neutral-900 ring-1 ring-neutral-900" : "border-neutral-200"}`}>
          <span className="flex h-16 items-center justify-center sm:h-20"><BubbleCanvas cache={cache} draft={draft} style={previewStyle} role={key} /></span>
          <span>{labels[i]}</span>{selected.includes(key) && <Check size={14} className="absolute right-1 top-1 rounded-full bg-neutral-900 text-white" aria-hidden="true" />}
        </button>)}
      </div>
      <div className="flex h-40 items-center justify-center rounded-xl bg-neutral-100 p-4 sm:h-52" aria-label="말풍선 미리보기"><BubbleCanvas key={role} cache={cache} draft={draft} style={previewStyle} role={role} /></div>
      <p className="text-xs text-neutral-500">{selected.length ? `${selected.length}개 선택 · 변경한 속성만 선택한 말풍선에 적용해요.` : "편집할 말풍선을 선택해 주세요."}</p>
      <fieldset disabled={busy || !selected.length} className="min-w-0 space-y-3 disabled:opacity-40">
        {(["fill", "borderColor"] as const).map(key => {
          const isMixed = mixed[key];
          const label = key === "fill" ? "바탕색" : "외곽선 색";
          return <label key={key} className="flex items-center gap-3">
            <span className="flex-1">{label}{isMixed && <span className="ml-1.5 text-[11px] text-neutral-400">혼합</span>}</span>
            <input type="color" aria-label={`${label} 선택`} className={isMixed ? "opacity-50" : undefined} value={design[key]} onChange={e => { const color = normalizeBodyColor(e.target.value); if (color) update({ [key]: color }); }} />
            <input
              className="w-24 rounded-lg border border-neutral-200 p-2 placeholder:text-neutral-400"
              aria-label={key === "fill" ? "바탕색 HEX" : "외곽선 HEX"}
              placeholder={isMixed ? "혼합" : undefined}
              defaultValue={isMixed ? "" : design[key]}
              key={`${selected.join(",")}-${key}-${isMixed ? "mixed" : design[key]}`}
              onBlur={e => {
                const raw = e.target.value.trim();
                if (!raw && isMixed) return;
                const color = normalizeBodyColor(raw);
                const currentColor = normalizeBodyColor(design[key]) ?? design[key];
                if (color) {
                  if (!isMixed && color === currentColor) return;
                  update({ [key]: color });
                } else e.target.value = isMixed ? "" : design[key];
              }}
            />
          </label>;
        })}
        <label className="flex items-center gap-3">
          <span className="flex-1">외곽선 두께{mixed.borderWidth && <span className="ml-1.5 text-[11px] text-neutral-400">혼합</span>}</span>
          <input
            aria-label="외곽선 두께"
            className="w-20 rounded-lg border border-neutral-200 p-2 placeholder:text-neutral-400"
            type="number"
            min={0}
            max={6}
            step={0.5}
            placeholder={mixed.borderWidth ? "혼합" : undefined}
            value={mixed.borderWidth ? "" : design.borderWidth}
            onChange={e => {
              if (e.target.value === "") return;
              const num = Number(e.target.value);
              if (Number.isFinite(num)) update({ borderWidth: Math.max(0, Math.min(6, num)) });
            }}
          />
          <span>px</span>
        </label>
      </fieldset>
      {!mixed.fill && hasBubbleContrastWarning(design.fill, design.textColor) && <p role="status">글자색 대비가 4.5:1 미만이에요.</p>}
      {error && <p role="alert">{error}</p>}
      <footer className="flex gap-3 border-t border-neutral-100 pt-4">
        <button disabled={busy || !draft.bubble.bodyStyle} className="min-h-11 flex-1 rounded-lg border border-neutral-200 px-2 text-xs disabled:opacity-40" onClick={() => void apply()}>AI 원본으로 되돌리기</button>
        <button disabled={busy || !selected.length} className="min-h-11 flex-1 rounded-lg bg-neutral-900 text-white disabled:opacity-40" onClick={() => void apply(previewStyle)}>{busy ? "적용 중…" : "적용"}</button>
      </footer>
    </div>
  </dialog>;
}
