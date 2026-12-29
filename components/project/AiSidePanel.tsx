"use client";

import { acquireSharedImageUrl, releaseSharedImageUrl } from "@/lib/theme/preview/sharedImageCache";

import { trackAiInteraction, trackAiResultAppliedOnce } from "@/lib/analytics/aiFunnel";

import { useAiConsent } from "@/components/project/hooks/useAiConsent";
import type { UseAiJobReturn } from "@/components/project/hooks/useAiJob";
import type {
  ApplyEngineResultOutcome,
  RetryBubbleComposeOutcome,
  UndoAiApplyOutcome,
} from "@/components/project/hooks/useAiResultApply";
import type { BubbleComposeFallback, EngineApplySummary } from "@/lib/theme/engineResult/applyToEditor";
import {
  summarizeJobProgress
} from "@/lib/theme/engineResult/client";
import { MAX_REFERENCES } from "@/lib/theme/engineResult/referenceLimits";
import { useScrollbarActivity } from "./useScrollbarActivity";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent
} from "react";

import type { AiProjectState } from "@/lib/theme/engineResult/aiProject";
import type { BubbleBodyRole } from "@/lib/theme/engineResult/compose/bodyStyle";
import { chipForSlot } from "@/lib/theme/engineResult/editTargets";
import type { ThemeDraft } from "@/lib/theme/project/draft";
import type { RoleDraft } from "@/lib/theme/role/projection";
import { isCanonicalRole, type CanonicalRole } from "@/lib/theme/role/registry";
import type { ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";
import { AiThread } from "./AiThread";
import type { AiRevisionStaged } from "./hooks/useAiJob";

import type { LocalVariantsControl } from "./hooks/useLocalVariants";
import type { LocalVariant } from "@/lib/theme/localVariants";
import { AiLocalVariants } from "./ai/AiLocalVariants";
import { AiFollowupSection } from "./ai/AiFollowupSection";
import { AiGenerationProgress } from "./ai/AiGenerationProgress";
import { AiPromptComposer, AiPromptError } from "./ai/AiPromptComposer";
import { useAppChannel } from "@/components/runtime/AppChannelProvider";
import { getPersistenceNotice } from "@/lib/theme/project/persistenceNotice";
import { AiResultGallery, AssetPreviewDialog, type ImagePreview } from "./ai/AiResultGallery";

import { AI_GENERATION_QUALITY } from "./aiQuality";

export type AiSidePanelProps = {
  analyticsVisible?: boolean;
  presentation?: "desktop" | "mobile";
  canResetAiRole?: (role: CanonicalRole) => boolean;
  onResetAiRole?: (role: CanonicalRole) => Promise<UndoAiApplyOutcome>;
  onPromptSubmit?: () => void;
  onBubbleEdit?: (role?: BubbleBodyRole) => void;
  onDirectEdit?: () => void;
  aiProject?: AiProjectState;
  currentRoleDraft?: RoleDraft;
  selectedSlot?: { id: string; role: string; kind: string; section?: string };
  platform?: ThemePlatform;
  templateId?: ThemeTemplateId;
  onPreviewRevision?: (view: ThemeDraft | null) => void;
  onApplyEngineRevision?: (staged: AiRevisionStaged, options: { overwriteRoles: readonly CanonicalRole[] }) => Promise<ApplyEngineResultOutcome>;
  onSelectBackground?: (id: string) => Promise<UndoAiApplyOutcome>;
  initialQuality?: number;
  aiJob: UseAiJobReturn;
  applying: boolean;
  bubbleFallback: BubbleComposeFallback | null;
  lastSummary: EngineApplySummary | null;
  onApplyEngineResult: (
    rawManifest: unknown,
    files: ReadonlyMap<string, Blob>,
    options?: { name?: string; prompt?: string; quality?: number; overwriteRoles?: readonly CanonicalRole[] },
  ) => Promise<ApplyEngineResultOutcome>;
  onRetryBubbleCompose: () => Promise<RetryBubbleComposeOutcome>;
  /** 그림을 새로 그리지 않는 무료 A/B. 없으면 모든 요청이 엔진으로 간다. */
  localVariants?: LocalVariantsControl;
};

export function AiSidePanel({
  canResetAiRole, onResetAiRole, aiProject, currentRoleDraft, selectedSlot, platform, templateId, onPreviewRevision, onApplyEngineRevision, onSelectBackground,
  presentation = "desktop", analyticsVisible = true, onPromptSubmit, onDirectEdit, onBubbleEdit, initialQuality = AI_GENERATION_QUALITY,
  aiJob,
  applying,
  bubbleFallback,
  onApplyEngineResult,
  onRetryBubbleCompose,
  localVariants,
}: AiSidePanelProps) {
  const [previewImage, setPreviewImage] = useState<ImagePreview | null>(null);
  const conceptId = useId();
  const stepsDetailsId = useId();
  const { channel } = useAppChannel();
  const [concept, setConcept] = useState("");
  const [newGeneration, setNewGeneration] = useState(false);
  const submitting = useRef(false);
  const { ensureConsent, consentDialog } = useAiConsent();
  const [routing, setRouting] = useState(false);
  const [removedChip, setRemovedChip] = useState<string>();
  const canRevise = aiJob.config?.canRevise === true;
  const showFollowup = canRevise && process.env.NEXT_PUBLIC_AI_FOLLOWUP_ENABLED === "true";
  const slotChip = showFollowup && selectedSlot && selectedSlot.id !== removedChip ? chipForSlot(selectedSlot, { hasPartnerImage: Boolean(aiJob.staged?.manifest.bubbles.partnerPath), integrated: aiJob.staged?.manifest.bubbles.mode === "integrated" }) : undefined;
  const chip = slotChip?.kind === "editable" && slotChip.target === "character" ? undefined : slotChip;
  const lastChipEvent = useRef<string | undefined>(undefined);
  const chipTarget = chip ? chip.kind === "direct" ? "direct" : chip.target : undefined;
  const chipSupported = chip?.kind === "editable";
  useEffect(() => {
    if (!analyticsVisible) return;
    if (!aiProject || !chipTarget || !selectedSlot) { lastChipEvent.current = undefined; return; }
    const key = `${selectedSlot.id}:${chipTarget}`;
    if (lastChipEvent.current === key) return;
    lastChipEvent.current = key;
    trackAiInteraction("ai_edit_target_selected", { target: chipTarget, source: "slot_click", supported: chipSupported });
    if (!chipSupported) trackAiInteraction("ai_edit_target_unsupported", { target: chipTarget as import("@/lib/theme/engineResult/client").UnsupportedTarget | "direct" });
  }, [aiProject, chipTarget, chipSupported, selectedSlot, analyticsVisible]);

  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);

  const [stepsExpanded, setStepsExpanded] = useState(aiJob.isGenerating);

  const prevGeneratingRef = useRef(aiJob.isGenerating);
  const onScrollActivity = useScrollbarActivity();

  const {
    submittedRequest,
    jobStatus,
    downloading,
    isGenerating,
    staged,
    canRetry,
    submit,
    retry,
    markApplied,
    setError,
    setNotice,
  } = aiJob;

  useEffect(() => {
    if (prevGeneratingRef.current !== isGenerating) {
      prevGeneratingRef.current = isGenerating;
      setStepsExpanded(isGenerating);
    }
  }, [isGenerating]);

  useEffect(() => {
    const urls = files.map((file) => acquireSharedImageUrl(file));
    setPreviews(urls);
    return () => {
      for (const url of urls) releaseSharedImageUrl(url);
    };
  }, [files]);

  const partial = aiJob.partial;
  const showComposer = !aiProject || showFollowup;

  const [local, setLocal] = useState<{ scope: string; text: string; variants: [LocalVariant, LocalVariant] | null; appliedId?: LocalVariant["id"] } | null>(null);
  const [localBusy, setLocalBusy] = useState(false);
  // 다른 플랫폼·템플릿·AI 작업의 시안은 버린다.
  const localScope = `${platform}|${templateId}|${aiProject?.jobId ?? ""}`;
  const activeLocal = local?.scope === localScope ? local : null;

  const applyLocal = async (variant: LocalVariant) => {
    if (!localVariants) return;
    setLocalBusy(true);
    setError(null);
    try {
      if (await localVariants.apply(variant)) setLocal((current) => current && { ...current, appliedId: variant.id });
      else setError("다른 작업이 끝난 뒤 다시 적용해 주세요.");
    } catch {
      setError("적용하지 못했어요. 잠시 후 다시 시도해 주세요.");
    } finally {
      setLocalBusy(false);
    }
  };

  const submitConcept = async (engineText?: string) => {
    const pendingConcept = engineText ?? concept.trim();
    if (!pendingConcept || isGenerating || aiJob.restoring || applying || submitting.current || ["asking", "running", "downloading", "staged"].includes(aiJob.revisionPhase.phase)) return;
    // 참고 사진이 있으면 그림을 새로 그려 달라는 요청이다.
    const proposal = engineText === undefined && !files.length ? localVariants?.propose(pendingConcept) : null;
    if (proposal) {
      onPromptSubmit?.();
      setError(null);
      setLocal({ scope: localScope, text: pendingConcept, variants: proposal.variants });
      setConcept("");
      return;
    }
    setLocal(null);
    submitting.current = true;
    onPromptSubmit?.();
    setRouting(true);
    try {
      if (aiProject && !newGeneration) {
        if (!showFollowup || aiProject.revisionDisabled) return;
        const input = { baseManifestRevision: aiProject.appliedRevision, jobId: aiProject.jobId, instruction: pendingConcept, selectedKind: chip?.kind === "editable" ? chip.target : undefined };
        // Diff after the last dismissed manifest: old slots stay excluded, fresh edits to the same slot remain eligible.
        await aiJob.submitRevision(input, { appliedRevision: aiProject.appliedRevision });
        setConcept("");
        return;
      }
      if (!(await ensureConsent())) return;
      const ok = await submit({
        concept: pendingConcept, quality: AI_GENERATION_QUALITY,
        bubbleStructure: "auto",
        files, mode: "create",
      });
      if (ok) {
        setConcept(current => current.trim() === pendingConcept ? "" : current);
        setNewGeneration(false);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "요청을 처리하지 못했습니다.");
    } finally {
      submitting.current = false;
      setRouting(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submitConcept();
  };

  const handleTextareaKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submitConcept();
    }
  };

  const handlePickFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (picked.length === 0) return;
    setFiles((prev) => [...prev, ...picked].slice(0, MAX_REFERENCES));
  };

  const handleRetry = () => {
    if (canRetry && aiJob.generationFailure) {
      void retry();
      return;
    }
  };

  const handleApplyToEditor = async () => {
    if (!staged) return;
    setError(null);
    setNotice(null);
    const options = { name: staged.title, prompt: submittedRequest?.concept, quality: aiJob.submittedRequest?.quality ?? initialQuality };
    let outcome = await onApplyEngineResult(staged.manifest, staged.files, options);
    // 직접 고친 부분이 있으면 그대로 두고 나머지만 적용한다. 되돌리고 싶은 요소는 "AI 기본값으로 되돌리기"로 바꾼다.
    const keptEdits = !outcome.ok && outcome.reason === "comparison";
    if (keptEdits) outcome = await onApplyEngineResult(staged.manifest, staged.files, { ...options, overwriteRoles: [] });
    const keptEditsNotice = "직접 고친 부분은 그대로 유지했어요";
    if (!outcome.ok && outcome.reason === "autosave") {
      // 화면에는 이미 적용됐다. 적용됨 상태는 유지하고 저장 실패만 알린다.
      markApplied();
      if (keptEdits) setNotice(keptEditsNotice);
      setError(`적용했지만 저장하지 못했어요. ${outcome.issues?.[0] ?? "잠시 후 다시 저장해 주세요."}`);
      return true;
    }
    if (!outcome.ok) {
      setError(outcome.reason === "busy" ? "다른 작업이 끝난 뒤 다시 적용해 주세요." : "적용하지 못했어요. 잠시 후 다시 시도해 주세요.");
      return;
    }
    if (staged.source === "engine") trackAiResultAppliedOnce(staged.jobId, { platform: platform ?? "unknown", applied_revision: staged.manifest.revision, has_bubble_fallback: Boolean(outcome.summary.bubbleFallback) });
    markApplied();
    if (keptEdits) setNotice(keptEditsNotice);
    return true;
  };

  const handleRetryBubbleCompose = async () => {
    setError(null);
    const outcome = await onRetryBubbleCompose();
    if (!outcome.ok) {
      setError("말풍선을 다시 합성하지 못했어요. 잠시 후 다시 시도해 주세요.");
    }
  };

  const requestJobId = aiJob.threadJobId ?? (aiJob.thread.length ? undefined : aiProject?.jobId);
  const prompt = submittedRequest?.concept ?? aiProject?.prompt;
  const thread = aiJob.thread.length ? aiJob.thread : aiProject?.thread ?? [];
  const initial = thread[0]?.kind === "user" && thread[0].text === prompt
    ? thread[0]
    : prompt ? { id: "initial", at: submittedRequest?.createdAt ?? aiProject?.appliedAt ?? "", kind: "user" as const, text: prompt } : undefined;
  const entries = canRevise
    ? initial && initial !== thread[0] ? [initial, ...thread] : thread
    : initial ? [initial] : [];

  const progressSummary = jobStatus ? summarizeJobProgress(jobStatus) : null;

  return (
    <div
      className={`tt-ai-drawer tt-auto-scrollbar min-h-0 flex flex-col flex-1 overflow-y-auto [&>*]:shrink-0 ${presentation === "mobile" ? "tt-ai-drawer-mobile" : ""}`}
      onScroll={onScrollActivity}
    >
      {consentDialog}
      {presentation === "mobile" && isGenerating ? <div role="status" className="sticky top-0 z-20 mb-3 rounded-xl border border-tt-line bg-tt-surface px-3 py-2 text-xs font-bold text-tt-ink">{downloading ? "결과 파일 다운로드 중" : progressSummary?.text ?? "작업 요청 중"}</div> : null}

      {(entries.length > 0 || (canRevise && aiProject?.versions?.length)) ? <AiThread requestJobId={initial ? requestJobId : undefined} versions={canRevise ? aiProject?.versions : undefined} onVersion={v => { if (aiProject) aiJob.resumeRevision(aiProject.jobId, v.revisionId, v.baseManifestRevision, v.chargedCredits); }} entries={entries} /> : null}

      {!staged && partial?.plan && (
        <section className="tt-ai-reply" aria-label="생성 계획" aria-live="polite">
          <strong>생성 계획</strong>
          {partial.plan.titleKo && <p>{partial.plan.titleKo}</p>}
          {partial.plan.summaryKo && <p>{partial.plan.summaryKo}</p>}
        </section>
      )}

      <AiGenerationProgress aiJob={aiJob} stepsExpanded={stepsExpanded} setStepsExpanded={setStepsExpanded} stepsDetailsId={stepsDetailsId} />

      <AiPromptError aiJob={aiJob} handleRetry={handleRetry} />

      {chip && aiProject && !newGeneration && <p className="text-xs"><span className="rounded-full bg-tt-surface-quiet px-2.5 py-1 font-semibold">{chip.labelKo}</span> <button type="button" className="min-h-9 px-2 text-tt-ink-soft underline" onClick={() => setRemovedChip(selectedSlot?.id)}>선택 해제</button>{chip.kind !== "editable" && <span className="mt-1 block text-tt-ink-muted">{chip.guideKo}</span>}</p>}
      {newGeneration && <p role="status">새 테마 옵션을 고른 뒤 요청해 주세요.</p>}
      {showFollowup && aiProject && currentRoleDraft && platform && templateId && onPreviewRevision && onApplyEngineRevision && <AiFollowupSection analyticsVisible={analyticsVisible} ai={aiProject} current={currentRoleDraft} platform={platform} templateId={templateId} aiJob={aiJob} applying={applying} onPreview={onPreviewRevision} onApply={onApplyEngineRevision} onDirectEdit={onDirectEdit} onBubbleEdit={onBubbleEdit} onEditRequest={text => setConcept(text)} />}
      {showComposer && activeLocal && <AiLocalVariants variants={activeLocal.variants} appliedId={activeLocal.appliedId} busy={localBusy || applying || isGenerating} onApply={variant => void applyLocal(variant)} onGenerate={() => void submitConcept(activeLocal.text)} />}
      {showComposer && <AiPromptComposer conceptId={conceptId} concept={concept} setConcept={setConcept} files={files} setFiles={setFiles} previews={previews} handleSubmit={handleSubmit} handlePickFiles={handlePickFiles} handleTextareaKeyDown={handleTextareaKeyDown} aiJob={aiJob} aiProject={aiProject} newGeneration={newGeneration} applying={applying} routing={routing} />}

      {showComposer && <hr className="tt-ai-divider" />}

      <AiResultGallery setPreviewImage={setPreviewImage} analyticsVisible={analyticsVisible} aiJob={aiJob} aiProject={aiProject} currentRoleDraft={currentRoleDraft} platform={platform} applying={applying} onBubbleEdit={onBubbleEdit} onSelectBackground={onSelectBackground} bubbleFallback={bubbleFallback} handleRetryBubbleCompose={handleRetryBubbleCompose} />

      {selectedSlot && isCanonicalRole(selectedSlot.role) && canResetAiRole?.(selectedSlot.role) && onResetAiRole && <button type="button" className="mt-3 min-h-9 rounded-full border border-tt-line-strong px-3 text-xs font-semibold text-tt-ink disabled:opacity-45" disabled={applying} onClick={async () => {
        if (!isCanonicalRole(selectedSlot.role)) return;
        const result = await onResetAiRole(selectedSlot.role);
        if (result.ok) { trackAiInteraction("ai_role_reset_to_default", { section: selectedSlot.section ?? "ai", slot_role: selectedSlot.role }); }
        else setError(result.issues?.[0] ?? "AI 기본값으로 되돌리지 못했습니다.");
      }}>AI 기본값으로 되돌리기</button>}
      <footer className={`mt-auto bg-tt-surface ${presentation === "mobile" ? "pt-4" : "sticky bottom-0 z-10 py-3"}`}>
            <button
              type="button"
              onClick={() => void handleApplyToEditor()}
              disabled={!staged || applying || isGenerating || aiJob.restoring}
              className="tt-press inline-flex min-h-9 w-full items-center justify-center rounded-full border border-tt-line-strong bg-tt-ink px-3 py-2 text-xs font-bold text-tt-surface transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring disabled:opacity-45"
            >
              {applying ? "적용 중..." : "테마에 적용"}
            </button>
{isGenerating && <p role="status" className="mt-2 text-center text-xs text-tt-ink-muted">생성이 끝나면 적용할 수 있어요</p>}
{aiJob.restoring && <p role="status" className="mt-2 text-center text-xs text-tt-ink-muted">불러온 뒤에 요청하고 적용할 수 있어요</p>}
<p className="mt-2 text-center text-[11px] text-tt-ink-muted">{getPersistenceNotice(channel).aiSplit}</p>
</footer>
      {previewImage && <AssetPreviewDialog image={previewImage} onClose={() => setPreviewImage(null)} />}
    </div>
  );
}
