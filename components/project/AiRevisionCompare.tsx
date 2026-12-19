"use client";

import { acquireSharedImageUrl, releaseSharedImageUrl } from "@/lib/theme/preview/sharedImageCache";

import { useEffect, useRef, useState } from "react";
import { trackAiInteraction } from "@/lib/analytics/aiFunnel";
import { assembleEngineRevisionForEditor } from "@/lib/theme/engineResult/applyToEditor";
import { captureBaseline, type AiProjectState } from "@/lib/theme/engineResult/aiProject";
import type { RoleDraft } from "@/lib/theme/role/projection";
import type { CanonicalRole } from "@/lib/theme/role/registry";
import type { ThemeDraft } from "@/lib/theme/project/draft";
import type { ThemePlatform } from "@/lib/theme/types";
import type { ThemeTemplateId } from "@/lib/theme/templates";
import { roleLabelKo } from "@/lib/theme/engineResult/editTargets";
import type { AiStagedResult, AiRevisionStaged } from "./hooks/useAiJob";

export function AiRevisionCompare({ staged, current, ai, platform, templateId, onPreview, onApply, onDismiss, applying, analyticsVisible = true }: {
  analyticsVisible?: boolean;
  staged: AiRevisionStaged | AiStagedResult; current: RoleDraft; ai?: AiProjectState; platform: ThemePlatform; templateId: ThemeTemplateId;
  onPreview: (view: ThemeDraft | null) => void; onApply: (roles: CanonicalRole[]) => Promise<boolean | void>; onDismiss: () => void; applying: boolean;
}) {
  const refunded = "revision" in staged && staged.revision.perTarget?.some(t => t.state === "failed" || t.state === "ignored");
  const [overwrite, setOverwrite] = useState<CanonicalRole[]>([]);
  const kind = "revision" in staged ? "revision" : "initial";
  const viewed = useRef<string | undefined>(undefined);
  useEffect(() => { const key = `${staged.jobId}:${staged.manifest.revision}`; if (analyticsVisible && viewed.current !== key) { viewed.current = key; trackAiInteraction("ai_compare_viewed", { kind }); } }, [staged, kind, analyticsVisible]);
  const [showNew, setShowNew] = useState(false);
  const [assembled, setAssembled] = useState<{ result: Awaited<ReturnType<typeof assembleEngineRevisionForEditor>>; staged: typeof staged; current: typeof current; ai: typeof ai; platform: typeof platform; templateId: typeof templateId; overwrite: typeof overwrite } | null>(null);
  const result = assembled && assembled.staged === staged && assembled.current === current && assembled.ai === ai && assembled.platform === platform && assembled.templateId === templateId && assembled.overwrite === overwrite ? assembled.result : null;
  useEffect(() => {
    let active = true;
    void assembleEngineRevisionForEditor(staged.manifest, staged.files, { current, ai: ai ?? { schema: 1, jobId: staged.jobId, appliedRevision: staged.manifest.revision, baseline: captureBaseline(current), appliedAt: new Date().toISOString() }, activePlatform: platform, templateId, changedSlotIds: "changedSlotIds" in staged ? staged.changedSlotIds : [...staged.manifest.slots.android, ...staged.manifest.slots.ios].map(slot => slot.slotId), overwriteRoles: overwrite }).then(r => { if (active) setAssembled({ result: r, staged, current, ai, platform, templateId, overwrite }); });
    return () => { active = false; };
  }, [staged, current, ai, platform, templateId, overwrite]);
  useEffect(() => { onPreview(showNew && result?.ok ? result.platformView : null); return () => onPreview(null); }, [showNew, result, onPreview]);
  return <section aria-label="AI 수정 비교" className="grid min-w-0 gap-3 break-words p-4 [&_button]:min-h-11 [&_label]:min-h-11">
    {"revision" in staged && refunded ? <p role="status">자동 전액 환불 · 무료 수정 횟수 복구</p> : "revision" in staged && <p role="status">{(staged.chargedCredits ?? ai?.revisionCharges?.[staged.revision.id]) === 0 ? "무료 수정 1회 사용" : (staged.chargedCredits ?? ai?.revisionCharges?.[staged.revision.id]) != null ? `${staged.chargedCredits ?? ai?.revisionCharges?.[staged.revision.id]}크레딧 사용` : "이번 수정의 사용 내역은 크레딧 내역에서 확인해 주세요."}</p>}
    <div><button type="button" aria-pressed={!showNew} onClick={() => setShowNew(false)}>지금</button> / <button type="button" aria-pressed={showNew} onClick={() => setShowNew(true)}>새 버전</button></div>
    {!result ? <p>비교 준비 중</p> : !result.ok ? <p role="alert">{result.issues.join(" ")}</p> : <>
      <p>바뀐 요소</p>{result.changedRoles.map(role => <div key={role}>{roleLabelKo(role)}<RoleThumbnail draft={current} role={role} label="이전" /><RoleThumbnail draft={result.incomingRoleDraft} role={role} label="새 버전" /></div>)}
      <fieldset><legend>내가 고친 요소</legend>{[...new Set([...result.keptUserRoles, ...overwrite])].map(role => <label key={role} className="block"><input type="checkbox" checked={overwrite.includes(role)} onChange={e => setOverwrite(prev => e.target.checked ? [...prev,role] : prev.filter(r => r !== role))} />{roleLabelKo(role)} · 내가 고친 것도 새 버전으로 바꾸기</label>)}</fieldset>
      {result.summary.bubbleFallback && <p>말풍선을 합성하지 못해 지금 말풍선을 유지해요.</p>}
      <button type="button" disabled={applying} onClick={async () => { const applied = await onApply(overwrite); if (applied) trackAiInteraction("ai_compare_applied", { kind, applied_roles_count: result.appliedRoles.length, overwrite_count: overwrite.length }); }}>적용</button>
    </>}
    {"revision" in staged && staged.revision.noticesKo.map((n,i) => <p key={i}>{n}</p>)}
    {"revision" in staged && staged.revision.state === "partial" && <><p>일부 요소만 새 버전이에요.</p>{staged.revision.perTarget?.some(t => t.state === "failed" || t.state === "ignored") && <p>이번 수정은 자동 전액 환불돼요. 무료 수정 횟수도 복구돼요.</p>}</>}
    {"revision" in staged && staged.revision.failures.map((f,i) => <p key={i}>{f.whatKo}</p>)}
    <button type="button" disabled={applying} onClick={() => { trackAiInteraction("ai_compare_dismissed", { kind }); onDismiss(); }}>적용 안 함</button>
    {"revision" in staged && <p className="text-xs">적용하지 않아도 마지막 수정 결과는 나중에 다시 볼 수 있어요.</p>}
  </section>;
}
function RoleThumbnail({ draft, role, label }: { draft: RoleDraft; role: CanonicalRole; label: string }) {
  const file = draft.uploads[role]?.find(x => x.id === draft.selections[role])?.file;
  const [url, setUrl] = useState<string>();
  useEffect(() => { if (!file) { setUrl(undefined); return; } const next = acquireSharedImageUrl(file); setUrl(next); return () => releaseSharedImageUrl(next); }, [file]);
  // eslint-disable-next-line @next/next/no-img-element
  return <span className="inline-block p-1">{label}{url ? <img src={url} alt={`${roleLabelKo(role)} ${label}`} className="h-12 w-12 object-contain" /> : <span style={{ backgroundColor: draft.colors[role] }}>{draft.colors[role] ?? "기본값"}</span>}</span>;
}
