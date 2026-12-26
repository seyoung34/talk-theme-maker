"use client";

import { useCallback, useEffect, type RefObject } from "react";
import type { UseAiJobReturn } from "./useAiJob";
import type { ThemeDraft } from "@/lib/theme/project/draft";
import { revisionSnapshot } from "@/lib/theme/engineResult/revisionSnapshot";
import type { AiProjectState } from "@/lib/theme/engineResult/aiProject";

export function useAiRevisionHistory(
  { revisionPhase, setNotice: setAiNotice, clearRevision }: UseAiJobReturn,
  aiProject: AiProjectState | undefined,
  aiProjectRef: RefObject<AiProjectState | undefined>,
  changeAiProject: (project: AiProjectState | undefined) => void,
  setAiPreview: (preview: ThemeDraft | null) => void,
) {
  useEffect(() => {
    if (!aiProject) clearRevision();
  }, [aiProject, clearRevision]);
  useEffect(() => {
    if (revisionPhase.phase === "failed" && revisionPhase.status === 404) {
      if (aiProjectRef.current) changeAiProject({ ...aiProjectRef.current, revisionDisabled: true });
      setAiPreview(null);
      setAiNotice("이 AI 작업을 더 이상 찾을 수 없어요. 직접 편집은 그대로 할 수 있어요.");
      clearRevision();
    }
  }, [revisionPhase, setAiNotice, clearRevision, changeAiProject, aiProjectRef, setAiPreview]);
  useEffect(() => {
    const phase = revisionPhase;
    if (
      phase.phase === "failed" &&
      phase.revision &&
      aiProjectRef.current &&
      !aiProjectRef.current.versions?.some((v) => v.revisionId === phase.revision!.id)
    ) {
      const revision = phase.revision;
      changeAiProject({
        ...aiProjectRef.current,
        versions: [
          ...(aiProjectRef.current.versions ?? []),
          {
            revisionId: revision.id,
            manifestRevision: revision.resultManifestRevision ?? revision.baseManifestRevision,
            baseManifestRevision: revision.baseManifestRevision,
            instruction: revision.instruction ?? "",
            targets: revision.targets,
            outcome: "failed" as const,
            chargedCredits: 0,
            isFree: (aiProjectRef.current.revisionCharges?.[revision.id] ?? 0) === 0,
            decision: "dismissed" as const,
            createdAt: revision.createdAt,
          },
        ].slice(-20),
      });
    }
    if (
      phase.phase === "staged" &&
      aiProjectRef.current &&
      aiProjectRef.current.stagedRevisionId !== phase.staged.revision.id
    )
      changeAiProject({
        ...aiProjectRef.current,
        versions: [
          ...(aiProjectRef.current.versions ?? []).filter((v) => v.revisionId !== phase.staged.revision.id),
          {
            revisionId: phase.staged.revision.id,
            manifestRevision: phase.staged.manifest.revision,
            baseManifestRevision: phase.staged.revision.baseManifestRevision || phase.staged.since,
            instruction: phase.staged.revision.instruction ?? "",
            targets: phase.staged.revision.targets,
            outcome:
              phase.staged.revision.state === "partial" ? ("partial" as const) : ("succeeded" as const),
            chargedCredits: phase.staged.revision.perTarget?.some(
              (t) => t.state === "failed" || t.state === "ignored",
            )
              ? 0
              : (phase.staged.chargedCredits ??
                aiProjectRef.current.revisionCharges?.[phase.staged.revision.id] ??
                0),
            isFree:
              (phase.staged.chargedCredits ??
                aiProjectRef.current.revisionCharges?.[phase.staged.revision.id] ??
                0) === 0,
            decision: "pending" as const,
            createdAt: phase.staged.revision.createdAt,
          },
        ].slice(-20),
        pendingRevisionId: undefined,
        stagedRevisionId: phase.staged.revision.id,
        stagedSince: phase.staged.since,
        ...(phase.staged.chargedCredits != null
          ? {
              revisionCharges: {
                ...aiProjectRef.current.revisionCharges,
                [phase.staged.revision.id]: phase.staged.chargedCredits,
              },
            }
          : {}),
      });
    if (
      aiProjectRef.current &&
      (phase.phase === "running" || phase.phase === "downloading") &&
      aiProjectRef.current.pendingRevisionId !== phase.revision.id
    )
      changeAiProject({
        ...aiProjectRef.current,
        pendingRevisionId: phase.revision.id,
        ...(phase.chargedCredits != null
          ? {
              revisionCharges: {
                ...aiProjectRef.current.revisionCharges,
                [phase.revision.id]: phase.chargedCredits,
              },
            }
          : {}),
      });
  }, [revisionPhase, changeAiProject, aiProjectRef]);

  return useCallback(async () => {
    if (revisionPhase.phase !== "staged" || !aiProjectRef.current) return;
    const s = revisionPhase.staged;
    const saved = await revisionSnapshot(s.jobId, s);
    if (!saved)
      setAiNotice("수정은 적용하지 않았어요. 이미지 보관이 어려워 다시 볼 때 서버에서 결과를 불러와요.");
    if (!aiProjectRef.current || aiProjectRef.current.jobId !== s.jobId) return;
    changeAiProject({
      ...aiProjectRef.current,
      versions: aiProjectRef.current.versions?.map((v) =>
        v.revisionId === s.revision.id ? { ...v, decision: "dismissed" } : v,
      ),
      stagedRevisionId: undefined,
      pendingRevisionId: undefined,
      dismissedRevision: {
        id: s.revision.id,
        revision: s.manifest.revision,
        since: s.since,
        slotIds: s.changedSlotIds,
      },
    });
    clearRevision();
  }, [revisionPhase, changeAiProject, clearRevision, setAiNotice, aiProjectRef]);
}
