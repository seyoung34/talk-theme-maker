"use client";

import { useAppChannel } from "@/components/runtime/AppChannelProvider";
import { getPersistenceNotice } from "@/lib/theme/project/persistenceNotice";
import { canRecolorBubbles, recolorBubbles } from "@/lib/theme/engineResult/compose/dom/recolorBubbles";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  assembleEngineResultForEditor,
  assembleEngineRevisionForEditor,
  type BubbleComposeFallback,
  type ComposeRoleBubblesFn,
  type EngineApplySummary,
} from "@/lib/theme/engineResult/applyToEditor";
import { applyComposedBubblesToRoleDraft } from "@/lib/theme/engineResult/compose/applyComposedRoleBubbles";
import type { EngineResultManifest } from "@/lib/theme/engineResult/manifest";
import type { ThemeDraft } from "@/lib/theme/project/draft";
import { captureBaseline, roleFingerprint, isProtectedColor, mergeRevisionIntoDraft, revisionGlobals, userModifiedRoles, type AiThreadEntry, type AiProjectState } from "@/lib/theme/engineResult/aiProject";
import { resolveRoleAlias } from "@/lib/theme/role/aliases";
import { isCanonicalRole, isBubbleRole, type CanonicalRole } from "@/lib/theme/role/registry";
import type { AiStagedResult, AiRevisionStaged } from "./useAiJob";
import { projectDraftToPlatform, type RoleDraft } from "@/lib/theme/role/projection";
import type { ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";
import { ownedId } from "@/lib/theme/role/ownedId";

export type ApplyEngineResultOutcome =
  | { ok: true; summary: EngineApplySummary }
  | { ok: false; reason: "disabled" | "busy" | "manifest" | "import" | "comparison"; issues?: string[]; comparisonRoles?: CanonicalRole[] }
  /** 메모리상 draft·aiProject는 이미 바뀌었지만 저장에 실패했다. 적용됨 상태는 유지하고 저장 안내만 따로 낸다. */
  | { ok: false; reason: "autosave"; applied: true; issues?: string[] };

export type RetryBubbleComposeOutcome =
  | { ok: true }
  | { ok: false; reason: "disabled" | "busy" | "no-retry" | "compose-failed"; issues?: string[] }
  | { ok: false; reason: "autosave"; applied: true; issues?: string[] };

export type UndoAiApplyOutcome =
  | { ok: true }
  | { ok: false; reason: "disabled" | "busy" | "autosave"; applied?: true; issues?: string[] };

async function flushIssue(flush: () => Promise<unknown>, saveFailed: string): Promise<string[] | undefined> {
  const result = await flush();
  const status = typeof result === "object" && result !== null && "status" in result ? result.status : result;
  if (status === "conflict" || status === "stale") return ["다른 탭에서 변경되어 AI 적용 내용이 저장되지 않았습니다. 이 탭의 작업을 내보내 보관한 뒤 새로고침해 주세요."];
  if (status === "failed") return [saveFailed];
}

export type UseAiResultApplyOptions = {
  staged?: AiStagedResult | null;
  aiProject?: AiProjectState;
  onAiProjectChange?: (next: AiProjectState | undefined) => void;
  roleDraftEnabled: boolean;
  platform: ThemePlatform;
  templateId: ThemeTemplateId;
  activeTemplateKey?: string;
  isBusy: () => boolean;
  getRoleDraft: () => RoleDraft | undefined;
  seedRoleDraft: (next: RoleDraft | undefined) => void;
  replaceDraft: (next: ThemeDraft) => void;
  flushAutosave: () => Promise<unknown>;
  composeBubbles?: ComposeRoleBubblesFn;
  onRevisionApplied?: (before: RoleDraft, after: RoleDraft, roles: readonly CanonicalRole[]) => void;
  /** 초안을 바꾸기 직전에 부르고, 바꾼 직후 돌려받은 함수를 부르면 이전/다음 한 단계가 된다. */
  beginHistory?: () => () => unknown;
};

/**
 * AI 결과 정본 주입과 말풍선 합성 실패 폴백 재시도를 관리한다.
 */
export function useAiResultApply({
  staged,
  aiProject,
  onAiProjectChange,
  roleDraftEnabled,
  platform,
  templateId,
  isBusy,
  activeTemplateKey,
  getRoleDraft,
  seedRoleDraft,
  replaceDraft,
  flushAutosave,
  composeBubbles,
  onRevisionApplied,
  beginHistory,
}: UseAiResultApplyOptions) {
  const { channel } = useAppChannel();
  const saveFailed = getPersistenceNotice(channel).aiApplySaveFailed;
  const originalRef = useRef<RoleDraft | null>(null);
  // 버튼 노출은 렌더에서 결정하므로 ref와 같은 값을 state로도 들고 있는다.
  const [hasOriginal, setHasOriginal] = useState(false);
  const setOriginal = useCallback((next: RoleDraft | null) => { originalRef.current = next; setHasOriginal(next !== null); }, []);
  const [applying, setApplying] = useState(false);
  const applyingRef = useRef(false);
  const [bubbleFallback, setBubbleFallback] = useState<BubbleComposeFallback | null>(null);
  const [lastSummary, setLastSummary] = useState<EngineApplySummary | null>(null);
  const retryContextRef = useRef<{ manifest: EngineResultManifest; files: ReadonlyMap<string, Blob>; roles?: CanonicalRole[] } | null>(null);

  const clearAiApplyState = useCallback(() => {
    setOriginal(null);
    retryContextRef.current = null;
    setBubbleFallback(null);
    setLastSummary(null);
  }, [setOriginal]);

  const scopeKey = `${platform}|${templateId}|${activeTemplateKey ?? ""}`;
  const prevScopeKeyRef = useRef(scopeKey);
  useEffect(() => {
    if (prevScopeKeyRef.current === scopeKey) return;
    prevScopeKeyRef.current = scopeKey;
    setOriginal(null);
    retryContextRef.current = null;
    setBubbleFallback(null);
  }, [scopeKey, setOriginal]);

  const applyEngineResult = useCallback(
    async (
      rawManifest: unknown,
      files: ReadonlyMap<string, Blob>,
      options?: { name?: string; thread?: AiThreadEntry[]; prompt?: string; quality?: number; overwriteRoles?: readonly CanonicalRole[]; /** 적용한 직후 저장하지 않는다. 첫 수정 전까지 기존 최근 작업을 남겨 둘 때 쓴다. */ skipAutosave?: boolean },
    ): Promise<ApplyEngineResultOutcome> => {
      if (!roleDraftEnabled) return { ok: false, reason: "disabled" };
      if (isBusy() || applyingRef.current) return { ok: false, reason: "busy" };
      const prevRoleDraft = getRoleDraft();
      if (!prevRoleDraft) return { ok: false, reason: "disabled" };
      const touched = aiProject ? userModifiedRoles(prevRoleDraft, aiProject) : Object.keys(prevRoleDraft.setBy ?? {}).filter(isCanonicalRole).filter(role => prevRoleDraft.setBy?.[role] === "operator");
      if (touched.length && options?.overwriteRoles === undefined) return { ok: false, reason: "comparison", comparisonRoles: touched };

      applyingRef.current = true;
      setApplying(true);
      try {
        const assembled = await assembleEngineResultForEditor(rawManifest, files, {
          activePlatform: platform,
          templateId,
          name: options?.name,
          composeBubbles,
        });
        if (!assembled.ok) {
          return { ok: false, reason: assembled.stage, issues: assembled.issues };
        }

        const latest = getRoleDraft() ?? prevRoleDraft;
        const modified = aiProject ? userModifiedRoles(latest, aiProject) : Object.keys(latest.setBy ?? {}).filter(isCanonicalRole).filter(role => latest.setBy?.[role] === "operator");
        const kept = modified.filter(role => !options?.overwriteRoles?.includes(role));
        if (kept.length && options?.overwriteRoles === undefined) return { ok: false, reason: "comparison", comparisonRoles: modified };
        const roles = Object.keys(captureBaseline(assembled.roleDraft)).filter(isCanonicalRole).filter(role => !kept.includes(role));
        const next = mergeRevisionIntoDraft(latest, assembled.roleDraft, roles, { protectColors: false });
        next.themeMode = assembled.roleDraft.themeMode;
        // 새 결과로 통째로 바꾸므로 이전 결과의 배색 재료는 남기지 않는다. 사용자의 메인 배경을 남기면 새 재료도 쓰지 않는다.
        next.colorSeeds = kept.includes("main_background") ? undefined : assembled.roleDraft.colorSeeds;
        for (const role of kept) next.setBy![role] = "operator";
        setOriginal(assembled.roleDraft);

        const commit = beginHistory?.();
        seedRoleDraft(next);
        replaceDraft(projectDraftToPlatform(next, platform).draft);
        const defaultBackground = assembled.manifest.plan.backgroundDefault ?? assembled.manifest.backgroundCandidates?.find(candidate => candidate.source === "code" && candidate.status === "ready")?.id;
        onAiProjectChange?.({ schema: 1, thread: options?.thread, prompt: options?.prompt, quality: options?.quality, jobId: assembled.manifest.jobId, appliedRevision: assembled.manifest.revision, baseline: captureBaseline(assembled.roleDraft), appliedAt: new Date().toISOString(), ...(assembled.manifest.backgroundCandidates && defaultBackground ? { applied: { background: defaultBackground } } : {}) });
        commit?.();

        setBubbleFallback(assembled.summary.bubbleFallback);
        setLastSummary(assembled.summary);
        retryContextRef.current = assembled.summary.bubbleFallback
          ? { manifest: assembled.manifest, files }
          : null;

        const issues = options?.skipAutosave ? undefined : await flushIssue(flushAutosave, saveFailed);
        if (issues) return { ok: false, reason: "autosave", applied: true, issues };
        return { ok: true, summary: assembled.summary };
      } finally {
        applyingRef.current = false;
        setApplying(false);
      }
    },
    [
      saveFailed,
      aiProject, onAiProjectChange,
      setOriginal,
      composeBubbles,
      flushAutosave,
      getRoleDraft,
      isBusy,
      platform,
      replaceDraft,
      roleDraftEnabled,
      seedRoleDraft,
      templateId,
      beginHistory,
    ],
  );

  const applyEngineRevision = useCallback(async (staged: AiRevisionStaged, { overwriteRoles }: { overwriteRoles: readonly CanonicalRole[] }): Promise<ApplyEngineResultOutcome> => {
    if (!roleDraftEnabled || !aiProject || staged.jobId !== aiProject.jobId) return { ok: false, reason: "disabled" };
    if (isBusy() || applyingRef.current) return { ok: false, reason: "busy" };
    applyingRef.current = true; setApplying(true);
    try {
      const initial = getRoleDraft();
      if (!initial) return { ok: false, reason: "disabled" };
      // A full manifest can repeat its old mode on an unrelated revision. Compare with the prior AI original when available.
      const previousMode = originalRef.current ? originalRef.current.themeMode : initial.themeMode;
      const applyThemeMode = staged.manifest.plan.mode !== undefined && staged.manifest.plan.mode !== previousMode;
      const options = { activePlatform: platform, templateId, composeBubbles, current: initial, ai: aiProject, changedSlotIds: staged.changedSlotIds, overwriteRoles, applyThemeMode };
      const assembled = await assembleEngineRevisionForEditor(staged.manifest, staged.files, options);
      if (!assembled.ok) return { ok: false, reason: assembled.stage, issues: assembled.issues };
      // 조립 중에도 편집을 허용하므로 적용 직전 정본으로 보호 판단을 다시 한다.
      const latest = getRoleDraft();
      if (latest && latest !== initial) {
        const modified = userModifiedRoles(latest, aiProject);
        assembled.keptUserRoles = assembled.changedRoles.filter(r => !overwriteRoles.includes(r) && (isProtectedColor(latest, r) || modified.includes(r)));
        assembled.appliedRoles = assembled.changedRoles.filter(r => !assembled.keptUserRoles.includes(r) && !(assembled.summary.bubbleFallback && isBubbleRole(r)));
        assembled.roleDraft = mergeRevisionIntoDraft(latest, assembled.incomingRoleDraft, assembled.appliedRoles, { overwriteRoles, globals: revisionGlobals(assembled.incomingRoleDraft, assembled.appliedRoles, { applyThemeMode }) });
        assembled.platformView = projectDraftToPlatform(assembled.roleDraft, platform).draft;
      }
      const recolorRoles = assembled.appliedRoles.filter(isBubbleRole).filter(role => !assembled.keptUserRoles.includes(role));
      if (assembled.roleDraft.bubble.bodyStyle && recolorRoles.length && canRecolorBubbles(assembled.roleDraft, recolorRoles)) {
        try {
          const recolored = await recolorBubbles(assembled.roleDraft, assembled.roleDraft.bubble.bodyStyle, recolorRoles);
          assembled.platformView = projectDraftToPlatform(recolored, platform).draft;
          assembled.roleDraft = recolored;
        } catch {
          // Keep the successfully assembled revision and its style override for a later retry.
        }
      }
      const beforeCommit = getRoleDraft() ?? latest ?? initial;
      const modifiedBeforeCommit = userModifiedRoles(beforeCommit, aiProject);
      assembled.keptUserRoles = assembled.changedRoles.filter(r => !overwriteRoles.includes(r) && (isProtectedColor(beforeCommit, r) || modifiedBeforeCommit.includes(r)));
      assembled.appliedRoles = assembled.changedRoles.filter(r => !assembled.keptUserRoles.includes(r) && !(assembled.summary.bubbleFallback && isBubbleRole(r)));
      assembled.roleDraft = mergeRevisionIntoDraft(beforeCommit, assembled.roleDraft, assembled.appliedRoles, { overwriteRoles, globals: revisionGlobals(assembled.incomingRoleDraft, assembled.appliedRoles, { applyThemeMode }) });
      assembled.platformView = projectDraftToPlatform(assembled.roleDraft, platform).draft;
      const commit = beginHistory?.();
      seedRoleDraft(assembled.roleDraft); replaceDraft(assembled.platformView);
      onRevisionApplied?.(beforeCommit, assembled.roleDraft, assembled.appliedRoles);
      const baseline = { ...aiProject.baseline };
      for (const role of assembled.appliedRoles) baseline[role] = roleFingerprint(assembled.roleDraft, role);
      const chatSlot = assembled.manifest.slots[platform].find(slot => slot.role === "chat_background");
      const appliedBackground = chatSlot && "assetPath" in chatSlot ? assembled.manifest.backgroundCandidates?.find(candidate => candidate.assetPath === chatSlot.assetPath)?.id : undefined;
      onAiProjectChange?.({ ...aiProject, versions: aiProject.versions?.map(v => v.revisionId === staged.revision.id ? { ...v, decision: "applied" } : v), dismissedRevision: aiProject.dismissedRevision && assembled.manifest.revision < aiProject.dismissedRevision.revision ? aiProject.dismissedRevision : undefined, pendingRevisionId: undefined, stagedRevisionId: undefined, stagedSince: undefined, schema: 1, jobId: aiProject.jobId, appliedRevision: assembled.manifest.revision, baseline, appliedAt: new Date().toISOString(), ...(assembled.appliedRoles.includes("chat_background") && appliedBackground ? { applied: { background: appliedBackground } } : {}) });
      commit?.();
      setOriginal(mergeRevisionIntoDraft(originalRef.current ?? assembled.incomingRoleDraft, assembled.incomingRoleDraft, assembled.changedRoles, { protectColors: false, globals: revisionGlobals(assembled.incomingRoleDraft, assembled.appliedRoles, { applyThemeMode }) }));
      retryContextRef.current = assembled.summary.bubbleFallback ? { manifest: assembled.manifest, files: staged.files, roles: assembled.changedRoles.filter(r => isBubbleRole(r) && !assembled.keptUserRoles.includes(r)) } : null;
      setBubbleFallback(assembled.summary.bubbleFallback); setLastSummary(assembled.summary);
      const issues = await flushIssue(flushAutosave, saveFailed);
      if (issues) return { ok: false, reason: "autosave", applied: true, issues };
      return { ok: true, summary: assembled.summary };
    } finally { applyingRef.current = false; setApplying(false); }
  }, [aiProject, composeBubbles, flushAutosave, getRoleDraft, isBusy, onAiProjectChange, onRevisionApplied, platform, replaceDraft, roleDraftEnabled, seedRoleDraft, setOriginal, templateId, saveFailed, beginHistory]);

  const selectBackground = useCallback(async (candidateId: string): Promise<UndoAiApplyOutcome> => {
    if (!roleDraftEnabled || !staged || !aiProject || staged.jobId !== aiProject.jobId) return { ok: false, reason: "disabled" };
    if (isBusy() || applyingRef.current) return { ok: false, reason: "busy" };
    const candidate = staged.manifest.backgroundCandidates?.find(item => item.id === candidateId && item.status === "ready");
    const blob = candidate?.assetPath && staged.files.get(candidate.assetPath);
    const current = getRoleDraft();
    if (!candidate || !blob || !current) return { ok: false, reason: "disabled" };
    applyingRef.current = true;
    setApplying(true);
    try {
      const id = ownedId("chat_background", "upload", `engine-${staged.jobId}-${candidate.id}`);
      const file = new File([blob], `${candidate.id}.png`, { type: "image/png" });
      const next: RoleDraft = { ...current, uploads: { ...current.uploads, chat_background: [{ id, file, source: "user" }] }, selections: { ...current.selections, chat_background: id }, remoteUploadRefs: { ...current.remoteUploadRefs, chat_background: [] }, setBy: { ...current.setBy, chat_background: "auto" } };
      const commit = beginHistory?.();
      seedRoleDraft(next);
      replaceDraft(projectDraftToPlatform(next, platform).draft);
      onAiProjectChange?.({ ...aiProject, applied: { background: candidate.id }, baseline: { ...aiProject.baseline, chat_background: roleFingerprint(next, "chat_background") } });
      commit?.();
      const issues = await flushIssue(flushAutosave, saveFailed);
      return issues ? { ok: false, reason: "autosave", applied: true, issues } : { ok: true };
    } finally { applyingRef.current = false; setApplying(false); }
  }, [aiProject, staged, roleDraftEnabled, isBusy, getRoleDraft, seedRoleDraft, replaceDraft, platform, onAiProjectChange, flushAutosave, saveFailed, beginHistory]);

  const retryBubbleCompose = useCallback(async (): Promise<RetryBubbleComposeOutcome> => {
    if (!roleDraftEnabled) return { ok: false, reason: "disabled" };
    if (isBusy() || applyingRef.current) return { ok: false, reason: "busy" };
    const ctx = retryContextRef.current;
    const currentRoleDraft = getRoleDraft();
    if (!ctx || !currentRoleDraft) return { ok: false, reason: "no-retry" };

    applyingRef.current = true;
    setApplying(true);
    try {
      const compose = composeBubbles ?? applyComposedBubblesToRoleDraft;
      const composed = await compose(currentRoleDraft, ctx.manifest, ctx.files);
      if (!composed.ok) {
        const nextFallback: BubbleComposeFallback = { issues: composed.issues, canRetry: true };
        setBubbleFallback(nextFallback);
        setLastSummary((prev) => (prev ? { ...prev, bubbleFallback: nextFallback } : prev));
        return { ok: false, reason: "compose-failed", issues: composed.issues };
      }

      const latest = getRoleDraft() ?? currentRoleDraft;
      const modified = aiProject ? userModifiedRoles(latest, aiProject) : [];
      const roles = (ctx.roles ?? (["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"] as const)).filter(r => !modified.includes(r));
      const next = mergeRevisionIntoDraft(latest, composed.draft, roles);
      setOriginal(mergeRevisionIntoDraft(originalRef.current ?? composed.draft, composed.draft, roles, { protectColors: false }));
      const projected = projectDraftToPlatform(next, platform);
      const commit = beginHistory?.();
      if (aiProject) {
        const baseline = { ...aiProject.baseline };
        for (const role of roles ?? (["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"] as const)) baseline[role] = roleFingerprint(next, role);
        onAiProjectChange?.({ ...aiProject, baseline });
      }
      seedRoleDraft(next);
      replaceDraft(projected.draft);
      commit?.();
      retryContextRef.current = null;
      setBubbleFallback(null);
      setLastSummary((prev) => (prev ? { ...prev, bubbleFallback: null } : prev));

      const issues = await flushIssue(flushAutosave, saveFailed);
      if (issues) return { ok: false, reason: "autosave", applied: true, issues };
      return { ok: true };
    } finally {
      applyingRef.current = false;
      setApplying(false);
    }
  }, [
      saveFailed,
    aiProject, onAiProjectChange,
    setOriginal,
    composeBubbles,
    flushAutosave,
    getRoleDraft,
    isBusy,
    platform,
    replaceDraft,
    roleDraftEnabled,
    seedRoleDraft,
    beginHistory,
  ]);

  const restorableStaged = staged && staged.jobId === aiProject?.jobId && staged.manifest.revision === aiProject.appliedRevision ? staged : null;
  const canResetAiRole = (role: CanonicalRole) => Boolean((hasOriginal || restorableStaged) && getRoleDraft()?.setBy?.[resolveRoleAlias(role).canonical] === "operator");
  const resetAiRole = useCallback(async (role: CanonicalRole): Promise<UndoAiApplyOutcome> => {
    role = resolveRoleAlias(role).canonical;
    if (isBusy() || applyingRef.current) return { ok: false, reason: "busy" };
    const current = getRoleDraft();
    if (!roleDraftEnabled || !current || (!originalRef.current && !restorableStaged) || !aiProject) return { ok: false, reason: "disabled" };
    applyingRef.current = true; setApplying(true);
    try {
      let original = originalRef.current;
      if (!original && restorableStaged) {
        const assembled = await assembleEngineResultForEditor(restorableStaged.manifest, restorableStaged.files, { activePlatform: platform, templateId, composeBubbles });
        if (!assembled.ok || (assembled.summary.bubbleFallback && isBubbleRole(role))) return { ok: false, reason: "disabled" };
        original = assembled.roleDraft;
        setOriginal(original);
      }
      if (!original) return { ok: false, reason: "disabled" };
      const next = mergeRevisionIntoDraft(getRoleDraft() ?? current, original, [role], { protectColors: false, globals: revisionGlobals(original, [role]) });
      const commit = beginHistory?.();
      seedRoleDraft(next); replaceDraft(projectDraftToPlatform(next, platform).draft);
      onAiProjectChange?.({ ...aiProject, baseline: { ...aiProject.baseline, [role]: roleFingerprint(next, role) } });
      commit?.();
      const issues = await flushIssue(flushAutosave, saveFailed);
      return issues ? { ok: false, reason: "autosave", applied: true, issues } : { ok: true };
    } finally { applyingRef.current = false; setApplying(false); }
  }, [aiProject, composeBubbles, flushAutosave, getRoleDraft, isBusy, onAiProjectChange, platform, replaceDraft, restorableStaged, roleDraftEnabled, seedRoleDraft, setOriginal, templateId, saveFailed, beginHistory]);

  return {
    canResetAiRole,
    resetAiRole,
    applying,
    bubbleFallback,
    lastSummary,
    applyEngineResult,
    applyEngineRevision,
    selectBackground,
    retryBubbleCompose,
    clearAiApplyState,
  };
}
