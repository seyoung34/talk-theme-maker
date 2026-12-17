"use client";
import { useState } from "react";
import type { RoleDraft } from "@/lib/theme/role/projection";
import { applyBodyStyleToDesignSpec, hasBubbleContrastWarning, normalizeBodyColor, type BubbleBodyStyleMap } from "@/lib/theme/engineResult/compose/bodyStyle";

export function BubbleBodyStylePanel({ draft, onApply, onClose }: { draft: RoleDraft; onApply: (style?: BubbleBodyStyleMap) => Promise<void>; onClose: () => void }) {
  const [side, setSide] = useState<"me" | "you">("me");
  const [style, setStyle] = useState<BubbleBodyStyleMap>(draft.bubble.bodyStyle ?? {});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const original = draft.bubble.designs[side === "me" ? "bubble_me_1" : "bubble_you_1"]!;
  const design = applyBodyStyleToDesignSpec(original, style[side]).design;
  const update = (patch: NonNullable<BubbleBodyStyleMap["me"]>) => setStyle(s => ({ ...s, [side]: { ...s[side], ...patch } }));
  const apply = async (next?: BubbleBodyStyleMap) => {
    setBusy(true); setError("");
    try { await onApply(next); onClose(); } catch { setError("말풍선을 적용하지 못했어요. 다시 시도해 주세요."); } finally { setBusy(false); }
  };
  return <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/30 p-4" role="dialog" aria-modal="true" aria-label="말풍선 색">
    <div className="w-full max-w-sm space-y-4 rounded-2xl max-h-[calc(100dvh-2rem)] overflow-y-auto bg-white p-5 text-sm text-neutral-900">
      <div className="flex items-center justify-between"><strong>말풍선 색</strong><button disabled={busy} onClick={onClose}>닫기</button></div>
      <div className="flex gap-2">{(["me", "you"] as const).map(s => <button key={s} aria-pressed={side === s} className={`min-h-11 flex-1 rounded-lg border ${side === s ? "bg-neutral-900 text-white" : "bg-white"}`} onClick={() => setSide(s)}>{s === "me" ? "내 말풍선" : "상대 말풍선"}</button>)}</div>
      {(["fill", "borderColor"] as const).map(key => <label key={key} className="flex items-center gap-3"><span className="flex-1">{key === "fill" ? "바탕색" : "외곽선 색"}</span><input type="color" aria-label={key === "fill" ? "바탕색 선택" : "외곽선 색 선택"} value={design[key]} onChange={e => update({ [key]: e.target.value })} /><input className="w-24 rounded border p-2" aria-label={key === "fill" ? "바탕색 HEX" : "외곽선 HEX"} defaultValue={design[key]} key={`${side}-${design[key]}`} onBlur={e => { const color = normalizeBodyColor(e.target.value); if (color) update({ [key]: color }); else e.target.value = design[key]; }} /></label>)}
      <label className="flex items-center gap-3"><span className="flex-1">외곽선 두께 (0=없음)</span><input className="w-24 rounded border p-2" type="number" min={0} max={6} step={0.5} value={style[side]?.borderWidth ?? design.borderWidth} onChange={e => update({ borderWidth: Number(e.target.value) })} /></label>
      <div className="rounded-xl bg-neutral-100 p-5"><span className="inline-block rounded-xl px-5 py-3" style={{ background: design.fill, color: design.textColor, border: `${design.borderWidth}px solid ${design.borderColor}` }}>미리보기</span></div>
      {hasBubbleContrastWarning(design.fill, design.textColor) && <p role="status">글자색 대비가 4.5:1 미만이에요.</p>}
      <button className="min-h-11 w-full rounded-lg border" onClick={() => setStyle(s => ({ ...s, [side === "me" ? "you" : "me"]: { fill: design.fill, borderColor: design.borderColor, borderWidth: design.borderWidth } }))}>양쪽 같은 톤으로</button>
      <button disabled={busy || !draft.bubble.bodyStyle} className="min-h-11 w-full disabled:opacity-40" onClick={() => void apply()}>AI 원본으로 되돌리기</button>
      {error && <p role="alert">{error}</p>}
      <button disabled={busy} className="min-h-11 w-full rounded-lg bg-neutral-900 text-white disabled:opacity-40" onClick={() => void apply(style)}>{busy ? "적용 중…" : "적용"}</button>
    </div>
  </div>;
}
