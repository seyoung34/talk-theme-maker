"use client";

import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { ProjectNotice } from "@/components/project/editorTypes";
import type { MobileSheetSnap } from "@/components/project/MobileEditSheet";
import { takeAiStartHandoff } from "@/components/project/aiStartHandoff";
import { useAiJob } from "@/components/project/hooks/useAiJob";
import type { ViewportMode } from "@/components/project/hooks/useViewportMode";
import { trackAiInteraction } from "@/lib/analytics/aiFunnel";
import { useLatestCallback } from "./useLatestCallback";
import { useAiRevisionHistory } from "./useAiRevisionHistory";
import type { AiProjectState } from "@/lib/theme/engineResult/aiProject";
import type { ThemeDraft } from "@/lib/theme/project/draft";
import type { ThemePlatform } from "@/lib/theme/types";

export type AiEditorBridgeOptions = {
  platform: ThemePlatform;
  /** 이 키가 바뀌면 다른 프로젝트다. AI 작업 연결(`aiProject`)을 비운다. 플랫폼은 넣지 않는다. */
  projectScope: string;
  activeUserTemplateId?: string;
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
export function useAiEditorBridge(options: AiEditorBridgeOptions) {
  const { platform, projectScope, loadReady, enabled, showAiSettings, roleDraftEnabled, viewportMode, sidePanelOpen,
    mobileSheetMode, mobileSheetSnap, setNotice } = options;
  const [aiProject, setAiProject] = useState<AiProjectState>();
  const aiProjectRef = useRef(aiProject);
  const changeAiProject = useCallback((next: AiProjectState | undefined) => { aiProjectRef.current = next; setAiProject(next); }, []);
  const [aiPreview, setAiPreview] = useState<ThemeDraft | null>(null);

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

  const { notice: aiNotice, setNotice: setAiNotice } = aiJob;
  // AI 안내는 편집기 토스트로 넘긴다. 직접 닫아야 하는 알림(저장 실패 등)은 덮어쓰지 않는다.
  useEffect(() => {
    if (!aiNotice || !setNotice) return;
    setNotice((current) => (current?.persistent ? current : { tone: "info", message: aiNotice }));
    setAiNotice(null);
  }, [aiNotice, setAiNotice, setNotice]);
  const dismissRevision = useAiRevisionHistory(aiJob, aiProject, aiProjectRef, changeAiProject, setAiPreview);
  const initialAiQuality = useAiPanelHandoff(options, aiJob, panelEntry, setAiPreview);

  // 부트스트랩이 다시 실행되지 않도록 명령의 참조는 유지하고 현재 템플릿만 복원한다.
  const onTemplateAiRestored = useLatestCallback((id: string, project: AiProjectState) => {
    if (options.activeUserTemplateId !== id || aiProjectRef.current) return false;
    changeAiProject(project);
    return true;
  });
  const beginAiRestore = useLatestCallback((jobId: string, retry: () => void) => aiJob.beginRestore(jobId, retry));

  const readyResultKey = aiJob.revisionPhase.phase === "staged"
    ? `${aiJob.revisionPhase.staged.jobId}:${aiJob.revisionPhase.staged.manifest.revision}`
    : aiJob.staged && aiJob.progress.hasUnreadReady ? `${aiJob.staged.jobId}:${aiJob.staged.manifest.revision}` : undefined;

  return {
    aiProject,
    aiProjectRef,
    onTemplateAiRestored,
    beginAiRestore,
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

function useAiPanelHandoff(
  { loadReady, showAiSettings, roleDraftEnabled, viewportMode, mobileSheetMode, mobileSheetSnap,
    setMobileSheetMode, setMobileSheetSnap, requestDrawerOpen }: AiEditorBridgeOptions,
  aiJob: ReturnType<typeof useAiJob>,
  panelEntry: React.RefObject<"auto" | "user">,
  setAiPreview: (preview: ThemeDraft | null) => void,
) {
  const [initialAiQuality, setInitialAiQuality] = useState(2);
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
  }, [aiJob, loadReady, roleDraftEnabled, showAiSettings, viewportMode, setMobileSheetMode, setMobileSheetSnap, requestDrawerOpen, panelEntry]);

  // 모바일에서 AI 시트가 닫히면 비교 프리뷰도 닫는다.
  useEffect(() => { if (viewportMode !== "mobile" || mobileSheetMode !== "ai" || mobileSheetSnap === "collapsed") setAiPreview(null); }, [viewportMode, mobileSheetMode, mobileSheetSnap, setAiPreview]);
  return initialAiQuality;
}
