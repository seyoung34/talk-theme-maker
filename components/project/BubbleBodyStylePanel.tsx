"use client";

import { acquireSharedImageUrl, releaseSharedImageUrl } from "@/lib/theme/preview/sharedImageCache";

import { useEffect, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import type { RoleDraft } from "@/lib/theme/role/projection";
import { generateBubbleAsset } from "@/lib/theme/bubbleBuilder/render";
import { applyBodyStyleToDesignSpec, bubbleBodyRoles, resolveBodyStyle, hasBubbleContrastWarning, normalizeBodyColor, type BubbleBodyRole, type BubbleBodyStyleMap } from "@/lib/theme/engineResult/compose/bodyStyle";

const labels = ["나의 첫 말풍선", "나의 이어진 말풍선", "상대 첫 말풍선", "상대 이어진 말풍선"];
function BubbleImage({ draft, style, role }: { draft: RoleDraft; style: BubbleBodyStyleMap; role: BubbleBodyRole }) {
  const [url, setUrl] = useState("");
  const original = draft.bubble.designs[role];
  useEffect(() => {
    let active = true;
    let objectUrl: string | undefined;
    if (original) void generateBubbleAsset({ spec: applyBodyStyleToDesignSpec(original, resolveBodyStyle(style, role)), platform: "ios", variant: role.endsWith("1") ? "first" : "group", decorationFiles: draft.bubble.decorationSources }).then(result => {
      if (active) { objectUrl = acquireSharedImageUrl(result.asset.file); setUrl(objectUrl); }
    }).catch(() => { if (active) setUrl(""); });
    return () => { active = false; if (objectUrl) releaseSharedImageUrl(objectUrl); };
  }, [original, draft.bubble.decorationSources, style, role]);
  // Artwork keeps its native aspect ratio, including transparent decoration margins.
  return url ? /* eslint-disable-next-line @next/next/no-img-element */
  <img src={url} alt="" className="h-full w-full object-contain" /> : <span className="text-xs text-neutral-500">미리보기 준비 중</span>;
}
export function BubbleBodyStylePanel({ draft, onApply, onClose }: { draft: RoleDraft; onApply: (style?: BubbleBodyStyleMap) => Promise<void>; onClose: () => void }) {
  const [selected, setSelected] = useState<BubbleBodyRole[]>(["bubble_me_1"]);
  const [style, setStyle] = useState<BubbleBodyStyleMap>(draft.bubble.bodyStyle ?? {});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const role = selected[0] ?? "bubble_me_1";
  const original = draft.bubble.designs[role] ?? draft.bubble.designs.bubble_me_1!;
  const design = applyBodyStyleToDesignSpec(original, resolveBodyStyle(style, role)).design;
  const update = (patch: NonNullable<BubbleBodyStyleMap["me"]>) => setStyle(s => {
    const next = { ...s };
    for (const key of selected) next[key] = { ...s[key], ...patch };
    return next;
  });
  const apply = async (next?: BubbleBodyStyleMap) => {
    setBusy(true); setError("");
    try { await onApply(next); onClose(); } catch { setError("말풍선을 적용하지 못했어요. 다시 시도해 주세요."); } finally { setBusy(false); }
  };
  return <dialog ref={dialog} aria-label="말풍선 색" onCancel={e => { e.preventDefault(); if (!busy) onClose(); }} className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%_-_2rem)] max-w-xl overflow-y-auto rounded-2xl border-0 bg-white p-0 text-sm text-neutral-900 shadow-xl backdrop:bg-black/30">
    <div className="space-y-5 p-4 sm:p-6">
      <header className="flex items-center justify-between"><strong className="text-lg">말풍선 색</strong><button aria-label="닫기" disabled={busy} onClick={onClose} className="grid size-10 place-items-center rounded-full hover:bg-neutral-100"><X size={20} aria-hidden="true" /></button></header>
      <div className="grid grid-cols-4 gap-2" aria-label="편집할 말풍선">
        {bubbleBodyRoles.map((key, i) => <button key={key} disabled={busy || !draft.bubble.designs[key]} aria-label={labels[i]} aria-pressed={selected.includes(key)} onClick={() => setSelected(s => s.includes(key) ? s.filter(r => r !== key) : [...s, key])} className={`relative min-w-0 rounded-xl border p-2 text-center text-[11px] disabled:opacity-40 ${selected.includes(key) ? "border-neutral-900 ring-1 ring-neutral-900" : "border-neutral-200"}`}>
          <span className="flex h-16 items-center justify-center sm:h-20"><BubbleImage draft={draft} style={style} role={key} /></span>
          <span>{labels[i]}</span>{selected.includes(key) && <Check size={14} className="absolute right-1 top-1 rounded-full bg-neutral-900 text-white" aria-hidden="true" />}
        </button>)}
      </div>
      <div className="flex h-40 items-center justify-center rounded-xl bg-neutral-100 p-4 sm:h-52" aria-label="말풍선 미리보기"><BubbleImage draft={draft} style={style} role={role} /></div>
      <p className="text-xs text-neutral-500">{selected.length ? `${selected.length}개 선택 · 선택한 말풍선에 함께 적용해요.` : "편집할 말풍선을 선택해 주세요."}</p>
      <fieldset disabled={busy || !selected.length} className="min-w-0 space-y-3 disabled:opacity-40">
        {(["fill", "borderColor"] as const).map(key => <label key={key} className="flex items-center gap-3"><span className="flex-1">{key === "fill" ? "바탕색" : "외곽선 색"}</span><input type="color" aria-label={key === "fill" ? "바탕색 선택" : "외곽선 색 선택"} value={design[key]} onChange={e => update({ [key]: e.target.value })} /><input className="w-24 rounded-lg border border-neutral-200 p-2" aria-label={key === "fill" ? "바탕색 HEX" : "외곽선 HEX"} defaultValue={design[key]} key={`${role}-${design[key]}`} onBlur={e => { const color = normalizeBodyColor(e.target.value); if (color) update({ [key]: color }); else e.target.value = design[key]; }} /></label>)}
        <label className="flex items-center gap-3"><span className="flex-1">외곽선 두께</span><input aria-label="외곽선 두께" className="w-20 rounded-lg border border-neutral-200 p-2" type="number" min={0} max={6} step={0.5} value={design.borderWidth} onChange={e => update({ borderWidth: Number(e.target.value) })} /><span>px</span></label>
      </fieldset>
      {hasBubbleContrastWarning(design.fill, design.textColor) && <p role="status">글자색 대비가 4.5:1 미만이에요.</p>}
      {error && <p role="alert">{error}</p>}
      <footer className="flex gap-3 border-t border-neutral-100 pt-4">
        <button disabled={busy || !draft.bubble.bodyStyle} className="min-h-11 flex-1 rounded-lg border border-neutral-200 px-2 text-xs disabled:opacity-40" onClick={() => void apply()}>AI 원본으로 되돌리기</button>
        <button disabled={busy || !selected.length} className="min-h-11 flex-1 rounded-lg bg-neutral-900 text-white disabled:opacity-40" onClick={() => void apply(style)}>{busy ? "적용 중…" : "적용"}</button>
      </footer>
    </div>
  </dialog>;
}
