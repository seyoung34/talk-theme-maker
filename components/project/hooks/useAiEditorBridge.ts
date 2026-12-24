"use client";

import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { ProjectNotice } from "@/components/project/editorTypes";
import type { MobileSheetSnap } from "@/components/project/MobileEditSheet";
import { takeAiStartHandoff } from "@/components/project/aiStartHandoff";
import { useAiJob } from "@/components/project/hooks/useAiJob";
import type { ViewportMode } from "@/components/project/hooks/useViewportMode";
import { trackAiInteraction } from "@/lib/analytics/aiFunnel";
import { revisionSnapshot } from "@/lib/theme/engineResult/revisionSnapshot";
import type { AiProjectState } from "@/lib/theme/engineResult/aiProject";
import type { ThemeDraft } from "@/lib/theme/project/draft";
import type { ThemePlatform } from "@/lib/theme/types";

export type AiEditorBridgeOptions = {
  platform: ThemePlatform;
  /** 이 키가 바뀌면 다른 프로젝트다. AI 작업 연결(`aiProject`)을 비운다. 플랫폼은 넣지 않는다. */
  projectScope: string;
  loadReady: boolean;
  /** AI 기능을 쓸 수 있는가(설정 노출 + 정본 읽기 플래그). */
  enabled: boolean;
  showAiSettings: boolean;
  roleDraftEnabled: boolean;
  viewportMode: ViewportMode;
  sidePanelOpen: boolean;
  mobileSheetMode: "edit" | "ai";
  mobileSheetSnap: MobileSheetSnap;
  setMobileSheetMode: Dispatch<SetStateAction<"edit" | "ai">>;
  setMobileSheetSnap: Dispatch<SetStateAction<MobileSheetSnap>>;
  requestDrawerOpen: () => void;
  setNotice?: Dispatch<SetStateAction<ProjectNotice | null>>;
};

/**
 * 편집기와 AI 패널 사이의 연결 상태.
 *
 * `aiProject`(이 편집에 연결된 AI 작업), `aiPreview`(비교 프리뷰 초안), 스코프가 바뀔 때의 정리,
 * 리비전 404·진행 중 리비전 동기화, `/template`에서 넘어온 AI 시작(handoff)을 한곳에서 다룬다.
 * AI 결과를 초안에 적용하는 일은 `useAiResultApply`가 맡는다.
 */
export function useAiEditorBridge({
  platform, projectScope, loadReady, enabled, showAiSettings, roleDraftEnabled, viewportMode, sidePanelOpen,
  mobileSheetMode, mobileSheetSnap, setMobileSheetMode, setMobileSheetSnap, requestDrawerOpen, setNotice,
}: AiEditorBridgeOptions) {
  const [aiProject, setAiProject] = useState<AiProjectState>();
  const aiProjectRef = useRef(aiProject);
  const changeAiProject = useCallback((next: AiProjectState | undefined) => { aiProjectRef.current = next; setAiProject(next); }, []);
  const [aiPreview, setAiPreview] = useState<ThemeDraft | null>(null);
  const [initialAiQuality, setInitialAiQuality] = useState(2);

  const aiScope = `${platform}|${projectScope}`;
  const aiProjectScopeRef = useRef(projectScope);
  const aiScopeRef = useRef(aiScope);
  const aiReadyRef = useRef(false);
  useEffect(() => {
    if (aiScopeRef.current !== aiScope) { aiScopeRef.current = aiScope; setAiPreview(null); }
    if (aiProjectScopeRef.current !== projectScope) { aiProjectScopeRef.current = projectScope; if (aiReadyRef.current) changeAiProject(undefined); }
    aiReadyRef.current = loadReady;
  }, [aiScope, projectScope, loadReady, changeAiProject]);

  const mobileAiSheetOpen = viewportMode === "mobile" && mobileSheetMode === "ai" && mobileSheetSnap !== "collapsed";
  const panelOpen = viewportMode === "desktop" ? sidePanelOpen : mobileAiSheetOpen;
  const aiJob = useAiJob({ restoredProject: aiProject, enabled, panelOpen, platform });
  useEffect(() => {
    const current = aiProjectRef.current;
    if (current && current.jobId === aiJob.threadJobId && aiJob.thread.length && JSON.stringify(current.thread) !== JSON.stringify(aiJob.thread)) changeAiProject({ ...current, thread: aiJob.thread });
  }, [aiJob.thread, aiJob.threadJobId, aiProject?.jobId, changeAiProject]);
  const aiPanelVisible = showAiSettings && roleDraftEnabled && panelOpen;

  const panelWasOpen = useRef(false);
  const panelEntry = useRef<"auto" | "user">("user");
  useEffect(() => {
    if (aiPanelVisible && !panelWasOpen.current) { trackAiInteraction("ai_panel_opened", { entry: panelEntry.current, platform, has_ai_project: Boolean(aiProject) }); panelEntry.current = "user"; }
    panelWasOpen.current = aiPanelVisible;
  }, [aiPanelVisible, platform, aiProject]);

  const { revisionPhase, notice: aiNotice, setNotice: setAiNotice, clearRevision } = aiJob;
  // AI 안내는 편집기 토스트로 넘긴다. 직접 닫아야 하는 알림(저장 실패 등)은 덮어쓰지 않는다.
  useEffect(() => {
    if (!aiNotice || !setNotice) return;
    setNotice((current) => (current?.persistent ? current : { tone: "info", message: aiNotice }));
    setAiNotice(null);
  }, [aiNotice, setAiNotice, setNotice]);
  useEffect(() => { if (!aiProject) clearRevision(); }, [aiProject, clearRevision]);
  useEffect(() => {
    if (revisionPhase.phase === "failed" && revisionPhase.status === 404) {
      if (aiProjectRef.current) changeAiProject({ ...aiProjectRef.current, revisionDisabled: true }); setAiPreview(null);
      setAiNotice("이 AI 작업을 더 이상 찾을 수 없어요. 직접 편집은 그대로 할 수 있어요.");
      clearRevision();
    }
  }, [revisionPhase, setAiNotice, clearRevision, changeAiProject]);
  useEffect(() => {
    const phase = aiJob.revisionPhase;
    if (phase.phase === "failed" && phase.revision && aiProjectRef.current && !aiProjectRef.current.versions?.some(v => v.revisionId === phase.revision!.id)) {
      const revision = phase.revision;
      changeAiProject({ ...aiProjectRef.current, versions: [...(aiProjectRef.current.versions ?? []), { revisionId: revision.id, manifestRevision: revision.resultManifestRevision ?? revision.baseManifestRevision, baseManifestRevision: revision.baseManifestRevision, instruction: revision.instruction ?? "", targets: revision.targets, outcome: "failed" as const, chargedCredits: 0, isFree: (aiProjectRef.current.revisionCharges?.[revision.id] ?? 0) === 0, decision: "dismissed" as const, createdAt: revision.createdAt }].slice(-20) });
    }
    if (phase.phase === "staged" && aiProjectRef.current && aiProjectRef.current.stagedRevisionId !== phase.staged.revision.id) changeAiProject({ ...aiProjectRef.current,
      versions: [...(aiProjectRef.current.versions ?? []).filter(v => v.revisionId !== phase.staged.revision.id), { revisionId: phase.staged.revision.id, manifestRevision: phase.staged.manifest.revision, baseManifestRevision: phase.staged.revision.baseManifestRevision || phase.staged.since, instruction: phase.staged.revision.instruction ?? "", targets: phase.staged.revision.targets, outcome: phase.staged.revision.state === "partial" ? "partial" as const : "succeeded" as const, chargedCredits: phase.staged.revision.perTarget?.some(t => t.state === "failed" || t.state === "ignored") ? 0 : phase.staged.chargedCredits ?? aiProjectRef.current.revisionCharges?.[phase.staged.revision.id] ?? 0, isFree: (phase.staged.chargedCredits ?? aiProjectRef.current.revisionCharges?.[phase.staged.revision.id] ?? 0) === 0, decision: "pending" as const, createdAt: phase.staged.revision.createdAt }].slice(-20), pendingRevisionId: undefined, stagedRevisionId: phase.staged.revision.id, stagedSince: phase.staged.since, ...(phase.staged.chargedCredits != null ? { revisionCharges: { ...aiProjectRef.current.revisionCharges, [phase.staged.revision.id]: phase.staged.chargedCredits } } : {}) });
    if (aiProjectRef.current && (phase.phase === "running" || phase.phase === "downloading") && aiProjectRef.current.pendingRevisionId !== phase.revision.id) changeAiProject({ ...aiProjectRef.current, pendingRevisionId: phase.revision.id, ...(phase.chargedCredits != null ? { revisionCharges: { ...aiProjectRef.current.revisionCharges, [phase.revision.id]: phase.chargedCredits } } : {}) });
  }, [aiJob.revisionPhase, changeAiProject]);

  useEffect(() => {
    if (!loadReady || !showAiSettings || !roleDraftEnabled || viewportMode === "pending") {
      return;
    }
    const handoff = takeAiStartHandoff();
    if (!handoff) return;
    panelEntry.current = "auto";
    setInitialAiQuality(handoff.quality ?? 2);
    aiJob.resume({ jobId: handoff.jobId, concept: handoff.concept, quality: handoff.quality, startedAt: handoff.createdAt, entry: "template_prompt" });
    if (viewportMode === "mobile") { setMobileSheetMode("ai"); setMobileSheetSnap("half"); }
    else requestDrawerOpen();
  }, [aiJob, loadReady, roleDraftEnabled, showAiSettings, viewportMode, setMobileSheetMode, setMobileSheetSnap, requestDrawerOpen]);

  // 모바일에서 AI 시트가 닫히면 비교 프리뷰도 닫는다.
  useEffect(() => { if (viewportMode !== "mobile" || mobileSheetMode !== "ai" || mobileSheetSnap === "collapsed") setAiPreview(null); }, [viewportMode, mobileSheetMode, mobileSheetSnap]);

  const readyResultKey = aiJob.revisionPhase.phase === "staged"
    ? `${aiJob.revisionPhase.staged.jobId}:${aiJob.revisionPhase.staged.manifest.revision}`
    : aiJob.staged && aiJob.progress.hasUnreadReady ? `${aiJob.staged.jobId}:${aiJob.staged.manifest.revision}` : undefined;

  const dismissRevision = useCallback(async () => {
    if (revisionPhase.phase !== "staged" || !aiProjectRef.current) return;
    const s = revisionPhase.staged;
    const saved = await revisionSnapshot(s.jobId, s);
    if (!saved) setAiNotice("수정은 적용하지 않았어요. 이미지 보관이 어려워 다시 볼 때 서버에서 결과를 불러와요.");
    if (!aiProjectRef.current || aiProjectRef.current.jobId !== s.jobId) return;
    changeAiProject({ ...aiProjectRef.current, versions: aiProjectRef.current.versions?.map(v => v.revisionId === s.revision.id ? { ...v, decision: "dismissed" } : v), stagedRevisionId: undefined, pendingRevisionId: undefined, dismissedRevision: { id: s.revision.id, revision: s.manifest.revision, since: s.since, slotIds: s.changedSlotIds } });
    clearRevision();
  }, [revisionPhase, changeAiProject, clearRevision, setAiNotice]);
  return {
    aiProject,
    aiProjectRef,
    changeAiProject,
    aiPreview,
    setAiPreview,
    aiJob: { ...aiJob, dismissRevision },
    aiPanelVisible,
    initialAiQuality,
    lastAiJobId: aiJob.lastJobId,
    readyResultKey,
  };
}
