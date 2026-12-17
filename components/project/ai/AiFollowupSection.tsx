"use client";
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
import { AiRevisionCompare } from "../AiRevisionCompare";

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
  useEffect(() => { if (ai.pendingRevisionId && phase.phase === "idle") resumeRevision(ai.jobId, ai.pendingRevisionId, ai.appliedRevision); }, [ai.pendingRevisionId, ai.jobId, ai.appliedRevision, resumeRevision, phase.phase]);
  return <section aria-label="AI 수정" className="grid gap-3">
    {(phase.phase === "confirm" || phase.phase === "answered") && <AiIntentCard response={phase.response} freeRemaining={aiJob.config?.billing?.freeRevisionsRemaining} cost={aiJob.config?.billing?.revisionCost} onConfirm={kinds => { aiJob.resolveIntent("confirmed"); void aiJob.confirmRevision(kinds); }} onEdit={() => { onEditRequest(phase.input.instruction); aiJob.resolveIntent("edited"); aiJob.clearRevision(); }} onCancel={() => { aiJob.resolveIntent("cancelled"); aiJob.clearRevision(); }} onBubbleEdit={onBubbleEdit} />}
    {(phase.phase === "asking" || phase.phase === "running" || phase.phase === "downloading") && <p role="status">{phase.phase === "running" ? phase.revision.targets.map(k => targetLabels[k]).join(", ") + " 다시 그리는 중" : "수정 결과 준비 중"}</p>}
    {phase.phase === "failed" && <p role="alert">{phase.message}{phase.status === 402 && <Link href="/credits" target="_blank" rel="noopener noreferrer">크레딧 충전하기</Link>}<button onClick={() => void aiJob.retryRevision()}>다시 시도</button>{onDirectEdit && <button onClick={onDirectEdit}>직접 편집</button>}<a href="/template">템플릿 둘러보기</a></p>}
    {phase.phase === "staged" && <AiRevisionCompare analyticsVisible={analyticsVisible} staged={phase.staged} current={current} ai={ai} platform={platform} templateId={templateId} applying={applying} onPreview={onPreview} onDismiss={aiJob.clearRevision} onApply={async roles => { const result = await onApply(phase.staged, { overwriteRoles: roles }); if (result.ok) { aiJob.appendThread("result", "수정 결과를 적용했어요."); aiJob.clearRevision(); aiJob.setNotice("적용했어요."); return true; } else if (result.reason === "autosave") { aiJob.clearRevision(); aiJob.setError(`적용했지만 저장하지 못했어요. ${result.issues?.[0] ?? "잠시 후 다시 저장해 주세요."}`); } else aiJob.setError(result.issues?.[0] ?? "수정 결과를 적용하지 못했어요."); return result.reason === "autosave"; }} />}
  </section>;
}
