"use client";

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
import { captureBaseline, roleFingerprint, mergeRevisionIntoDraft, userModifiedRoles, type AiProjectState } from "@/lib/theme/engineResult/aiProject";
import { isBubbleRole, type CanonicalRole } from "@/lib/theme/role/registry";
import type { AiRevisionStaged } from "./useAiJob";
import { projectDraftToPlatform, type RoleDraft } from "@/lib/theme/role/projection";
import type { ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";

export type AiApplySnapshot = {
  aiProject?: AiProjectState;
  roleDraft: RoleDraft;
  view: ThemeDraft;
  platform: ThemePlatform;
};

export type ApplyEngineResultOutcome =
  | { ok: true; summary: EngineApplySummary }
  | { ok: false; reason: "disabled" | "busy" | "manifest" | "import"; issues?: string[] };

export type RetryBubbleComposeOutcome =
  | { ok: true }
  | { ok: false; reason: "disabled" | "busy" | "no-retry" | "compose-failed"; issues?: string[] };

export type UndoAiApplyOutcome =
  | { ok: true }
  | { ok: false; reason: "disabled" | "busy" | "no-snapshot" };

export type UseAiResultApplyOptions = {
  aiProject?: AiProjectState;
  onAiProjectChange?: (next: AiProjectState | undefined) => void;
  roleDraftEnabled: boolean;
  platform: ThemePlatform;
  templateId: ThemeTemplateId;
  activeTemplateKey?: string;
  isBusy: () => boolean;
  getDraft: () => ThemeDraft;
  getRoleDraft: () => RoleDraft | undefined;
  seedRoleDraft: (next: RoleDraft | undefined) => void;
  replaceDraft: (next: ThemeDraft) => void;
  flushAutosave: () => Promise<unknown>;
  skipDefaultSelectionReset?: () => void;
  composeBubbles?: ComposeRoleBubblesFn;
};

/**
 * AI 결과 정본 주입(S2)과 적용 직전 스냅샷·1단계 되돌리기(S3), 말풍선 합성 실패 폴백 재시도를 관리한다.
 */
export function useAiResultApply({
  aiProject,
  onAiProjectChange,
  roleDraftEnabled,
  platform,
  templateId,
  activeTemplateKey,
  isBusy,
  getDraft,
  getRoleDraft,
  seedRoleDraft,
  replaceDraft,
  flushAutosave,
  skipDefaultSelectionReset,
  composeBubbles,
}: UseAiResultApplyOptions) {
  const [applying, setApplying] = useState(false);
  const applyingRef = useRef(false);
  const [undoSnapshot, setUndoSnapshot] = useState<AiApplySnapshot | null>(null);
  const undoSnapshotRef = useRef<AiApplySnapshot | null>(null);
  const [bubbleFallback, setBubbleFallback] = useState<BubbleComposeFallback | null>(null);
  const [lastSummary, setLastSummary] = useState<EngineApplySummary | null>(null);
  const retryContextRef = useRef<{ manifest: EngineResultManifest; files: ReadonlyMap<string, Blob>; roles?: CanonicalRole[] } | null>(null);

  const clearAiApplyState = useCallback(() => {
    undoSnapshotRef.current = null;
    setUndoSnapshot(null);
    retryContextRef.current = null;
    setBubbleFallback(null);
    setLastSummary(null);
  }, []);

  const scopeKey = `${platform}|${templateId}|${activeTemplateKey ?? ""}`;
  const prevScopeKeyRef = useRef(scopeKey);
  useEffect(() => {
    if (prevScopeKeyRef.current === scopeKey) return;
    prevScopeKeyRef.current = scopeKey;
    undoSnapshotRef.current = null;
    setUndoSnapshot(null);
    retryContextRef.current = null;
    setBubbleFallback(null);
  }, [scopeKey]);

  const applyEngineResult = useCallback(
    async (
      rawManifest: unknown,
      files: ReadonlyMap<string, Blob>,
      options?: { name?: string; prompt?: string; quality?: number },
    ): Promise<ApplyEngineResultOutcome> => {
      if (!roleDraftEnabled) return { ok: false, reason: "disabled" };
      if (isBusy() || applyingRef.current) return { ok: false, reason: "busy" };
      const prevRoleDraft = getRoleDraft();
      if (!prevRoleDraft) return { ok: false, reason: "disabled" };
      const prevView = getDraft();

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

        const snapshot: AiApplySnapshot = { roleDraft: prevRoleDraft, view: prevView, platform, aiProject };
        undoSnapshotRef.current = snapshot;
        setUndoSnapshot(snapshot);

        skipDefaultSelectionReset?.();
        seedRoleDraft(assembled.roleDraft);
        replaceDraft(assembled.platformView);
        onAiProjectChange?.({ schema: 1, prompt: options?.prompt, quality: options?.quality, jobId: assembled.manifest.jobId, appliedRevision: assembled.manifest.revision, baseline: captureBaseline(assembled.roleDraft), appliedAt: new Date().toISOString() });

        setBubbleFallback(assembled.summary.bubbleFallback);
        setLastSummary(assembled.summary);
        retryContextRef.current = assembled.summary.bubbleFallback
          ? { manifest: assembled.manifest, files }
          : null;

        await flushAutosave();
        return { ok: true, summary: assembled.summary };
      } finally {
        applyingRef.current = false;
        setApplying(false);
      }
    },
    [
      aiProject, onAiProjectChange,
      composeBubbles,
      flushAutosave,
      getDraft,
      getRoleDraft,
      isBusy,
      platform,
      replaceDraft,
      roleDraftEnabled,
      seedRoleDraft,
      skipDefaultSelectionReset,
      templateId,
    ],
  );

  const applyEngineRevision = useCallback(async (staged: AiRevisionStaged, { overwriteRoles }: { overwriteRoles: readonly CanonicalRole[] }): Promise<ApplyEngineResultOutcome> => {
    if (!roleDraftEnabled || !aiProject || staged.jobId !== aiProject.jobId) return { ok: false, reason: "disabled" };
    if (isBusy() || applyingRef.current) return { ok: false, reason: "busy" };
    applyingRef.current = true; setApplying(true);
    try {
      const initial = getRoleDraft();
      if (!initial) return { ok: false, reason: "disabled" };
      const options = { activePlatform: platform, templateId, composeBubbles, current: initial, ai: aiProject, changedSlotIds: staged.changedSlotIds, overwriteRoles };
      const assembled = await assembleEngineRevisionForEditor(staged.manifest, staged.files, options);
      if (!assembled.ok) return { ok: false, reason: assembled.stage, issues: assembled.issues };
      // 조립 중에도 편집을 허용하므로 적용 직전 정본으로 보호 판단을 다시 한다.
      const latest = getRoleDraft();
      if (latest && latest !== initial) {
        const modified = userModifiedRoles(latest, aiProject);
        assembled.keptUserRoles = assembled.changedRoles.filter(r => modified.includes(r) && !overwriteRoles.includes(r));
        assembled.appliedRoles = assembled.changedRoles.filter(r => !assembled.keptUserRoles.includes(r) && !(assembled.summary.bubbleFallback && isBubbleRole(r)));
        assembled.roleDraft = mergeRevisionIntoDraft(latest, assembled.incomingRoleDraft, assembled.appliedRoles);
        assembled.platformView = projectDraftToPlatform(assembled.roleDraft, platform).draft;
      }
      const snapshot = { roleDraft: latest ?? initial, view: getDraft(), platform, aiProject };
      undoSnapshotRef.current = snapshot; setUndoSnapshot(snapshot);
      skipDefaultSelectionReset?.(); seedRoleDraft(assembled.roleDraft); replaceDraft(assembled.platformView);
      const baseline = { ...aiProject.baseline };
      for (const role of assembled.appliedRoles) baseline[role] = roleFingerprint(assembled.roleDraft, role);
      onAiProjectChange?.({ ...aiProject, prompt: staged.revision.instruction ?? aiProject.prompt, schema: 1, jobId: aiProject.jobId, appliedRevision: assembled.manifest.revision, baseline, appliedAt: new Date().toISOString() });
      retryContextRef.current = assembled.summary.bubbleFallback ? { manifest: assembled.manifest, files: staged.files, roles: assembled.changedRoles.filter(r => isBubbleRole(r) && !assembled.keptUserRoles.includes(r)) } : null;
      setBubbleFallback(assembled.summary.bubbleFallback); setLastSummary(assembled.summary);
      await flushAutosave();
      return { ok: true, summary: assembled.summary };
    } finally { applyingRef.current = false; setApplying(false); }
  }, [aiProject, composeBubbles, flushAutosave, getDraft, getRoleDraft, isBusy, onAiProjectChange, platform, replaceDraft, roleDraftEnabled, seedRoleDraft, skipDefaultSelectionReset, templateId]);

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

      const modified = aiProject ? userModifiedRoles(currentRoleDraft, aiProject) : [];
      const roles = ctx.roles?.filter(r => !modified.includes(r));
      const next = roles ? mergeRevisionIntoDraft(currentRoleDraft, composed.draft, roles) : composed.draft;
      const projected = projectDraftToPlatform(next, platform);
      if (aiProject) {
        const baseline = { ...aiProject.baseline };
        for (const role of roles ?? (["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"] as const)) baseline[role] = roleFingerprint(next, role);
        onAiProjectChange?.({ ...aiProject, baseline });
      }
      skipDefaultSelectionReset?.();
      seedRoleDraft(next);
      replaceDraft(projected.draft);
      retryContextRef.current = null;
      setBubbleFallback(null);
      setLastSummary((prev) => (prev ? { ...prev, bubbleFallback: null } : prev));

      await flushAutosave();
      return { ok: true };
    } finally {
      applyingRef.current = false;
      setApplying(false);
    }
  }, [
    aiProject, onAiProjectChange,
    composeBubbles,
    flushAutosave,
    getRoleDraft,
    isBusy,
    platform,
    replaceDraft,
    roleDraftEnabled,
    seedRoleDraft,
    skipDefaultSelectionReset,
  ]);

  const undoAiApply = useCallback(async (): Promise<UndoAiApplyOutcome> => {
    if (!roleDraftEnabled) return { ok: false, reason: "disabled" };
    if (isBusy() || applyingRef.current) return { ok: false, reason: "busy" };
    const snapshot = undoSnapshotRef.current;
    if (!snapshot) return { ok: false, reason: "no-snapshot" };

    applyingRef.current = true;
    setApplying(true);
    try {
      undoSnapshotRef.current = null;
      setUndoSnapshot(null);
      retryContextRef.current = null;
      setBubbleFallback(null);
      setLastSummary(null);

      skipDefaultSelectionReset?.();
      seedRoleDraft(snapshot.roleDraft);
      replaceDraft(snapshot.view);
      onAiProjectChange?.(snapshot.aiProject);

      await flushAutosave();
      return { ok: true };
    } finally {
      applyingRef.current = false;
      setApplying(false);
    }
  }, [
    onAiProjectChange,
    flushAutosave,
    isBusy,
    replaceDraft,
    roleDraftEnabled,
    seedRoleDraft,
    skipDefaultSelectionReset,
  ]);

  return {
    applying,
    canUndoAiApply: undoSnapshot !== null,
    bubbleFallback,
    lastSummary,
    applyEngineResult,
    applyEngineRevision,
    retryBubbleCompose,
    undoAiApply,
    clearAiApplyState,
  };
}
