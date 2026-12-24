"use client";
import { BillingLink } from "@/components/runtime/BillingLink";
import { revisionComparisonSince } from "@/lib/theme/engineResult/aiProject";
import { trackAiInteraction } from "@/lib/analytics/aiFunnel";
import Link from "next/link";

import type { UseAiJobReturn } from "@/components/project/hooks/useAiJob";
import {
  useEffect,
  useRef
} from "react";

import type { AiProjectState } from "@/lib/theme/engineResult/aiProject";
import { editableKindLabels } from "@/lib/theme/engineResult/editTargets";
import type { ThemeDraft } from "@/lib/theme/project/draft";
import type { RoleDraft } from "@/lib/theme/role/projection";
import type { ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";
import { AiIntentCard } from "../AiIntentCard";
import { AiRevisionResult } from "../AiRevisionResult";

import type { AiSidePanelProps } from "../AiSidePanel";
export function AiFollowupSection({ analyticsVisible, ai, current, platform, templateId, aiJob, applying, onPreview, onApply, onDirectEdit, onEditRequest, onBubbleEdit }: {
  analyticsVisible: boolean; ai: AiProjectState; current: RoleDraft; platform: ThemePlatform; templateId: ThemeTemplateId; aiJob: UseAiJobReturn; applying: boolean;
  onBubbleEdit?: () => void; onEditRequest: (text: string) => void; onDirectEdit?: () => void; onPreview: (view: ThemeDraft | null) => void; onApply: NonNullable<AiSidePanelProps["onApplyEngineRevision"]>;
}) {
  const targetLabels = editableKindLabels;
  const phase = aiJob.revisionPhase;
  const lastUnsupported = useRef<string>("");
  useEffect(() => {
    if (!analyticsVisible) return;
    const targets = phase.phase === "confirm" ? (phase.response.status === "confirm" ? phase.response.unsupported : []) : phase.phase === "answered" && phase.response.status === "unsupported" ? phase.response.unsupported : [];
    const key = targets.join(",");
    if (lastUnsupported.current !== key) { lastUnsupported.current = key; for (const target of targets) trackAiInteraction("ai_edit_target_unsupported", { target }); }
  }, [phase, analyticsVisible]);
  const resumeRevision = aiJob.resumeRevision;
  useEffect(() => { if (!ai.revisionDisabled && (ai.pendingRevisionId || ai.stagedRevisionId) && phase.phase === "idle") resumeRevision(ai.jobId, (ai.pendingRevisionId || ai.stagedRevisionId)!, ai.stagedRevisionId ? (ai.stagedSince ?? ai.appliedRevision) : revisionComparisonSince(ai), ai.revisionCharges?.[(ai.pendingRevisionId || ai.stagedRevisionId)!]); }, [ai, resumeRevision, phase.phase]);
  return <section aria-label="AI 수정" className="grid gap-3">
    {ai.revisionDisabled && <p role="status">이 작업의 AI 수정을 사용할 수 없어요. 직접 편집과 대화 기록은 유지돼요.</p>}
    {(phase.phase === "confirm" || phase.phase === "answered") && <AiIntentCard response={phase.response} credits={aiJob.config?.billing?.credits} freeRemaining={aiJob.config?.billing?.freeRevisionsRemaining} cost={aiJob.config?.billing?.revisionCost} onConfirm={kinds => { aiJob.resolveIntent("confirmed"); return aiJob.confirmRevision(kinds); }} onEdit={() => { onEditRequest(phase.input.instruction); aiJob.resolveIntent("edited"); aiJob.clearRevision(); }} onCancel={() => { aiJob.resolveIntent("cancelled"); aiJob.clearRevision(); }} onBubbleEdit={onBubbleEdit} />}
    {(phase.phase === "asking" || phase.phase === "running" || phase.phase === "downloading") && <p role="status">{phase.phase === "running" ? phase.revision.targets.map(k => targetLabels[k]).join(", ") + " 다시 그리는 중" : phase.phase === "asking" ? "요청을 확인하고 있어요" : "수정 결과 준비 중"}</p>}
    {phase.phase === "failed" && <p role="alert">{phase.message}{phase.status === 402 && <BillingLink href="/credits" target="_blank" rel="noopener noreferrer" className="mx-2 font-semibold underline">크레딧 충전하기</BillingLink>}<button type="button" className="min-h-11 rounded-full border border-tt-line px-4" onClick={() => void aiJob.retryRevision()}>다시 시도</button>{onDirectEdit && <button type="button" className="min-h-11 rounded-full border border-tt-line px-4" onClick={onDirectEdit}>직접 편집</button>}</p>}
    {phase.phase === "idle" && ai.dismissedRevision && !ai.revisionDisabled && <button type="button" className="min-h-9 justify-self-start rounded-full border border-tt-line-strong px-3 text-xs font-semibold" onClick={() => resumeRevision(ai.jobId, ai.dismissedRevision!.id, ai.dismissedRevision!.since, ai.revisionCharges?.[ai.dismissedRevision!.id])}>지난 수정 결과 다시 보기</button>}
    {phase.phase === "staged" && <AiRevisionResult key={`${phase.staged.jobId}:${phase.staged.revision.id}`} analyticsVisible={analyticsVisible} staged={phase.staged} current={current} ai={ai} platform={platform} templateId={templateId} applying={applying} onPreview={onPreview} onDismiss={aiJob.dismissRevision} onApply={async roles => { const result = await onApply(phase.staged, { overwriteRoles: roles }); if (result.ok) { aiJob.appendThread("result", "수정 결과를 적용했어요."); aiJob.clearRevision(); aiJob.setNotice("적용했어요."); return true; } else if (result.reason === "autosave") { aiJob.clearRevision(); aiJob.setError(`적용했지만 저장하지 못했어요. ${result.issues?.[0] ?? "잠시 후 다시 저장해 주세요."}`); } else aiJob.setError("수정 결과를 적용하지 못했어요. 잠시 후 다시 시도해 주세요."); return result.reason === "autosave"; }} />}
  </section>;
}
