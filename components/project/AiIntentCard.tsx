"use client";
import { useEffect, useState } from "react";
import type { EditableKind, EngineRevisionResponse } from "@/lib/theme/engineResult/client";
import { editableKindLabels, unsupportedTargetGuide } from "@/lib/theme/engineResult/editTargets";
export function AiIntentCard({ response, onConfirm, onEdit, onCancel, onBubbleEdit, freeRemaining, cost }: {
  response: Exclude<EngineRevisionResponse, { status: "queued" }>;
  onConfirm: (kinds: EditableKind[]) => void; onEdit: () => void; onCancel: () => void; onBubbleEdit?: () => void;
  freeRemaining?: number | null; cost?: number;
}) {
  const options = response.status === "confirm" ? response.options : response.status === "ready" ? response.targets : [];
  const [selected, setSelected] = useState<EditableKind[]>([]);
  useEffect(() => { setSelected(response.status === "confirm" ? response.suggested : response.status === "ready" ? response.targets : []); }, [response]);
  const preserved = "preserved" in response ? response.preserved : [];
  const unsupported = "unsupported" in response ? response.unsupported : [];
  return <section aria-label="변경 의도 확인" className="grid gap-3 rounded-xl border border-tt-line p-3 text-sm">
    <strong>{response.status === "busy" ? "이미지를 바꾸는 중이에요" : response.status === "nothing" ? "바꿀 대상을 찾지 못했어요" : response.status === "unsupported" ? "직접 편집할 수 있어요" : "이렇게 바꿀게요"}</strong>
    {options.length > 0 && <fieldset><legend>바꿀 항목</legend>{options.map(kind => <label key={kind} className="flex gap-2 py-1"><input type="checkbox" checked={selected.includes(kind)} onChange={e => setSelected(prev => e.target.checked ? [...prev, kind] : prev.filter(k => k !== kind))} /><span>{editableKindLabels[kind]}{"wording" in response && response.wording[kind] ? ` · ${response.wording[kind]!.slice(0, 300)}` : ""}</span></label>)}</fieldset>}
    {preserved.length > 0 && <p>그대로 둘 항목: {preserved.map(k => editableKindLabels[k]).join(" · ")}</p>}
    {response.status === "confirm" && <p>{response.reason}</p>}
    {unsupported.map(k => <p key={k}>{unsupportedTargetGuide(k)}</p>)}
    {unsupported.includes("bubble") && onBubbleEdit && <button type="button" className="min-h-9 rounded-full border border-tt-line-strong px-3 text-xs" onClick={onBubbleEdit}>말풍선 슬롯 편집</button>}
    <p className="text-xs">크레딧은 차감되지 않았어요.{options.length > 0 && (freeRemaining != null && freeRemaining > 0 ? ` 무료 수정 ${freeRemaining}회 남음` : cost != null ? ` 확정 시 ${cost} 크레딧 사용` : " 확정 시 수정 비용이 적용돼요.")}</p>
    <div className="flex flex-wrap gap-3">{options.length > 0 && <button type="button" className="min-h-9 rounded-full bg-tt-ink px-4 text-xs font-semibold text-tt-surface disabled:opacity-45" disabled={!selected.length} onClick={() => onConfirm(selected)}>바꾸기</button>}<button type="button" className="min-h-9 rounded-full border border-tt-line-strong px-3 text-xs" onClick={onEdit}>요청 고치기</button><button type="button" className="min-h-9 rounded-full px-3 text-xs" onClick={onCancel}>취소</button></div>
  </section>;
}
