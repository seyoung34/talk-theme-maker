"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  assembleEngineResultForEditor,
  type BubbleComposeFallback,
  type ComposeRoleBubblesFn,
  type EngineApplySummary,
} from "@/lib/theme/engineResult/applyToEditor";
import { applyComposedBubblesToRoleDraft } from "@/lib/theme/engineResult/compose/applyComposedRoleBubbles";
import type { EngineResultManifest } from "@/lib/theme/engineResult/manifest";
import type { ThemeDraft } from "@/lib/theme/project/draft";
import { projectDraftToPlatform, type RoleDraft } from "@/lib/theme/role/projection";
import type { ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";

export type AiApplySnapshot = {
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
  const retryContextRef = useRef<{ manifest: EngineResultManifest; files: ReadonlyMap<string, Blob> } | null>(null);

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
      options?: { name?: string },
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

        const snapshot: AiApplySnapshot = { roleDraft: prevRoleDraft, view: prevView, platform };
        undoSnapshotRef.current = snapshot;
        setUndoSnapshot(snapshot);

        skipDefaultSelectionReset?.();
        seedRoleDraft(assembled.roleDraft);
        replaceDraft(assembled.platformView);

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

      const projected = projectDraftToPlatform(composed.draft, platform);
      skipDefaultSelectionReset?.();
      seedRoleDraft(composed.draft);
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

      await flushAutosave();
      return { ok: true };
    } finally {
      applyingRef.current = false;
      setApplying(false);
    }
  }, [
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
    retryBubbleCompose,
    undoAiApply,
    clearAiApplyState,
  };
}
