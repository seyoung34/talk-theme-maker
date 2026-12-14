"use client";
import type { AiProjectState } from "@/lib/theme/engineResult/aiProject";

import { saveLastPlatform } from "@/components/project/lastPlatform";

import { isOwnCandidate, ownedId } from "@/lib/theme/role/ownedId";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { Download, LoaderCircle, Save, X } from "lucide-react";
import * as Tooltip from "@radix-ui/react-tooltip";
import InAppBrowserNotice from "@/components/common/InAppBrowserNotice";
import { detectInAppBrowser, type InAppBrowser } from "@/lib/browser/inAppBrowser";
import { BubbleBuilderDialog } from "@/components/editor/BubbleBuilderDialog";
import { AutosaveResumeDialog } from "@/components/project/dialogs/AutosaveResumeDialog";
import { AutosaveStatusBadge } from "@/components/project/AutosaveStatusBadge";
import { createEditorSignature, createRoleEditorSignature } from "@/components/project/draftSignature";
import { persistEditorSession } from "@/components/project/editorSession";
import type { ActiveSystemTemplate, ActiveUserTemplate, InitialLoadState, ProjectNotice as Notice } from "@/components/project/editorTypes";
import { ExitConfirmDialog } from "@/components/project/dialogs/ExitConfirmDialog";
import { ExportDialog } from "@/components/project/dialogs/ExportDialog";
import { InAppBrowserExportGate } from "@/components/project/dialogs/InAppBrowserExportGate";
import { InitialTemplateErrorPanel, InitialTemplateLoadingPanel } from "@/components/project/dialogs/InitialTemplatePanels";
import { SaveTemplateDialog } from "@/components/project/dialogs/SaveTemplateDialog";
import { SystemTemplateSaveDialog } from "@/components/project/dialogs/SystemTemplateSaveDialog";
import { HeaderNotice } from "@/components/project/HeaderNotice";
import { AnimatePresence } from "motion/react";
import { getDesktopBackgroundSourcePair, getBackgroundSourcePair, getDefaultSlotCandidateId, getSlotPaletteError } from "@/components/project/projectImporterHelpers";
import { ProjectGroupRail } from "@/components/project/ProjectGroupRail";
import { MobileAiSheetContent } from "@/components/project/MobileAiSheetContent";
import { MobileEditActionBar } from "@/components/project/MobileEditActionBar";
import { MobileEditActionRail } from "@/components/project/MobileEditActionRail";
import { ProjectPreviewPanel } from "@/components/project/ProjectPreviewPanel";
import { ProjectQuickEditPanel } from "@/components/project/ProjectQuickEditPanel";
import { ProjectSectionRail } from "@/components/project/ProjectSectionRail";
import { MobileEditSheet, mobileSheetHeight, type MobileSheetSnap } from "@/components/project/MobileEditSheet";
import { MobileQuickEditPanel } from "@/components/project/MobileQuickEditPanel";
import { MobileSectionNav } from "@/components/project/MobileSectionNav";
import { MobileGroupSlotList } from "@/components/project/MobileGroupSlotList";
import { MobileScaledPreview } from "@/components/project/MobileScaledPreview";
import {
  createDefaultSystemTemplateMetadata,
  getSystemTemplateDialogInitialization,
} from "@/components/project/systemTemplateMetadata";
import { useViewportMode } from "@/components/project/hooks/useViewportMode";
import { useProjectAutoColors } from "@/components/project/hooks/useProjectAutoColors";
import { useProjectAssetUploads } from "@/components/project/hooks/useProjectAssetUploads";
import { useProjectExport } from "@/components/project/hooks/useProjectExport";
import { buildCandidateSelectedParams } from "@/lib/analytics/assetKey";
import { trackAnalyticsEvent } from "@/lib/analytics/ga4";
import { trackAiInteraction } from "@/lib/analytics/aiFunnel";
import { getSystemVariantIdForPlatform } from "@/lib/theme/project/draft";
import { InlineProjectName } from "./InlineProjectName";
import { useEditorBootstrap } from "@/components/project/hooks/useEditorBootstrap";
import { useTemplatePersistence } from "@/components/project/hooks/useTemplatePersistence";
import { useThemeDraft } from "@/components/project/hooks/useThemeDraft";
import { useRoleEditorState } from "@/components/project/hooks/useRoleEditorState";
import { useEditorDebugHandle } from "@/components/project/hooks/useEditorDebugHandle";
import { useAdminSession } from "@/components/project/hooks/useAdminSession";
import { useSignedInSession } from "@/components/project/hooks/useSignedInSession";
import { useAiJob } from "@/components/project/hooks/useAiJob";
import { useAiResultApply } from "@/components/project/hooks/useAiResultApply";
import { PlatformToggle } from "@/components/project/PlatformToggle";
import { PasscodeModeControls } from "@/components/project/PasscodeModeControls";
import { isPlatformToggleFlagEnabled, shouldShowPlatformToggle } from "@/components/project/platformToggleGate";
import { AiSettingsModal } from "@/components/project/AiSettingsModal";
import { AiSidePanel } from "@/components/project/AiSidePanel";
import { isAiSettingsFlagEnabled, shouldShowAiSettings } from "@/components/project/aiSettingsGate";
import { takeAiStartHandoff } from "@/components/project/aiStartHandoff";
import { buildLocalReviewReport, isLocalReviewEnabled, shouldShowLocalReview } from "@/components/project/localReview";
import { LocalReviewPanel } from "@/components/project/LocalReviewPanel";
import { createRoleDraftFromView } from "@/lib/theme/role/editorState";
import { isAdminRoleAuthorityEnabled, isRoleDraftReadEnabled, isSystemTemplateSwitchEnabled } from "@/lib/theme/role/persistence";
import { useEditorAutosave, type AutosaveArm } from "@/components/project/hooks/useEditorAutosave";
import { useSingleEditorTab } from "@/components/project/hooks/useSingleEditorTab";
import { useUnsavedChangesWarning } from "@/components/project/hooks/useUnsavedChangesWarning";
import {
  bubbleSlotFromRole,
  getCompletion,
  getInitialSlotCandidateSelections,
  isSlotColorLinked,
  getDerivedColorLink,
  getSectionGroups,
  getSelectedCandidate,
  getSharedUploadPeers,
  getSharedSlotUploadEntries,
  planSharedUploadCopy,
  planUploadRemoval,
  getSlotFile,
  groupLabels,
  isSlotVisibleInGroup,
  isSlotVisibleInSection,
  sectionLabels,
  type AutoColorLinkSummary,
  type BubbleEditState,
} from "@/components/project/projectModel";
import { adminAssetToFile, type AdminAssetCandidate } from "@/lib/theme/adminAssets";
import { getAdminCatalogUploadRef } from "@/lib/theme/assetCatalog/clientRef";
import { createThemeProjectAnalysis } from "@/lib/theme/project/diagnostics";
import { getBubblePairRole, getSlotCandidates } from "@/lib/theme/project/state";
import { getAdminCompatibilitySlots, getAuthoringSlots } from "@/lib/theme/project/authoringPolicy";
import { autoMainPaletteCandidateId } from "@/lib/theme/autoColor";
import { captureAutoColorSnapshot, restoreAutoColorSnapshot, type AutoColorSnapshot } from "@/lib/theme/project/autoColorUndo";
import { clearRecoveryDraft, saveRecoveryDraft, type RecoveryExportOptions } from "@/lib/theme/project/recoveryDraft";
import type { EditorAutosaveDraft } from "@/lib/theme/project/autosaveDraft";
import { applyBubbleDesignToDraft } from "@/lib/theme/project/applyBubbleDesign";
import { createLatestRequestTracker, materializeFile } from "@/lib/theme/project/materializeFile";
import type { BubbleBuilderSide, BubbleBuilderVariant, BubbleDesigns, BubbleFamilyDesignSpec, GeneratedBubbleDesign } from "@/lib/theme/bubbleBuilder";
import type { ImageEditState, ImageEditTarget } from "@/lib/theme/imageEdit";
import { type SystemTemplatePricingType, type SystemTemplateStatus, type SystemTemplateVisibility } from "@/lib/theme/systemTemplates";
import {
  getThemeSlots,
  getThemeTemplate,
  type ThemeAssetSlot,
  type ThemeTemplateId,
} from "@/lib/theme/templates";
import type { BubbleGeometry, Insets, Markers, StretchPoint, ThemePlatform, ThemeResourceRole, ThemeSection, ThemeSlotGroup } from "@/lib/theme/types";

type ProjectImporterClientProps = {
  mode?: "user" | "admin";
  drawerContent?: ReactNode;
};

type PendingBubbleCopy = {
  sourceSlot: ThemeAssetSlot;
  targetSlot: ThemeAssetSlot;
};

const shownAutoColorNotices = new Set<string>();
function markAutoColorNoticeSeen(kind: "background" | "manual") {
  const key = `talktheme:auto-color-notice:${kind}`;
  if (shownAutoColorNotices.has(key)) return false;
  try {
    if (window.localStorage.getItem(key)) return false;
    window.localStorage.setItem(key, "1");
  } catch { /* 저장이 불가능한 브라우저에서는 현재 탭에서만 중복을 막는다. */ }
  shownAutoColorNotices.add(key);
  return true;
}

export default function ProjectImporterClient({ mode = "user", drawerContent }: ProjectImporterClientProps) {
  const isAdminMode = mode === "admin";
  const exitDestination = isAdminMode ? "/admin/templates" : "/template";
  const router = useRouter();
  const searchParams = useSearchParams();
  const resumeToken = searchParams.get("resume");
  const editorTabLockStatus = useSingleEditorTab(mode);
  const [templateId, setTemplateId] = useState<ThemeTemplateId>("basic");
  const [initialLoadState, setInitialLoadState] = useState<InitialLoadState>({ status: "idle" });
  const [platform, setPlatform] = useState<ThemePlatform>("android");
  const [passcodeMode, setPasscodeMode] = useState<"number" | "pattern">("number");
  const [activeSection, setActiveSection] = useState<ThemeSection>("main");
  const [previewSection, setPreviewSection] = useState<ThemeSection>("main");
  useEffect(() => setPreviewSection(activeSection), [activeSection]);
  const [localReviewOpen, setLocalReviewOpen] = useState(false);
  const [sidePanelOpen, setSidePanelOpen] = useState(false);
  const [drawerOpenRequest, setDrawerOpenRequest] = useState(0);
  const [activeGroup, setActiveGroup] = useState<ThemeSlotGroup>("background");
  const [selectedSlotId, setSelectedSlotId] = useState<string | undefined>();
  const [selectionPulseKey, setSelectionPulseKey] = useState(0);
  const {
    clearBubbleEdits,
    selectBubbleCandidate,
    draft,
    ensureSystemTemplateUploadsHydrated,
    getDraft,
    hydratePreviewUploads,
    hydrateSystemTemplateUploads,
    removeUploadCandidate,
    replaceDraft,
    setBubbleGeometry,
    setBubbleFlipX,
    setBubbleInsets,
    setBubbleMarkers,
    setBubbleStretch,
    setCandidateSelections,
    setColors,
    setRemoteUploadRefs,
    setUploads,
    markUserRole,
  } = useThemeDraft();
  const { uploads, remoteUploadRefs, colors, candidateSelections, bubbleGeometry, bubbleMarkers, bubbleInsets, bubbleStretch, bubbleFlipX, bubbleDesigns, bubbleDecorationSources } = draft;
  useEffect(() => {
    if (isAdminMode) return;
    const items = Object.entries(uploads).flatMap(([slotId, entries]) => (entries ?? []).flatMap((entry) => entry.catalog ? [{ slotId, assetId: entry.catalog.selection.assetId }] : []));
    if (!items.length) return;
    let cancelled = false;
    void fetch("/api/theme-assets/validate-selections", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ platform, items }) }).then(async (response) => {
      if (!response.ok) return;
      const { denied } = await response.json() as { denied: { slotId: string; assetId: string }[] };
      if (cancelled || !denied.length) return;
      setRemoteUploadRefs((current) => Object.fromEntries(Object.entries(current).map(([slotId, entries]) => [slotId, entries?.filter((entry) => !denied.some((item) => item.slotId === slotId && item.assetId === entry.catalog?.assetId))])));
      setUploads((current) => Object.fromEntries(Object.entries(current).map(([slotId, entries]) => [slotId, entries?.filter((entry) => !denied.some((item) => item.slotId === slotId && item.assetId === entry.catalog?.selection.assetId))])));
      setCandidateSelections((current) => Object.fromEntries(Object.entries(current).filter(([slotId, id]) => !denied.some((item) => item.slotId === slotId && uploads[slotId]?.some((entry) => entry.id === id && entry.catalog?.selection.assetId === item.assetId)))));
      setNotice({ tone: "info", message: "현재 대상에 사용할 수 없는 추천 에셋을 해제했어요." });
    }).catch(() => { /* 일시적 통신 실패는 저장된 선택을 지우지 않는다. */ });
    return () => { cancelled = true; };
  }, [isAdminMode, platform, uploads, setUploads, setCandidateSelections, setRemoteUploadRefs]);
  const [candidateOpen, setCandidateOpen] = useState(false);
  const sectionMemory = useRef<Partial<Record<ThemeSection, ThemeSlotGroup>>>({});
  const slotMemory = useRef<Record<string, string | undefined>>({});
  const resetSelectionMemory = useCallback(() => {
    sectionMemory.current = {};
    slotMemory.current = {};
  }, []);
  const projectLocationKey = searchParams.toString();
  // 인앱 브라우저에서 다운로드를 누르면 빌드 전에 한 번 안내한다. 계속을 고르면 이 세션에서는 다시 묻지 않는다.
  const [inAppBrowser, setInAppBrowser] = useState<InAppBrowser | null>(null);
  const [inAppExportGateOpen, setInAppExportGateOpen] = useState(false);
  const inAppExportAcknowledgedRef = useRef(false);
  const [mobileEditSheetOpen, setMobileEditSheetOpen] = useState(false);
  const [mobileSheetMode, setMobileSheetMode] = useState<"edit" | "ai">("edit");
  const [mobileSheetSnap, setMobileSheetSnap] = useState<MobileSheetSnap>("collapsed");
  const [mobileCandidateGridExpanded, setMobileCandidateGridExpanded] = useState(false);
  const [mobileSheetLiveHeight, setMobileSheetLiveHeight] = useState<number | null>(null);
  const [liveBubblePreview, setLiveBubblePreview] = useState<{ role: ThemeResourceRole; edit: BubbleEditState } | null>(null);
  const [pendingBubbleCopy, setPendingBubbleCopy] = useState<PendingBubbleCopy | null>(null);
  const [activeUserTemplate, setActiveUserTemplate] = useState<ActiveUserTemplate | null>(null);
  const [activeSystemTemplate, setActiveSystemTemplate] = useState<ActiveSystemTemplate | null>(null);
  useEffect(() => {
    resetSelectionMemory();
  }, [projectLocationKey, templateId, mode, initialLoadState.status, activeUserTemplate?.id, activeSystemTemplate?.id, resetSelectionMemory]);
  const [systemTemplateBundleId, setSystemTemplateBundleId] = useState<string | null>(null);
  // 내 템플릿 작업이 시작된 시스템 템플릿(집계용 출처). systemTemplateBundleId와 섞지 않는다 — 그쪽은
  // 편집 중인 시스템 템플릿의 저장·직접 사용 export가 읽는다.
  const [sourceSystemTemplateBundleId, setSourceSystemTemplateBundleId] = useState<string | null>(null);
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [saveMode, setSaveMode] = useState<"overwrite" | "saveAs">("saveAs");
  const [saveName, setSaveName] = useState("");
  const [systemSaveDialogOpen, setSystemSaveDialogOpen] = useState(false);
  const [systemTitle, setSystemTitle] = useState("");
  const [systemDescription, setSystemDescription] = useState("");
  const [systemTags, setSystemTags] = useState("");
  const [systemStatus, setSystemStatus] = useState<SystemTemplateStatus>("draft");
  const [systemVisibility, setSystemVisibility] = useState<SystemTemplateVisibility>("private");
  const [systemPricingType, setSystemPricingType] = useState<SystemTemplatePricingType>("free");
  const [systemPriceAmount, setSystemPriceAmount] = useState("");
  const [systemCreditCost, setSystemCreditCost] = useState("");
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const [exitSaveState, setExitSaveState] = useState<"idle" | "saving" | "error">("idle");
  const [bubbleBuilderOpen, setBubbleBuilderOpen] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [backgroundNoticePending, setBackgroundNoticePending] = useState(false);
  const backgroundNoticeRef = useRef<() => void>(() => {});
  const applyAutoColorRef = useRef<(slot: ThemeAssetSlot) => void>(() => {});
  const applyAutoColorToAllRef = useRef<() => void>(() => {});
  const undoRef = useRef<{ snapshot: AutoColorSnapshot; notice: Notice } | null>(null);
  const clearAutoColorUndo = useCallback((slotId?: string) => {
    const undo = undoRef.current;
    if (!undo || (slotId && !(slotId in undo.snapshot))) return;
    undoRef.current = null;
    setNotice((current) => current === undo.notice ? null : current);
  }, []);
  const dismissNotice = useCallback(() => {
    if (undoRef.current?.notice === notice) undoRef.current = null;
    setNotice((current) => current === notice ? null : current);
  }, [notice]);
  useEffect(() => { clearAutoColorUndo(); }, [platform, templateId, activeSystemTemplate?.id, activeUserTemplate?.id, clearAutoColorUndo]);
  useEffect(() => { if (undoRef.current && notice !== undoRef.current.notice) undoRef.current = null; }, [notice]);
  const autosaveNoticeRef = useRef<Notice | null>(null);
  const shouldConfirmExitRef = useRef(false);
  // leaveEditor()가 history.back()으로 유발한 popstate인지, 사용자가 실제로 누른 뒤로가기인지 구분한다.
  const programmaticExitRef = useRef(false);
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const skipDefaultSelectionResetRef = useRef(false);
  const uploadRequestTrackerRef = useRef(createLatestRequestTracker());
  // 파일 선택 직후에는 아직 초안에 File이 없으므로, 저장·내보내기·이탈이 그 빈 초안을 소비하지
  // 않도록 실제 materialize 작업을 별도로 추적한다.
  const pendingSlotReadTasksRef = useRef(new Map<string, Set<Promise<void>>>());
  const pendingSlotReadCountRef = useRef(0);
  const [pendingSlotReadCount, setPendingSlotReadCount] = useState(0);
  const updatePendingSlotReadCount = useCallback(() => {
    const count = [...pendingSlotReadTasksRef.current.values()].reduce((total, tasks) => total + tasks.size, 0);
    pendingSlotReadCountRef.current = count;
    setPendingSlotReadCount(count);
  }, []);
  const invalidatePendingSlotUpload = useCallback((slotId: string) => {
    uploadRequestTrackerRef.current.invalidate(slotId);
    pendingSlotReadTasksRef.current.delete(slotId);
    updatePendingSlotReadCount();
  }, [updatePendingSlotReadCount]);
  const pendingBubbleDecorationReadsRef = useRef(false);
  const [pendingBubbleDecorationReads, setPendingBubbleDecorationReads] = useState(false);
  const handleBubbleDecorationReadPendingChange = useCallback((pending: boolean) => {
    pendingBubbleDecorationReadsRef.current = pending;
    setPendingBubbleDecorationReads(pending);
  }, []);
  const trackPendingSlotRead = useCallback((slotId: string, task: Promise<void>) => {
    const tasks = pendingSlotReadTasksRef.current.get(slotId) ?? new Set<Promise<void>>();
    tasks.add(task);
    pendingSlotReadTasksRef.current.set(slotId, tasks);
    updatePendingSlotReadCount();
    const settle = () => {
      const currentTasks = pendingSlotReadTasksRef.current.get(slotId);
      if (currentTasks) {
        currentTasks.delete(task);
        if (currentTasks.size === 0) pendingSlotReadTasksRef.current.delete(slotId);
        updatePendingSlotReadCount();
      }
    };
    void task.then(settle, settle);
  }, [updatePendingSlotReadCount]);
  const blockWhileMaterializationPending = useCallback(() => {
    if (pendingSlotReadCountRef.current === 0 && !pendingBubbleDecorationReadsRef.current) return false;
    setNotice({ tone: "warning", message: "선택한 이미지를 준비 중입니다. 완료된 뒤 다시 시도해 주세요." });
    return true;
  }, []);
  const skipDefaultSelectionReset = useCallback(() => {
    skipDefaultSelectionResetRef.current = true;
  }, []);

  // 편집기 상태의 정본(RoleDraft)과 플랫폼 전환. 일반 사용자는 읽기 플래그를 따르고,
  // 관리자(`/admin/edit`)는 role 통합 편집이 기본 활성화된다(kill-switch=0일 때만 비활성).
  // 저장·내보내기 훅은 이 아래에 선언되어(서로 순환 의존) 진행 여부를 ref로 넘긴다.
  const adminRoleAuthorityEnabled = isAdminMode && isAdminRoleAuthorityEnabled();
  const roleDraftEnabled = isRoleDraftReadEnabled() || adminRoleAuthorityEnabled;
  const platformSwitchBusyRef = useRef(false);
  const isPlatformSwitchBusy = useCallback(() => platformSwitchBusyRef.current, []);
  // 슬롯 키로 결과를 쓰는데 await가 끼는 작업(말풍선 짝 복사의 fetch, 추천 에셋 파일 변환). 끝나기 전에 플랫폼이 바뀌면 이전 플랫폼의
  // 슬롯 키가 새 뷰에 써진다. 저장·내보내기 차단(`blockWhileMaterializationPending`)과는 따로 세어, 그쪽 동작은 바꾸지 않고 전환만 막는다.
  const platformBoundInflightRef = useRef(0);
  const runPlatformBound = useCallback(async <T,>(task: () => Promise<T>): Promise<T> => {
    platformBoundInflightRef.current += 1;
    try {
      return await task();
    } finally {
      platformBoundInflightRef.current -= 1;
    }
  }, []);
  const isMaterializationPending = useCallback(
    () => pendingSlotReadCountRef.current > 0 || pendingBubbleDecorationReadsRef.current || platformBoundInflightRef.current > 0,
    [],
  );
  const handlePlatformSwitchBlocked = useCallback((reason: string) => {
    if (reason === "materialization-pending") blockWhileMaterializationPending();
  }, [blockWhileMaterializationPending]);
  const systemAuthorityReady = (adminRoleAuthorityEnabled || (process.env.NEXT_PUBLIC_SYSTEM_ROLE_AUTHORITY_WRITE_ENABLED?.trim() === "1" && isSystemTemplateSwitchEnabled())) && Boolean(activeSystemTemplate?.roleMerge?.editorBaseline && activeSystemTemplate.bundleId && activeSystemTemplate.roleMerge.variantIds.android && activeSystemTemplate.roleMerge.variantIds.ios);
  const platformToggleFlags = (isPlatformToggleFlagEnabled() && roleDraftEnabled && (!isAdminMode || systemAuthorityReady)) || (adminRoleAuthorityEnabled && systemAuthorityReady);
  const aiSettingsFlags = isAiSettingsFlagEnabled() && !isAdminMode;
  const isAdminSession = useAdminSession(platformToggleFlags || aiSettingsFlags || isLocalReviewEnabled());
  const showLocalReview = shouldShowLocalReview(isAdminSession);
  const isSignedIn = useSignedInSession(aiSettingsFlags);
  const showPlatformToggle = (adminRoleAuthorityEnabled && systemAuthorityReady) || shouldShowPlatformToggle({ toggleFlag: isPlatformToggleFlagEnabled(), roleDraftRead: roleDraftEnabled, isAdminSession, isAdminMode, systemAuthorityReady });
  const showAiEntry = isAiSettingsFlagEnabled() && roleDraftEnabled && !isAdminMode;
  const showAiSettings = shouldShowAiSettings({ flagEnabled: isAiSettingsFlagEnabled(), isSignedIn, isAdminMode, devPreview: process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_DEV_ADMIN_PREVIEW === "1" });
  const [aiProject, setAiProject] = useState<AiProjectState>();
  const aiProjectRef = useRef(aiProject);
  const changeAiProject = useCallback((next: AiProjectState | undefined) => { aiProjectRef.current = next; setAiProject(next); }, []);
  const [aiPreview, setAiPreview] = useState<ReturnType<typeof getDraft> | null>(null);
  const aiProjectScope = `${templateId}|${activeUserTemplate?.id ?? ""}|${activeSystemTemplate?.id ?? ""}`;
  const aiScope = `${platform}|${aiProjectScope}`;
  const aiProjectScopeRef = useRef(aiProjectScope);
  const aiScopeRef = useRef(aiScope);
  const aiReadyRef = useRef(false);
  useEffect(() => {
    if (aiScopeRef.current !== aiScope) { aiScopeRef.current = aiScope; setAiPreview(null); }
    if (aiProjectScopeRef.current !== aiProjectScope) { aiProjectScopeRef.current = aiProjectScope; if (aiReadyRef.current) changeAiProject(undefined); }
    aiReadyRef.current = initialLoadState.status === "ready";
  }, [aiScope, aiProjectScope, initialLoadState.status, changeAiProject]);
  const viewportMode = useViewportMode();
  const aiJob = useAiJob({ restoredProject: aiProject, enabled: showAiSettings && roleDraftEnabled, panelOpen: viewportMode === "desktop" ? sidePanelOpen : viewportMode === "mobile" && mobileSheetMode === "ai" && mobileSheetSnap !== "collapsed", platform });
  const panelWasOpen = useRef(false);
  const panelEntry = useRef<"auto" | "user">("user");
  const aiPanelVisible = showAiSettings && roleDraftEnabled && (viewportMode === "desktop" ? sidePanelOpen : viewportMode === "mobile" && mobileSheetMode === "ai" && mobileSheetSnap !== "collapsed");
  useEffect(() => {
    if (aiPanelVisible && !panelWasOpen.current) { trackAiInteraction("ai_panel_opened", { entry: panelEntry.current, platform, has_ai_project: Boolean(aiProject) }); panelEntry.current = "user"; }
    panelWasOpen.current = aiPanelVisible;
  }, [aiPanelVisible, platform, aiProject]);
  const { revisionPhase, setNotice: setAiNotice, clearRevision } = aiJob;
  useEffect(() => { if (!aiProject) clearRevision(); }, [aiProject, clearRevision]);
  useEffect(() => {
    if (revisionPhase.phase === "failed" && revisionPhase.status === 404) {
      changeAiProject(undefined); setAiPreview(null);
      setAiNotice("이 AI 작업을 더 이상 찾을 수 없어요. 직접 편집은 그대로 할 수 있어요.");
      clearRevision();
    }
  }, [revisionPhase, setAiNotice, clearRevision, changeAiProject]);
  useEffect(() => {
    const phase = aiJob.revisionPhase;
    if (phase.phase === "staged" && aiProjectRef.current?.pendingRevisionId) { const { pendingRevisionId: _pending, ...rest } = aiProjectRef.current; void _pending; changeAiProject(rest); }
    if (aiProjectRef.current && (phase.phase === "running" || phase.phase === "downloading") && aiProjectRef.current.pendingRevisionId !== phase.revision.id) changeAiProject({ ...aiProjectRef.current, pendingRevisionId: phase.revision.id });
  }, [aiJob.revisionPhase, changeAiProject]);
  const lastAiJobId = aiJob.lastJobId;
  const readyResultKey = aiJob.revisionPhase.phase === "staged"
    ? `${aiJob.revisionPhase.staged.jobId}:${aiJob.revisionPhase.staged.manifest.revision}`
    : aiJob.staged && aiJob.progress.hasUnreadReady ? `${aiJob.staged.jobId}:${aiJob.staged.manifest.revision}` : undefined;
  const [initialAiQuality, setInitialAiQuality] = useState(2);
  const [aiSettingsOpen, setAiSettingsOpen] = useState(false);
  const handlePlatformSwitched = useCallback((next: ThemePlatform) => {
    if (showPlatformToggle) saveLastPlatform(next);
    // 슬롯 ID·그룹이 플랫폼마다 다르므로 이전 플랫폼 기준 화면 상태를 정리한다.
    setSelectedSlotId(undefined);
    setLiveBubblePreview(null);
    setPendingBubbleCopy(null);
    setBubbleBuilderOpen(false);
    setMobileEditSheetOpen(false);
    setCandidateOpen(false);
  }, [showPlatformToggle]);
  const { roleDraft, seedRoleDraft, getRoleDraft, getSwitchBlock, switchPlatform } = useRoleEditorState({
    enabled: roleDraftEnabled,
    platform,
    setPlatform,
    draft,
    getDraft,
    replaceDraft,
    guard: { ready: initialLoadState.status === "ready", activeSystemTemplate: Boolean(activeSystemTemplate), activeUserTemplate: Boolean(activeUserTemplate), roleMerged: (adminRoleAuthorityEnabled || isSystemTemplateSwitchEnabled()) && Boolean(activeSystemTemplate?.roleMerge) },
    isBusy: isPlatformSwitchBusy,
    isMaterializationPending,
    onSwitchBlocked: handlePlatformSwitchBlocked,
    onPlatformSwitched: handlePlatformSwitched,
    skipDefaultSelectionReset,
  });
  useEditorDebugHandle({ platform, roleDraft, getRoleDraft, getSwitchBlock, switchPlatform, setColors });
  // 플랫폼 토글·기기 프레임은 기능 플래그 + 읽기 플래그 + 관리자 세션 + 일반 사용자 편집기에서만 보인다(`platformToggleGate.ts`). 아니면 기존 화면 그대로다.

  const mobileEditSheetRef = useRef<HTMLDivElement | null>(null);
  const mobileEditTriggerButtonRef = useRef<HTMLButtonElement | null>(null);
  const mobileEditCloseButtonRef = useRef<HTMLButtonElement | null>(null);
  const analyticsEditorReadyRef = useRef<string | null>(null);
  const analyticsInteractionTimerRef = useRef<number | null>(null);
  const firstValueReachedRef = useRef(false);
  // 자동 저장에서 복원한 폼과 한 번이라도 열었던 폼은 저장된 메타데이터로 다시 초기화하지 않는다.
  const systemTemplateMetadataInitializedRef = useRef(false);

  // 관리자 메타데이터는 초안 바깥의 폼 상태지만 저장 전까지 메모리에만 있으므로 함께 추적한다.
  const systemTemplateMetadata = useMemo(
    () =>
      isAdminMode
        ? {
            title: systemTitle,
            description: systemDescription,
            tags: systemTags,
            status: systemStatus,
            visibility: systemVisibility,
            pricingType: systemPricingType,
            priceAmount: systemPriceAmount,
            creditCost: systemCreditCost,
          }
        : null,
    [isAdminMode, systemCreditCost, systemDescription, systemPriceAmount, systemPricingType, systemStatus, systemTags, systemTitle, systemVisibility],
  );

  // 저장하지 않은 변경 추적. 부트스트랩이 끝난 시점을 기준선으로 잡고, 이후 내용이 달라지면
  // 이탈 경고를 켠다. 내 템플릿으로 저장하면 그 시점을 새 기준선으로 삼는다.
  // 정본이 있으면(읽기 플래그 켬) role 키로 계산해 플랫폼을 바꿔도 서명이 바뀌지 않는다. 없으면 지금과 같은 슬롯 키 서명이다.
  const draftSignature = useMemo(
    () => (roleDraft ? createRoleEditorSignature(roleDraft, systemTemplateMetadata) : createEditorSignature(draft, systemTemplateMetadata)),
    [draft, roleDraft, systemTemplateMetadata],
  );
  const draftSignatureRef = useRef(draftSignature);
  draftSignatureRef.current = draftSignature;
  const savedSignatureRef = useRef<string | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  // 자동 저장은 부트스트랩이 시작 상태를 확정한 뒤에 켠다. 그 전에 쓰면 사용자가 이어할지
  // 답하기도 전에 기존 레코드를 덮어쓴다.
  const [autosaveArm, setAutosaveArm] = useState<AutosaveArm>({ state: "pending" });
  const [pendingAutosave, setPendingAutosave] = useState<EditorAutosaveDraft | null>(null);
  const autosaveDecisionRef = useRef<((decision: "resume" | "discard") => void) | null>(null);

  const armAutosave = useCallback((expectedUpdatedAt: number | null) => {
    setAutosaveArm({ state: "armed", expectedUpdatedAt });
  }, []);

  const requestAutosaveDecision = useCallback((record: EditorAutosaveDraft) => {
    setPendingAutosave(record);
    return new Promise<"resume" | "discard">((resolve) => {
      autosaveDecisionRef.current = resolve;
    });
  }, []);

  const answerAutosaveDecision = useCallback((decision: "resume" | "discard") => {
    if (decision === "resume" && isAdminMode && pendingAutosave?.editor.systemTemplateMetadata) {
      systemTemplateMetadataInitializedRef.current = true;
    }
    setPendingAutosave(null);
    const resolve = autosaveDecisionRef.current;
    autosaveDecisionRef.current = null;
    resolve?.(decision);
  }, [isAdminMode, pendingAutosave]);

  useEffect(() => {
    setInAppBrowser(detectInAppBrowser(navigator.userAgent));
  }, []);

  useEffect(() => {
    if (!mobileEditSheetOpen || typeof window === "undefined") return;
    const mediaQuery = window.matchMedia("(min-width: 1024px)");
    if (mediaQuery.matches) return;

    const previousOverflow = document.body.style.overflow;
    const focusTimer = window.setTimeout(() => {
      mobileEditCloseButtonRef.current?.focus();
    }, 0);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setMobileEditSheetOpen(false);
        return;
      }

      if (event.key !== "Tab") return;
      const focusableElements = getFocusableElements(mobileEditSheetRef.current);
      if (focusableElements.length === 0) {
        event.preventDefault();
        return;
      }

      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];
      const activeElement = document.activeElement;

      if (event.shiftKey && activeElement === firstElement) {
        event.preventDefault();
        lastElement.focus();
      } else if (!event.shiftKey && activeElement === lastElement) {
        event.preventDefault();
        firstElement.focus();
      }
    };

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      window.setTimeout(() => {
        mobileEditTriggerButtonRef.current?.focus();
      }, 0);
    };
  }, [mobileEditSheetOpen]);

  const activeTemplate = getThemeTemplate(templateId);
  const [projectName, setProjectName] = useState<string | null>(null);
  const renameProject = (name: string) => {
    setProjectName(name);
    setActiveUserTemplate(current => current ? { ...current, name } : current);
    if (isAdminMode) setSystemTitle(name);
  };
  const displayTemplateName = projectName ?? activeUserTemplate?.name ?? activeSystemTemplate?.title ?? activeTemplate.name;
  const slots = useMemo(() => getThemeSlots(platform), [platform]);
  // 기본 편집 surface는 일반·관리자 모드가 같다. 관리자는 필요한 경우에만 원본 호환 슬롯을
  // 별도 접기 영역에서 연다.
  const authoringSlots = useMemo(() => getAuthoringSlots(slots, platform), [platform, slots]);
  const adminCompatibilitySlots = useMemo(
    () => (isAdminMode ? getAdminCompatibilitySlots(slots, platform) : []),
    [isAdminMode, platform, slots],
  );
  const selectableSlots = useMemo(
    () => [...authoringSlots, ...adminCompatibilitySlots],
    [adminCompatibilitySlots, authoringSlots],
  );
  const handleAutosaveSaved = useCallback(() => {
    setNotice((current) => current?.message === "이 템플릿을 변경하면 기존 최근 작업이 새 작업으로 교체됩니다." ? null : current);
    persistEditorSession(mode, {
      templateId,
      platform,
      userTemplateId: activeUserTemplate?.id,
      systemTemplateId: getSystemVariantIdForPlatform(activeSystemTemplate, platform),
      systemTemplateBundleId: systemTemplateBundleId ?? activeSystemTemplate?.bundleId,
      editMode: mode,
    });
  }, [activeSystemTemplate, activeUserTemplate, mode, platform, systemTemplateBundleId, templateId]);

  // 활성 플랫폼은 변경 감지(draftSignature)에는 넣지 않지만, 새로고침 뒤에 같은 플랫폼으로 돌아오도록 자동 저장 시점에는 반영한다.
  const autosaveSignature = roleDraft ? `${draftSignature}|${platform}` : draftSignature;
  const { status: autosaveStatus, lastSavedAt: autosaveSavedAt, message: autosaveMessage, flushAutosave, resetAutosave } = useEditorAutosave({
    // 관리자 시스템 템플릿 편집은 자동저장하지 않고 명시적 저장만 허용한다.
    arm: isAdminMode ? { state: "pending" } : autosaveArm,
    mode,
    draftSignature: `${autosaveSignature}|${displayTemplateName}|${JSON.stringify(aiProject)}`,
    getSnapshot: () => ({
      aiProject: aiProjectRef.current,
      mode,
      source: {
        templateId,
        platform,
        templateName: displayTemplateName,
        activeUserTemplate: activeUserTemplate ?? undefined,
        // 편집기 상태에서는 bundleId가 선택이지만 저장 계약에서는 항상 필요하다.
        activeSystemTemplate: activeSystemTemplate
          ? { ...activeSystemTemplate, bundleId: activeSystemTemplate.bundleId ?? activeSystemTemplate.id }
          : undefined,
        systemTemplateBundleId: systemTemplateBundleId ?? undefined,
        sourceSystemTemplateBundleId: sourceSystemTemplateBundleId ?? undefined,
      },
      editor: { activeSection, activeGroup, selectedSlotId, systemTemplateMetadata: systemTemplateMetadata ?? undefined },
      draft,
      roleDraft,
    }),
    onSaved: handleAutosaveSaved,
  });

  // 저장 실패·다중 탭 충돌은 조용히 넘기면 사용자가 저장되고 있다고 오해한다.
  // 성공 알림과 같이 2.5초 만에 사라지면 자리를 비운 사이에 놓치므로 직접 닫을 때까지 남긴다.
  useEffect(() => {
    if (!autosaveMessage) return;
    const notice: Notice = { tone: autosaveStatus === "conflict" ? "warning" : "error", message: autosaveMessage, persistent: true };
    autosaveNoticeRef.current = notice;
    setNotice(notice);
  }, [autosaveMessage, autosaveStatus]);

  // 다시 저장에 성공하면 걷는다. 스스로 사라지지 않으므로 띄운 쪽이 지워야 한다.
  // 다른 알림이 이미 덮었으면 건드리지 않도록 객체 동일성으로 확인한다.
  // conflict는 새로고침 전까지 저장이 멈춘 상태라 여기서 해제되지 않는다.
  useEffect(() => {
    if (autosaveStatus !== "saved" || !autosaveNoticeRef.current) return;
    const restored = autosaveNoticeRef.current;
    autosaveNoticeRef.current = null;
    setNotice((current) => (current === restored ? null : current));
  }, [autosaveStatus]);

  const markDraftSaved = useCallback(() => {
    savedSignatureRef.current = draftSignatureRef.current;
    setHasUnsavedChanges(false);
    // 작업이 다른 곳에 안전하게 남았으므로 자동 저장 레코드는 더 들고 있을 이유가 없다.
    resetAutosave();
  }, [resetAutosave]);

  const persistRecoveryThenNavigate = useCallback(async (
    reason: "login_required" | "insufficient_credits",
    destination: "login" | "credits",
    exportOptions: RecoveryExportOptions,
    entry: "export" | "ai" = "export",
  ) => {
    // export dialog 안에서도 붙여넣기 입력이 들어올 수 있다. 복구 초안을 먼저 직렬화하면
    // 아직 materialize되지 않은 File이 빠진 채 이동하므로, pending read 동안에는 이동하지 않는다.
    if (blockWhileMaterializationPending()) return;
    try {
      const recovery = await saveRecoveryDraft({
        aiProject: aiProjectRef.current,
        resume: { reason },
        editor: {
          mode,
          templateId,
          platform,
          activeUserTemplate: activeUserTemplate ?? undefined,
          activeSystemTemplate: activeSystemTemplate ? { ...activeSystemTemplate, bundleId: activeSystemTemplate.bundleId ?? activeSystemTemplate.id } : undefined,
          systemTemplateBundleId: systemTemplateBundleId ?? undefined,
          sourceSystemTemplateBundleId: sourceSystemTemplateBundleId ?? undefined,
          activeSection,
          activeGroup,
          selectedSlotId,
        },
        draft: { uploads, remoteUploadRefs, colors, candidateSelections, bubbleGeometry, bubbleMarkers, bubbleInsets, bubbleStretch, bubbleFlipX, bubbleDesigns, bubbleDecorationSources },
        roleDraft,
        exportOptions,
      });
      const returnTo = `/edit?resume=${encodeURIComponent(recovery.resume.token)}${entry === "ai" ? "&entry=ai" : ""}`;
      router.push(destination === "login"
        ? `/login?returnTo=${encodeURIComponent(returnTo)}&reason=${entry}`
        : `/credits?entry=export_block&returnTo=${encodeURIComponent(returnTo)}`);
    } catch (error) {
      console.error(error);
      const continueWithoutRecovery = window.confirm("편집 내용을 임시 저장하지 못했습니다. 작업 내용을 잃을 수 있습니다. 그래도 이동할까요?");
      if (!continueWithoutRecovery) return;
      router.push(destination === "login" ? "/login?returnTo=%2Fedit&reason=export" : "/credits?entry=export_block&returnTo=%2Fedit");
    }
  }, [activeGroup, activeSection, activeSystemTemplate, activeUserTemplate, blockWhileMaterializationPending, bubbleDecorationSources, bubbleDesigns, bubbleFlipX, bubbleGeometry, bubbleInsets, bubbleMarkers, bubbleStretch, candidateSelections, colors, mode, platform, remoteUploadRefs, roleDraft, router, selectedSlotId, sourceSystemTemplateBundleId, systemTemplateBundleId, templateId, uploads]);

  useEffect(() => {
    if (skipDefaultSelectionResetRef.current) {
      skipDefaultSelectionResetRef.current = false;
      return;
    }
    // 템플릿 전환은 각 슬롯의 후보를 한꺼번에 바꾸므로, 아직 읽는 파일이 나중에 옛 선택을
    // 되살리지 않게 한다.
    for (const slot of slots) invalidatePendingSlotUpload(slot.id);
    const initialSelections = getInitialSlotCandidateSelections(slots, templateId, activeTemplate);
    setCandidateSelections(initialSelections);
  }, [activeTemplate, invalidatePendingSlotUpload, setCandidateSelections, slots, templateId]);

  useEffect(() => {
    if (initialLoadState.status !== "ready" || !showAiSettings || !roleDraftEnabled || viewportMode === "pending") {
      return;
    }
    const handoff = takeAiStartHandoff();
    if (!handoff) return;
    panelEntry.current = "auto";
    setInitialAiQuality(handoff.quality ?? 2);
    aiJob.resume({ jobId: handoff.jobId, concept: handoff.concept, quality: handoff.quality, startedAt: handoff.createdAt, entry: "template_prompt" });
    if (viewportMode === "mobile") { setMobileSheetMode("ai"); setMobileSheetSnap("half"); }
    else setDrawerOpenRequest((count) => count + 1);
  }, [aiJob, initialLoadState.status, roleDraftEnabled, showAiSettings, viewportMode]);

  useEffect(() => { if (viewportMode !== "mobile" || mobileSheetMode !== "ai" || mobileSheetSnap === "collapsed") setAiPreview(null); }, [viewportMode, mobileSheetMode, mobileSheetSnap]);
  const groups = useMemo(() => getSectionGroups(activeSection, authoringSlots), [activeSection, authoringSlots]);
  const analysis = useMemo(
    () => createThemeProjectAnalysis(activeTemplate, platform, slots, uploads, colors, candidateSelections),
    [activeTemplate, platform, slots, uploads, colors, candidateSelections],
  );
  const previewBubbleEdits = useMemo(
    () => ({
      bubble_me_1: slotEditFromRole("bubble_me_1", slots, bubbleGeometry, bubbleMarkers, bubbleInsets, bubbleStretch, bubbleFlipX),
      bubble_me_2: slotEditFromRole("bubble_me_2", slots, bubbleGeometry, bubbleMarkers, bubbleInsets, bubbleStretch, bubbleFlipX),
      bubble_you_1: slotEditFromRole("bubble_you_1", slots, bubbleGeometry, bubbleMarkers, bubbleInsets, bubbleStretch, bubbleFlipX),
      bubble_you_2: slotEditFromRole("bubble_you_2", slots, bubbleGeometry, bubbleMarkers, bubbleInsets, bubbleStretch, bubbleFlipX),
    }),
    [slots, bubbleGeometry, bubbleMarkers, bubbleInsets, bubbleStretch, bubbleFlipX],
  );
  const renderedPreviewBubbleEdits = useMemo(
    () => liveBubblePreview ? { ...previewBubbleEdits, [liveBubblePreview.role]: liveBubblePreview.edit } : previewBubbleEdits,
    [liveBubblePreview, previewBubbleEdits],
  );
  const {
    activeImageColorPalette,
    bubbleImageColorPaletteError,
    bubblePalettePending,
    chatImageColorPaletteError,
    chatPalettePending,
    contrastWarnings,
    imageColorPaletteError,
    mainBackgroundFile,
    mainColorRecommendations,
    mainPalettePending,
    passcodeImageColorPaletteError,
    passcodePalettePending,
  } = useProjectAutoColors({
    activeTemplate,
    analysis,
    candidateSelections,
    colors,
    platform,
    setCandidateSelections,
    setColors,
    slots,
    templateId,
    themeMode: draft.themeMode,
  });
  // 잠금화면도 함께 센다. 훅 안의 기록 effect는 이미 넷을 다 기다리는데 여기만 셋이면, 분석이
  // 끝나기 전에 벌크 버튼이 눌려 옛 값이 저장되고 곧바로 effect가 덮어쓴다.
  const autoColorPending = mainPalettePending || chatPalettePending || bubblePalettePending || passcodePalettePending;

  useEffect(() => {
    if (!groups.includes(activeGroup)) {
      setActiveGroup(groups[0] ?? "background");
    }
  }, [activeGroup, groups]);

  const visibleSlots = useMemo(() => authoringSlots.filter((slot) => isSlotVisibleInSection(slot, activeSection) && isSlotVisibleInGroup(slot, activeGroup) && !(slot.kind === "color" && getDesktopBackgroundSourcePair(slot, authoringSlots))), [activeGroup, activeSection, authoringSlots]);
  const visibleCompatibilitySlots = useMemo(
    () => adminCompatibilitySlots.filter((slot) => isSlotVisibleInSection(slot, activeSection) && isSlotVisibleInGroup(slot, activeGroup)),
    [activeGroup, activeSection, adminCompatibilitySlots],
  );
  const rawSelectedSlot = selectableSlots.find((slot) => slot.id === selectedSlotId) ?? visibleSlots[0] ?? authoringSlots[0];
  const selectedSlot = (rawSelectedSlot && getDesktopBackgroundSourcePair(rawSelectedSlot, slots)?.imageSlot) ?? rawSelectedSlot;
  // 고급 호환 슬롯은 명시적으로 선택했을 때만 공통 리소스 미리보기에 더한다. 기본 미리보기의
  // 정보 밀도는 일반 편집기와 같게 유지한다.
  const previewEditorSlots = useMemo(
    () => (selectedSlot && adminCompatibilitySlots.some((slot) => slot.id === selectedSlot.id) ? [...authoringSlots, selectedSlot] : authoringSlots),
    [adminCompatibilitySlots, authoringSlots, selectedSlot],
  );

  const candidateContextKey = selectedSlot?.group === "icons" ? "icons" : selectedSlot?.id;
  useEffect(() => {
    setCandidateOpen(false);
  }, [candidateContextKey]);

  // 후보 보기 방식은 시트 높이와 독립적이다. 같은 말풍선 그룹 안에서는 슬롯을 바꿔도
  // 비교 흐름을 유지하고, 다른 화면/그룹으로 이동할 때만 간단히 보기로 되돌린다.
  useEffect(() => {
    setMobileCandidateGridExpanded(false);
  }, [activeGroup, activeSection]);

  const selectedFile = getSlotFile(selectedSlot, analysis.files);
  const selectedBubbleSlot = selectedSlot ? bubbleSlotFromRole(selectedSlot.role) : null;
  const selectedBubblePairSlot = selectedSlot ? slots.find((slot) => slot.role === getBubblePairRole(selectedSlot.role)) : undefined;
  const selectedBubbleVariant = selectedSlot ? bubbleVariantFromRole(selectedSlot.role) : null;
  const selectedBubbleDesign = selectedSlot && selectedBubbleSlot ? getBubbleDesign(bubbleDesigns, selectedSlot.role, selectedBubbleSlot) : undefined;
  const openBubbleBuilder = () => {
    if (selectedBubbleDesign?.design.variants) {
      if (!window.confirm("합성 말풍선은 다시 편집할 수 없습니다. 새 말풍선을 만들까요? 적용하기 전까지 기존 말풍선은 유지됩니다.")) return;
    }
    setBubbleBuilderOpen(true);
  };
  getCompletion(slots, uploads, colors, candidateSelections, templateId, activeTemplate, authoringSlots);
  const {
    adminAssetCursor,
    adminAssetsWithPreview,
    isLoadingAdminAssets,
    loadMoreAdminAssets,
  } = useProjectAssetUploads({ platform, selectedSlot, setNotice });
  const { isSavingSystemTemplate, isSavingTemplate, saveCurrentTemplate, saveSystemTemplate, roleChanges, resolveRoleChanges } = useTemplatePersistence({
    activeSystemTemplate,
    activeUserTemplate,
    bubbleGeometry,
    bubbleInsets,
    bubbleMarkers,
    bubbleStretch,
    bubbleFlipX,
    bubbleDesigns,
    bubbleDecorationSources,
    candidateSelections,
    colors,
    ensureSystemTemplateUploadsHydrated,
    getRoleDraft,
    isAdminMode,
    mode,
    onTemplateSaved: () => { setProjectName(null); markDraftSaved(); },
    platform,
    saveMode,
    saveName,
    setActiveSystemTemplate,
    setActiveUserTemplate,
    setNotice,
    setSaveDialogOpen,
    setSystemSaveDialogOpen,
    setSystemTemplateBundleId,
    setSourceSystemTemplateBundleId,
    sourceSystemTemplateBundleId,
    systemCreditCost,
    systemDescription,
    systemPriceAmount,
    systemPricingType,
    systemStatus,
    systemTags,
    systemTemplateBundleId,
    systemTitle,
    systemVisibility,
    templateId,
  });
  const {
    accountState,
    exportDialogOpen,
    exportDownloadResult,
    exportElapsedSeconds,
    exportMode,
    exportName,
    exportProgressStep,
    isAccountLoading,
    isCancellingExport,
    isExporting,
    isExportQueued,
    isPreparingExport,
    openExportDialog,
    resumeExportDialog,
    exportPreparationError,
    setExportDialogOpen,
    setExportMode,
    setExportName,
    submitExport,
    cancelExport,
  } = useProjectExport({
    aiProvenance: aiProject ? { appliedRevision: aiProject.appliedRevision } : null,
    systemTemplateBundleId: activeSystemTemplate && !activeUserTemplate ? (systemTemplateBundleId ?? activeSystemTemplate.bundleId) : null,
    // 합쳐 연 시스템 템플릿은 활성 플랫폼의 variant를 출처로 기록한다(분석용). 합치지 않았으면 연 variant 그대로다.
    systemTemplateVariantId: activeUserTemplate ? null : getSystemVariantIdForPlatform(activeSystemTemplate, platform),
    // 내 템플릿 작업만 파생 출처를 보낸다. 직접 사용 경로와 한 export에 함께 실리지 않는다.
    sourceSystemTemplateBundleId: activeUserTemplate ? sourceSystemTemplateBundleId : null,
    activeTemplate,
    bubbleGeometry,
    bubbleInsets,
    bubbleMarkers,
    bubbleStretch,
    bubbleFlipX,
    candidateSelections,
    colors,
    displayTemplateName,
    ensureSystemTemplateUploadsHydrated,
    // 내보내기 결과물(APK·ktheme 등)로는 편집 상태를 되돌릴 수 없다. 사용자가 내 템플릿으로
    // 저장하지 않았다면 편집 원본은 여전히 저장되지 않은 상태이므로 자동 저장과 이탈 경고를 유지한다.
    // 복구 draft는 인증·충전 왕복 전용이라 목적을 다했으므로 여기서 정리한다.
    onExportCompleted: () => clearRecoveryDraft(mode),
    onUnauthenticated: (exportOptions) => persistRecoveryThenNavigate("login_required", "login", exportOptions),
    platform,
    setNotice,
    slots,
    templateId,
  });

  const aiResultApply = useAiResultApply({
    staged: aiJob.staged,
    aiProject,
    onAiProjectChange: changeAiProject,
    roleDraftEnabled,
    platform,
    templateId,
    activeTemplateKey: `${activeUserTemplate?.id ?? ""}|${activeSystemTemplate?.id ?? ""}`,
    isBusy: isPlatformSwitchBusy,
    getDraft,
    getRoleDraft,
    seedRoleDraft,
    replaceDraft,
    flushAutosave,
    skipDefaultSelectionReset,
  });

  const localReviewReport = useMemo(
    () =>
      showLocalReview && localReviewOpen
        ? buildLocalReviewReport({
            platform,
            slots: authoringSlots,
            uploads,
            colors,
            selections: candidateSelections,
            contrastWarnings,
            aiSummary: aiResultApply.lastSummary,
          })
        : null,
    [aiResultApply.lastSummary, authoringSlots, candidateSelections, colors, contrastWarnings, localReviewOpen, platform, showLocalReview, uploads],
  );

  const exportExitGuardActive = isExporting && !isExportQueued;
  // 저장·내보내기 중이거나 그 대화상자가 열려 있으면 플랫폼 전환을 막는다(저장하는 값이 중간에 바뀌지 않게).
  // 말풍선 빌더가 열려 있는 동안도 막는다: 적용(`generateBubbleAsset` → `applyBubbleDesign`)은 await 뒤에 클릭 시점 렌더의 슬롯·초안으로 쓴다.
  platformSwitchBusyRef.current = isSavingTemplate || isSavingSystemTemplate || isExporting || isPreparingExport || exportDialogOpen || saveDialogOpen || systemSaveDialogOpen || exitConfirmOpen || bubbleBuilderOpen || aiResultApply.applying;
  const hasPendingSlotReads = pendingSlotReadCount > 0;
  const hasPendingMaterialization = hasPendingSlotReads || pendingBubbleDecorationReads;
  shouldConfirmExitRef.current = hasUnsavedChanges || exportExitGuardActive || hasPendingMaterialization;

  /**
   * 다운로드의 단일 입구. 인앱 브라우저면 빌드가 시작되기 전에 한 번 안내한다.
   *
   * 내보내기는 크레딧을 쓰는데 인앱 브라우저는 파일을 받지 못한다. 다이얼로그를 연 뒤나 제출한 뒤에
   * 알리면 크레딧이 이미 나간 상태가 되므로, 다이얼로그를 열기도 전에 끼어든다.
   */
  const requestExport = useCallback(() => {
    if (blockWhileMaterializationPending()) return;
    if (inAppBrowser && !inAppExportAcknowledgedRef.current) {
      setInAppExportGateOpen(true);
      return;
    }
    void openExportDialog();
  }, [blockWhileMaterializationPending, inAppBrowser, openExportDialog]);

  /**
   * `/edit`을 벗어나는 모든 경로(뒤로가기, 종료 확인, 헤더/액션바 종료 버튼, 탭 차단 화면)가 공유하는
   * 단일 출구.
   *
   * 그냥 `router.push(exitDestination)`을 부르면 아래 popstate 가드가 쌓아 둔 히스토리 엔트리(또는
   * 그 아래 원래 `/edit` 진입 엔트리)가 스택에 그대로 남는다. 그러면 이탈 직후 뒤로가기를 한 번 더
   * 누르면 `/edit`으로 재진입한다 — 브라우저 뒤로가기뿐 아니라 버튼 클릭으로 바로 나가는 경로도
   * 가드 엔트리를 소비한 적이 없어서 같은 문제가 생긴다. `history.back()`으로 가드 엔트리를 실제로
   * 소비한 뒤에만 `replace`로 목적지로 이동해야 스택이 새지 않는다. `programmaticExitRef`로 이
   * 함수가 유발한 popstate와 사용자가 실제로 누른 뒤로가기를 구분한다.
   */
  const leaveEditor = () => {
    if (blockWhileMaterializationPending()) return;
    if (typeof window === "undefined") {
      router.replace(exitDestination);
      return;
    }
    programmaticExitRef.current = true;
    window.history.back();
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.history.pushState({ kakaoThemeEditorExitGuard: true }, "", window.location.href);
    const handlePopState = () => {
      const wasProgrammaticExit = programmaticExitRef.current;
      programmaticExitRef.current = false;
      if (pendingSlotReadCountRef.current > 0 || pendingBubbleDecorationReadsRef.current) {
        // 뒤로가기는 이미 guard entry를 하나 소비했으므로 즉시 되살리고, 파일이 초안에 들어갈
        // 때까지는 이탈을 허용하지 않는다.
        window.history.pushState({ kakaoThemeEditorExitGuard: true }, "", window.location.href);
        blockWhileMaterializationPending();
        return;
      }
      if (wasProgrammaticExit || !shouldConfirmExitRef.current) {
        // leaveEditor()가 소비시킨 경우거나, 실제 뒤로가기인데 저장할 게 없는 경우 — 두 경우 모두
        // 가드 엔트리는 이미 소비됐으므로 새 엔트리를 추가하지 않는 replace로 목적지에 안착시킨다.
        router.replace(exitDestination);
        return;
      }
      // 저장할 내용이 있는 상태에서 사용자가 실제로 뒤로가기를 눌렀다. 가드를 다시 장전하고 확인창을 띄운다.
      window.history.pushState({ kakaoThemeEditorExitGuard: true }, "", window.location.href);
      setExitSaveState("idle");
      setExitConfirmOpen(true);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [blockWhileMaterializationPending, exitDestination, router]);

  const navigateAfterExit = () => {
    setExitConfirmOpen(false);
    setExitSaveState("idle");
    leaveEditor();
  };
  const requestExit = () => {
    if (blockWhileMaterializationPending()) return;
    if (!shouldConfirmExitRef.current) {
      leaveEditor();
      return;
    }
    setExitSaveState("idle");
    setExitConfirmOpen(true);
  };
  const cancelExit = () => {
    setExitConfirmOpen(false);
    setExitSaveState("idle");
  };
  const confirmExit = async () => {
    if (blockWhileMaterializationPending()) return;
    if (!hasUnsavedChanges) {
      navigateAfterExit();
      return;
    }

    setExitSaveState("saving");
    const result = await flushAutosave();
    if (result === "saved" || result === "unchanged") {
      navigateAfterExit();
      return;
    }
    setExitSaveState("error");
  };

  const handleRecoveryRestored = useCallback((exportOptions: RecoveryExportOptions) => {
    if (searchParams.get("entry") === "ai") {
      setNotice({ tone: "success", message: "이전 편집 내용을 복원했어요." });
      setMobileSheetMode("ai");
      setMobileSheetSnap("half");
      setDrawerOpenRequest((current) => current + 1);
      return;
    }
    void resumeExportDialog(exportOptions);
  }, [resumeExportDialog, searchParams]);
  const handleAutosaveRestored = useCallback(() => {
    trackAnalyticsEvent("autosave_recovered", { mode });
  }, [mode]);

  useEditorBootstrap({
    onAiProjectRestore: changeAiProject,
    onProjectNameRestore: setProjectName,
    enabled: editorTabLockStatus === "acquired",
    hydratePreviewUploads,
    mode,
    onAutosaveArmed: armAutosave,
    onAutosaveRestored: handleAutosaveRestored,
    onRecoveryRestored: handleRecoveryRestored,
    requestAutosaveDecision,
    resumeToken,
    setActiveGroup,
    setActiveSection,
    setActiveSystemTemplate,
    setActiveUserTemplate,
    setInitialLoadState,
    setNotice,
    setPlatform,
    setSelectedSlotId,
    setSystemCreditCost,
    setSystemDescription,
    setSystemPriceAmount,
    setSystemPricingType,
    setSystemStatus,
    setSystemTags,
    setSystemTemplateBundleId,
    setSourceSystemTemplateBundleId,
    setSystemTitle,
    setSystemVisibility,
    setTemplateId,
    replaceDraft,
    seedRoleDraft: roleDraftEnabled ? seedRoleDraft : undefined,
    skipDefaultSelectionReset,
  });

  // 기준선은 부트스트랩이 끝난 뒤에 잡는다. 템플릿을 불러오는 동안의 초안 변경은 사용자 편집이 아니므로
  // 경고 대상이 아니다. useEditorBootstrap 뒤에 두어야 같은 커밋에서 복원된 초안을 기준선으로 읽는다.
  useEffect(() => {
    if (initialLoadState.status !== "ready") return;
    if (savedSignatureRef.current === null) {
      savedSignatureRef.current = draftSignature;
      return;
    }
    setHasUnsavedChanges(draftSignature !== savedSignatureRef.current);
  }, [draftSignature, initialLoadState.status]);

  // 작업 접수 전에는 결과물을 놓칠 수 있어 이탈을 경고한다. 큐에 들어간 Android 작업은 서버에서 계속 진행된다.
  useUnsavedChangesWarning(hasUnsavedChanges || exportExitGuardActive || hasPendingMaterialization);

  useEffect(() => {
    if (initialLoadState.status !== "ready" || !selectedSlot) return;
    // 공유 풀이라 선택한 업로드의 owner가 다른 슬롯일 수 있다. 같은 공유 그룹의 peer를 함께 받는다.
    // 후보 썸네일이 hydrate된 File의 object URL이라, 받지 않으면 목록에 나타나지 않는다.
    // 실제로 내려받는 것은 remoteUploadRefs에 항목이 있는 bucket뿐이라 슬롯 수가 아니라
    // 업로드 수에 비례한다.
    const hydrationSlotIds = [selectedSlot, ...getSharedUploadPeers(selectedSlot, slots)].map((slot) => slot.id);
    void hydrateSystemTemplateUploads(remoteUploadRefs, hydrationSlotIds).catch((error) => console.error(error));
  }, [hydrateSystemTemplateUploads, initialLoadState.status, remoteUploadRefs, selectedSlot, slots]);

  useEffect(() => {
    if (initialLoadState.status !== "ready") return;
    const templateSource = activeSystemTemplate ? "system" : activeUserTemplate ? "user" : "base";
    const templateKey = activeSystemTemplate ? `system:${activeSystemTemplate.bundleId ?? activeSystemTemplate.id}` : activeUserTemplate ? "user_template" : templateId;
    const key = `${templateSource}:${templateKey}:${platform}`;
    if (analyticsEditorReadyRef.current === key) return;
    analyticsEditorReadyRef.current = key;
    trackAnalyticsEvent("editor_ready", { template_key: templateKey, template_source: templateSource, platform });
  }, [activeSystemTemplate, activeUserTemplate, initialLoadState.status, platform, templateId]);

  useEffect(() => () => {
    if (analyticsInteractionTimerRef.current) window.clearTimeout(analyticsInteractionTimerRef.current);
  }, []);

  const scheduleInteractionEvent = useCallback((name: "color_changed" | "bubble_edit_completed", slot: ThemeAssetSlot, extra: Record<string, string> = {}) => {
    if (analyticsInteractionTimerRef.current) window.clearTimeout(analyticsInteractionTimerRef.current);
    analyticsInteractionTimerRef.current = window.setTimeout(() => {
      trackAnalyticsEvent(name, { slot_role: slot.role, section: slot.section, ...extra });
      analyticsInteractionTimerRef.current = null;
    }, 500);
  }, []);

  const trackFirstValueReached = useCallback((action: "upload" | "candidate" | "color") => {
    if (firstValueReachedRef.current) return;
    firstValueReachedRef.current = true;
    trackAnalyticsEvent("first_value_reached", { action });
  }, []);

  const startDefaultTemplate = () => {
    resetSelectionMemory();
    clearAutoColorUndo();
    aiResultApply.clearAiApplyState();
    changeAiProject(undefined);
    void clearRecoveryDraft(mode).catch((error) => console.error(error));
    persistEditorSession(mode, { templateId: "basic", platform: "android", editMode: mode });
    skipDefaultSelectionResetRef.current = true;
    setTemplateId("basic");
    setPlatform("android");
    setActiveSection("main");
    setActiveGroup("background");
    setSelectedSlotId(undefined);
    const defaultDraft = {
      uploads: {},
      remoteUploadRefs: {},
      colors: {},
      candidateSelections: getInitialSlotCandidateSelections(getThemeSlots("android"), "basic", getThemeTemplate("basic")),
      bubbleGeometry: {},
      bubbleMarkers: {},
      bubbleInsets: {},
      bubbleStretch: {},
      bubbleFlipX: {},
      bubbleDesigns: {},
      bubbleDecorationSources: {},
    };
    replaceDraft(defaultDraft);
    // 숨겨진 role 값까지 새로 시작한다. 자동 저장·복구 초안도 아래에서 지운다(내 템플릿은 그대로).
    const defaultRoleDraft = roleDraftEnabled ? createRoleDraftFromView(defaultDraft, "android", "basic") : undefined;
    seedRoleDraft(defaultRoleDraft);
    const defaultSystemMetadata = isAdminMode
      ? createDefaultSystemTemplateMetadata(getThemeTemplate("basic").name)
      : null;
    if (defaultSystemMetadata) {
      setSystemTitle(defaultSystemMetadata.title);
      setSystemDescription(defaultSystemMetadata.description);
      setSystemTags(defaultSystemMetadata.tags);
      setSystemStatus(defaultSystemMetadata.status);
      setSystemVisibility(defaultSystemMetadata.visibility);
      setSystemPricingType(defaultSystemMetadata.pricingType);
      setSystemPriceAmount(defaultSystemMetadata.priceAmount);
      setSystemCreditCost(defaultSystemMetadata.creditCost);
      systemTemplateMetadataInitializedRef.current = true;
    } else {
      systemTemplateMetadataInitializedRef.current = false;
    }
    // 새 작업이므로 잃을 것이 없다. 상태가 반영되기를 기다리지 않고 이 초안을 바로 기준선으로 삼는다.
    savedSignatureRef.current = defaultRoleDraft ? createRoleEditorSignature(defaultRoleDraft, defaultSystemMetadata) : createEditorSignature(defaultDraft, defaultSystemMetadata);
    setHasUnsavedChanges(false);
    resetAutosave();
    setActiveUserTemplate(null);
    setActiveSystemTemplate(null);
    setSystemTemplateBundleId(null);
    setSourceSystemTemplateBundleId(null);
    setInitialLoadState({ status: "ready" });
  };

  const selectSection = (section: ThemeSection) => {
    sectionMemory.current[activeSection] = activeGroup;
    slotMemory.current[`${activeSection}:${activeGroup}`] = selectedSlotId;
    setLocalReviewOpen(false);
    setActiveSection(section);
    setPreviewSection(section);
    const nextGroups = getSectionGroups(section, authoringSlots);
    const remembered = sectionMemory.current[section];
    const nextGroup = remembered && nextGroups.includes(remembered) ? remembered : nextGroups[0];
    if (nextGroup) setActiveGroup(nextGroup);
    const eligible = authoringSlots.filter((slot) => isSlotVisibleInSection(slot, section) && (!nextGroup || isSlotVisibleInGroup(slot, nextGroup)));
    const firstSlot = eligible.find((slot) => slot.id === slotMemory.current[`${section}:${nextGroup}`]) ?? eligible[0];
    setSelectedSlotId(firstSlot?.id);
    if (firstSlot) setSelectionPulseKey((current) => current + 1);
    if (viewportMode !== "mobile") {
      setMobileEditSheetOpen(true);
    }
  };

  const selectGroup = (group: ThemeSlotGroup) => {
    slotMemory.current[`${activeSection}:${activeGroup}`] = selectedSlotId;
    setPreviewSection(activeSection);
    setActiveGroup(group);
    const eligible = authoringSlots.filter((slot) => isSlotVisibleInSection(slot, activeSection) && isSlotVisibleInGroup(slot, group));
    const firstSlot = eligible.find((slot) => slot.id === slotMemory.current[`${activeSection}:${group}`]) ?? eligible[0];
    setSelectedSlotId(firstSlot?.id);
    if (firstSlot) setSelectionPulseKey((current) => current + 1);
    if (viewportMode === "mobile") {
      setMobileSheetSnap("half");
    } else {
      setMobileEditSheetOpen(true);
    }
  };

  const selectPreviewSlot = (slotId: string | undefined) => {
    focusSlot(slotId);
    const slot = slots.find((item) => item.id === slotId);
    if (!slot) return;
    setPreviewSection(isSlotVisibleInSection(slot, activeSection) ? activeSection : slot.section);
    revealSlot(slot);
    if (viewportMode === "mobile") {
      setMobileSheetSnap("half");
    } else {
      setMobileEditSheetOpen(true);
    }
  };

  const revealSlot = (slot: ThemeAssetSlot) => {
    if (!isSlotVisibleInSection(slot, activeSection)) setActiveSection(slot.section);
    if (!isSlotVisibleInGroup(slot, activeGroup)) setActiveGroup(slot.group);
  };

  const focusSlot = (slotId: string | undefined) => {
    setLocalReviewOpen(false);
    setSelectedSlotId(slotId);
    if (slotId) setSelectionPulseKey((current) => current + 1);
  };

  const applyMobileSlotChange = (slot: ThemeAssetSlot) => {
    focusSlot(slot.id);
    revealSlot(slot);
    setMobileSheetSnap((current) => current === "collapsed" ? "half" : current);
  };

  const toggleMobileCandidateGrid = () => {
    const nextExpanded = !mobileCandidateGridExpanded;
    setMobileCandidateGridExpanded(nextExpanded);
    // 4×4 후보 페이지를 처음 열 때만 필요한 공간을 확보한다. 이후 시트 드래그나
    // 간단히 보기 전환은 서로의 상태를 바꾸지 않는다.
    if (nextExpanded) setMobileSheetSnap("full");
  };

  const requestMobileSlotChange = (slot: ThemeAssetSlot) => {
    if (slot.id === selectedSlot?.id) return;
    applyMobileSlotChange(slot);
  };

  const dropRemoteUploadRef = (slotId: string) => {
    setRemoteUploadRefs((current) => {
      const next = { ...current };
      delete next[slotId];
      return next;
    });
  };

  const uploadSlot = (slot: ThemeAssetSlot, fileList: FileList | readonly File[] | null) => {
    const selectedFile = fileList?.[0];
    if (!selectedFile) return;
    clearAutoColorUndo();
    // 새 파일 선택은 같은 슬롯의 이전 읽기와 그 결과를 모두 대체한다.
    invalidatePendingSlotUpload(slot.id);
    const request = uploadRequestTrackerRef.current.begin(slot.id);

    const task = (async () => {
      let file: File;
      try {
        file = await materializeFile(selectedFile);
      } catch (error) {
        if (!uploadRequestTrackerRef.current.isCurrent(slot.id, request)) return;
        console.error(error);
        setNotice({ tone: "error", message: "이미지 파일을 읽지 못했습니다. 파일을 다시 내려받거나 다른 이미지를 선택해 주세요." });
        return;
      }
      if (!uploadRequestTrackerRef.current.isCurrent(slot.id, request)) return;

      markUserRole(slot.role);
      const uploadId = ownedId(slot, "upload", Date.now());
      setUploads((current) => ({
        ...current,
        [slot.id]: [...(current[slot.id] ?? []), { id: uploadId, file, source: "user" as const }],
      }));
      dropRemoteUploadRef(slot.id);
      // 이전 말풍선 좌표는 해당 업로드에 보관하고 새 그림에는 적용하지 않는다.
      if (/^bubble_(me|you)_[12]$/.test(slot.role)) selectBubbleCandidate(slot.id, slot.role, uploadId);
      else { clearBubbleEdits(slot.id); setCandidateSelections((current) => ({ ...current, [slot.id]: uploadId })); }
      if (["main_background", "chat_background", "passcode_background"].includes(slot.role)) setBackgroundNoticePending(true);
      focusSlot(slot.id);
      revealSlot(slot);
      trackAnalyticsEvent("slot_upload_completed", { slot_role: slot.role, section: slot.section, asset_source: "user" });
      trackFirstValueReached("upload");
    })();
    trackPendingSlotRead(slot.id, task);
  };

  const uploadEditedSlot = (slot: ThemeAssetSlot, file: File, editState: ImageEditState, sourceFile: File, target?: ImageEditTarget) => {
    markUserRole(slot.role);
    clearAutoColorUndo();
    invalidatePendingSlotUpload(slot.id);
    const uploadId = ownedId(slot, "edited", Date.now());
    setUploads((current) => ({
      ...current,
      [slot.id]: [
        ...(current[slot.id] ?? []),
        {
          id: uploadId,
          file,
          source: "user" as const,
          imageEdit: {
            originalName: sourceFile.name,
            originalSize: sourceFile.size,
            originalFile: sourceFile,
            editedAt: Date.now(),
            state: editState,
            ...(target ? { target } : {}),
          },
        },
      ],
    }));
    dropRemoteUploadRef(slot.id);
    if (/^bubble_(me|you)_[12]$/.test(slot.role)) selectBubbleCandidate(slot.id, slot.role, uploadId);
    else setCandidateSelections((current) => ({ ...current, [slot.id]: uploadId }));
    if (["main_background", "chat_background", "passcode_background"].includes(slot.role)) setBackgroundNoticePending(true);
    focusSlot(slot.id);
    revealSlot(slot);
    trackAnalyticsEvent("slot_upload_completed", { slot_role: slot.role, section: slot.section, asset_source: "user" });
    trackFirstValueReached("upload");
  };

  /**
   * 업로드 삭제. 말풍선 네 슬롯은 업로드를 공유하므로 두 가지를 먼저 가른다.
   *
   * 1. 이 업로드가 실제로 어느 bucket에 있는가(owner) — 지금 보고 있는 슬롯이 아닐 수 있다.
   * 2. 다른 슬롯이 쓰고 있지는 않은가 — 쓰고 있으면 지우지 않고 어디서 쓰는지 알려 준다.
   *    조용히 지우면 사용자가 손대지 않은 슬롯의 선택이 기본값으로 되돌아간다.
   */
  const removeUploadedSlotCandidate = (slot: ThemeAssetSlot, uploadId: string) => {
    const owner = getSharedSlotUploadEntries(slot, uploads, slots).find((resolved) => resolved.entry.id === uploadId);
    if (!owner) return;
    clearAutoColorUndo();

    const plan = planUploadRemoval(uploadId, owner.ownerSlotId, slot.id, candidateSelections, slots);
    if (plan.kind === "blocked") {
      const [firstBlocking] = plan.blockingSlots;
      const labels = plan.blockingSlots.map((blocking) => blocking.label).join(", ");
      // 막다른 길로 두지 않는다. 어디서 쓰는지 알려 주고, 그 슬롯으로 바로 보내 준다.
      // 여러 곳이 쓰고 있으면 첫 슬롯부터 간다 — 하나씩 풀고 다시 지우면 된다.
      setNotice({
        tone: "warning",
        message: `${labels}에서 사용 중이라 지울 수 없습니다.`,
        action: {
          label: "바꾸러 가기",
          onAct: () => {
            revealSlot(firstBlocking);
            focusSlot(firstBlocking.id);
          },
        },
      });
      return;
    }

    invalidatePendingSlotUpload(slot.id);
    const sourceChanged = removeUploadCandidate(
      slot.id,
      plan.ownerSlotId,
      uploadId,
      getDefaultSlotCandidateId(slot, templateId, activeTemplate),
    );
    if (sourceChanged) { markUserRole(slot.role); setLiveBubblePreview(null); }
    focusSlot(slot.id);
  };

  /**
   * 눌림·선택 색의 직접 지정을 해제해 기준 색 연동으로 되돌린다.
   *
   * 피커를 한 번 만지면 `colors[slot.id]`에 값이 써져 연동이 끊긴다. 이 경로가 없으면
   * 실수로 만진 사용자가 원래 상태로 돌아올 방법이 없다.
   */
  const unlinkColor = (slot: ThemeAssetSlot, preserveUndo = false) => {
    markUserRole(slot.role);
    if (!preserveUndo) clearAutoColorUndo(slot.id);
    setColors((current) => omitBubbleEditValue(current, slot.id));
    setCandidateSelections((current) => omitBubbleEditValue(current, slot.id));
    setSelectedSlotId(slot.id);
  };

  const showManualColorNotice = (slot: ThemeAssetSlot) => {
    if (!markAutoColorNoticeSeen("manual")) return;
    setNotice({ tone: "info", message: "이 색은 이제 직접 고른 색이에요. 배경이 바뀌어도 그대로 유지돼요", action: { label: "다시 자동으로", onAct: () => {
      if (getDerivedColorLink(slot, colors, candidateSelections, templateId, activeTemplate, slots)) unlinkColor(slot);
      else applyAutoColorRef.current(slot);
    } } });
  };

  const changeColor = (slot: ThemeAssetSlot, value: string) => {
    markUserRole(slot.role);
    clearAutoColorUndo(slot.id);
    const wasAuto = isSlotColorLinked(slot, colors, candidateSelections, templateId, activeTemplate, slots);
    setColors((current) => ({ ...current, [slot.id]: value }));
    if (candidateSelections[slot.id] === autoMainPaletteCandidateId) {
      setCandidateSelections((current) => ({ ...current, [slot.id]: getSelectedCandidate(slot, {}, templateId, activeTemplate)?.id }));
    }
    setSelectedSlotId(slot.id);
    scheduleInteractionEvent("color_changed", slot);
    trackFirstValueReached("color");
    if (wasAuto) showManualColorNotice(slot);
  };

  const showAutoColorUndo = (slotIds: string[], message: string) => {
    clearAutoColorUndo();
    const draft = getDraft();
    const snapshot = captureAutoColorSnapshot(slotIds, draft.colors, draft.candidateSelections);
    const nextNotice: Notice = { tone: "success", message, autoDismissMs: 6000, action: { label: "실행 취소", onAct: () => {
      if (undoRef.current?.notice !== nextNotice) return;
      undoRef.current = null;
      const draft = getDraft();
      const restored = restoreAutoColorSnapshot(snapshot, draft.colors, draft.candidateSelections);
      setColors(restored.colors);
      setCandidateSelections(restored.selections);
      setNotice({ tone: "success", message: "되돌렸어요" });
    } } };
    undoRef.current = { snapshot, notice: nextNotice };
    setNotice(nextNotice);
  };

  const applyAutoColor = (slot: ThemeAssetSlot) => {
    if (autoColorPending) return;
    const color = mainColorRecommendations[slot.id];
    if (!color) return;
    markUserRole(slot.role);
    showAutoColorUndo([slot.id], `‘${slot.label}’ 색을 배경에 맞췄어요`);
    setColors((current) => ({ ...current, [slot.id]: color }));
    setCandidateSelections((current) => ({ ...current, [slot.id]: autoMainPaletteCandidateId }));
    scheduleInteractionEvent("color_changed", slot, { asset_source: "auto" });
    trackFirstValueReached("color");
    if (selectedSlot?.id === slot.id) setSelectionPulseKey((current) => current + 1);
  };
  applyAutoColorRef.current = applyAutoColor;

  const selectedSlotPaletteError = getSlotPaletteError(selectedSlot, {
    main: imageColorPaletteError,
    chat: chatImageColorPaletteError,
    bubble: bubbleImageColorPaletteError,
    passcode: passcodeImageColorPaletteError,
  });

  // 벌크 버튼과 상태 요약이 "무엇을 연동 대상으로 볼지" 같은 기준을 쓰게 필터를 하나로 둔다.
  const autoColorEligibleSlots = slots.filter((slot) => slot.autoColorRecipe && mainColorRecommendations[slot.id] && (mainBackgroundFile || slot.role !== "main_background_color"));
  const autoColorSummary: AutoColorLinkSummary = {
    linked: autoColorEligibleSlots.filter((slot) => candidateSelections[slot.id] === autoMainPaletteCandidateId).length,
    total: autoColorEligibleSlots.length,
  };

  const applyAutoColorToAll = () => {
    if (autoColorPending) return;
    const changed = autoColorEligibleSlots.filter((slot) => candidateSelections[slot.id] !== autoMainPaletteCandidateId);
    if (!changed.length) return;
    changed.forEach(slot => markUserRole(slot.role));
    showAutoColorUndo(changed.map((slot) => slot.id), `색 ${changed.length}곳을 배경에 맞춰 자동으로 바꿨어요`);
    setColors((current) => Object.fromEntries([...Object.entries(current), ...changed.map((slot) => [slot.id, mainColorRecommendations[slot.id]])]));
    setCandidateSelections((current) => Object.fromEntries([...Object.entries(current), ...changed.map((slot) => [slot.id, autoMainPaletteCandidateId])]));
  };
  applyAutoColorToAllRef.current = applyAutoColorToAll;

  backgroundNoticeRef.current = () => {
    if (!autoColorSummary.total) return;
    if (!markAutoColorNoticeSeen("background")) return;
    const unlinked = autoColorSummary.total - autoColorSummary.linked;
    if (unlinked > 0) {
      setNotice({ tone: "info", message: `직접 정한 색 ${unlinked}곳은 그대로 뒀어요`, action: { label: "배경에 맞추기", onAct: () => applyAutoColorToAllRef.current() } });
    } else if (autoColorSummary.linked > 0) {
      setNotice({ tone: "info", message: `배경에 맞춰 색 ${autoColorSummary.linked}곳이 자동으로 바뀌었어요`, action: { label: "자세히", onAct: () => {
        const target = autoColorEligibleSlots[0];
        if (target) { revealSlot(target); focusSlot(target.id); setMobileEditSheetOpen(true); setMobileSheetSnap("half"); }
      } } });
    }
  };
  useEffect(() => {
    if (!backgroundNoticePending || autoColorPending) return;
    setBackgroundNoticePending(false);
    backgroundNoticeRef.current();
  }, [backgroundNoticePending, autoColorPending]);

  const selectCandidate = (slot: ThemeAssetSlot, candidateId: string) => {
    markUserRole(slot.role);
    if (slot.kind === "color") clearAutoColorUndo(slot.id); else clearAutoColorUndo();
    const wasAuto = slot.kind === "color" && isSlotColorLinked(slot, colors, candidateSelections, templateId, activeTemplate, slots);
    invalidatePendingSlotUpload(slot.id);
    const candidateChanged = candidateSelections[slot.id] !== candidateId;
    if (/^bubble_(me|you)_[12]$/.test(slot.role)) selectBubbleCandidate(slot.id, slot.role, candidateId);
    else setCandidateSelections((current) => ({ ...current, [slot.id]: candidateId }));
    if (candidateChanged && ["main_background", "chat_background", "passcode_background"].includes(slot.role)) setBackgroundNoticePending(true);
    focusSlot(slot.id);
    trackFirstValueReached("candidate");

    if (slot.kind === "color") {
      setColors((current) => {
        const next = { ...current };
        delete next[slot.id];
        return next;
      });
      const nextColors = { ...colors };
      delete nextColors[slot.id];
      if (wasAuto && !isSlotColorLinked(slot, nextColors, { ...candidateSelections, [slot.id]: candidateId }, templateId, activeTemplate, slots)) showManualColorNotice(slot);
    } else if (candidateChanged) {
      // 말풍선은 업로드별 좌표를 복원하고 그 외 이미지는 이전 편집값을 지운다.
      if (!/^bubble_(me|you)_[12]$/.test(slot.role)) clearBubbleEdits(slot.id);
      setLiveBubblePreview(null);
    }
    const assetSource = isOwnCandidate(slot, candidateId) ? "user" : adminAssetsWithPreview.some((asset) => asset.id === candidateId) ? "admin" : "template";
    // 일반 후보 경로에는 asset_key를 붙이지 않는다. 템플릿 사본이 추천 에셋과 같은 UUID를 가질 수 있어
    // 목록 일치만으로는 추천 선택이 아니다. 추천 카드는 selectAdminAsset 경로에서만 키를 보낸다.
    trackAnalyticsEvent("candidate_selected", buildCandidateSelectedParams({ slotRole: slot.role, section: slot.section, assetSource }));
  };

  const copyBubbleToPair = (sourceSlot: ThemeAssetSlot, targetSlot: ThemeAssetSlot) => runPlatformBound(() => copyBubbleToPairInner(sourceSlot, targetSlot));
  const copyBubbleToPairInner = async (sourceSlot: ThemeAssetSlot, targetSlot: ThemeAssetSlot) => {
    clearAutoColorUndo();
    invalidatePendingSlotUpload(targetSlot.id);
    const uploadPlan = planSharedUploadCopy(sourceSlot, targetSlot, uploads, candidateSelections, slots);
    const sourceCandidate = getSelectedCandidate(sourceSlot, candidateSelections, templateId, activeTemplate);
    const copiedAt = Date.now();

    try {
      if (uploadPlan) {
        // 말풍선 슬롯은 업로드를 공유하므로 target bucket에 사본을 만들지 않는다. 사본을 만들면
        // 원본과 별개 항목이 되어 저장·내보내기에서 두 번 취급되고, 한쪽만 지워도 다른 쪽이 남는다.
        // 같은 업로드 ID를 target의 선택으로 기록하는 것이 곧 "같은 말풍선"이다.
        // 추천(admin) 에셋만 예외다 — peer 공유에서 제외되므로 target bucket에도 entry를 넣어야
        // 선택이 해석된다. 같은 추천 에셋을 두 슬롯에서 각각 고른 상태와 같은 모양이다.
        if (uploadPlan.kind === "duplicate") {
          setUploads((current) => ({ ...current, [targetSlot.id]: [...(current[targetSlot.id] ?? []), uploadPlan.entry] }));
        }
        selectBubbleCandidate(targetSlot.id, targetSlot.role, uploadPlan.uploadId);
      } else if (sourceCandidate?.assetUrl) {
        const matchingTargetCandidate = getSlotCandidates(targetSlot, templateId, activeTemplate).find((candidate) => candidate.assetUrl === sourceCandidate.assetUrl);
        if (matchingTargetCandidate) {
          selectBubbleCandidate(targetSlot.id, targetSlot.role, matchingTargetCandidate.id);
        } else {
          const response = await fetch(sourceCandidate.assetUrl);
          if (!response.ok) throw new Error("선택한 말풍선 이미지를 복사하지 못했습니다.");
          const blob = await response.blob();
          const copiedId = ownedId(targetSlot, "bubble-copy", copiedAt);
          const file = new File([blob], targetSlot.fileName ?? `${targetSlot.id}.png`, { type: blob.type || "image/png" });
          setUploads((current) => ({ ...current, [targetSlot.id]: [...(current[targetSlot.id] ?? []), { id: copiedId, file, source: "user" }] }));
          selectBubbleCandidate(targetSlot.id, targetSlot.role, copiedId);
        }
      } else {
        throw new Error("복사할 말풍선 후보를 찾지 못했습니다.");
      }

      markUserRole(targetSlot.role);
      setBubbleMarkers((current) => copyBubbleEditValue(current, sourceSlot.id, targetSlot.id));
      setBubbleInsets((current) => copyBubbleEditValue(current, sourceSlot.id, targetSlot.id));
      setBubbleStretch((current) => copyBubbleEditValue(current, sourceSlot.id, targetSlot.id));
      setBubbleGeometry((current) => copyBubbleEditValue(current, sourceSlot.id, targetSlot.id));
      setBubbleFlipX((current) => copyBubbleEditValue(current, sourceSlot.id, targetSlot.id));
      setNotice({ tone: "success", message: `${targetSlot.label}에 같은 말풍선과 편집값을 적용했습니다.` });
      scheduleInteractionEvent("bubble_edit_completed", sourceSlot, { edit_type: "copy_to_pair" });
    } catch (error) {
      setNotice({ tone: "error", message: error instanceof Error ? error.message : "말풍선을 복사하지 못했습니다." });
    }
  };

  const requestBubbleCopyToPair = (sourceSlot: ThemeAssetSlot) => {
    const targetSlot = slots.find((slot) => slot.role === getBubblePairRole(sourceSlot.role));
    if (!targetSlot) return;
    const targetHasOverrides = Boolean(
      (uploads[targetSlot.id]?.length ?? 0) ||
      bubbleGeometry[targetSlot.id] ||
      bubbleMarkers[targetSlot.id] ||
      bubbleInsets[targetSlot.id] ||
      bubbleStretch[targetSlot.id] ||
      bubbleFlipX[targetSlot.id],
    );
    if (targetHasOverrides) {
      setPendingBubbleCopy({ sourceSlot, targetSlot });
      return;
    }
    void copyBubbleToPair(sourceSlot, targetSlot);
  };

  const selectAdminAsset = (slot: ThemeAssetSlot, asset: AdminAssetCandidate) => runPlatformBound(() => selectAdminAssetInner(slot, asset));
  const selectAdminAssetInner = async (slot: ThemeAssetSlot, asset: AdminAssetCandidate) => {
    clearAutoColorUndo();
    invalidatePendingSlotUpload(slot.id);
    // canary 계정 여부는 export dialog에서 인증 상태를 확인한 뒤 확정된다. 선택 시에는
    // metadata와 File을 함께 보존해 비-canary 사용자가 catalog ref를 보내지 않고 기존
    // multipart 경로로 안전하게 fallback할 수 있게 한다.
    const catalog = getAdminCatalogUploadRef(slot, asset);
    const file = await adminAssetToFile(asset);
    markUserRole(slot.role);
    setUploads((current) => {
      const entries = current[slot.id] ?? [];
      const nextEntry = {
        id: asset.id,
        ...(file ? { file } : {}),
        ...(catalog ? { catalog } : {}),
        source: "admin" as const,
      };
      // 이미 편집한 항목은 손대지 않는다. `entry.file`이 편집이 구워진 바이트라 신선한 원본으로
      // 갈아끼우면 사용자의 크롭·반전이 조용히 사라진다. catalog ref를 붙일 이유도 없다 —
      // export는 `!selectedUpload.imageEdit`일 때만 catalog를 쓰므로 편집본은 어차피 File로 나간다.
      const nextEntries = entries.some((entry) => entry.id === asset.id)
        ? entries.map((entry) => (entry.id === asset.id && !entry.imageEdit ? nextEntry : entry))
        : [...entries, nextEntry];
      return { ...current, [slot.id]: nextEntries };
    });
    dropRemoteUploadRef(slot.id);
    if (/^bubble_(me|you)_[12]$/.test(slot.role)) selectBubbleCandidate(slot.id, slot.role, asset.id);
    const bubbleAdjustment = asset.bubbleAdjustment;
    if (bubbleAdjustment || asset.bubbleSpec) {
      const platformGeometry = asset.bubbleSpec?.geometry?.[platform];
      setBubbleGeometry((current) => {
        const next = { ...current };
        if (platformGeometry) next[slot.id] = platformGeometry;
        else delete next[slot.id];
        return next;
      });
      // 관리자 에셋은 자체 조정값을 들고 온다. 이전 그림의 반전을 남기면 그 조정값과 어긋난다.
      setBubbleFlipX((current) => omitBubbleEditValue(current, slot.id));
      if (bubbleAdjustment?.markers) {
        setBubbleMarkers((current) => ({ ...current, [slot.id]: bubbleAdjustment.markers }));
      }
      if (bubbleAdjustment?.insets) {
        setBubbleInsets((current) => ({ ...current, [slot.id]: bubbleAdjustment.insets }));
      }
      if (bubbleAdjustment?.stretch) {
        setBubbleStretch((current) => ({ ...current, [slot.id]: bubbleAdjustment.stretch }));
      }
    }
    if (!/^bubble_(me|you)_[12]$/.test(slot.role)) setCandidateSelections((current) => ({ ...current, [slot.id]: asset.id }));
    if (["main_background", "chat_background", "passcode_background"].includes(slot.role)) setBackgroundNoticePending(true);
    focusSlot(slot.id);
    revealSlot(slot);
    trackAnalyticsEvent("candidate_selected", buildCandidateSelectedParams({ slotRole: slot.role, section: slot.section, assetSource: "admin", recommendedAssetId: asset.id }));
  };

  const applyBubbleDesign = (result: GeneratedBubbleDesign, decorationFiles: Partial<Record<string, File>>) => {
    if (!selectedSlot || !selectedBubbleSlot || result.asset.role !== selectedSlot.role) {
      setNotice({ tone: "error", message: "선택한 말풍선 슬롯과 생성 결과가 일치하지 않습니다." });
      return false;
    }
    clearAutoColorUndo();
    invalidatePendingSlotUpload(selectedSlot.id);
    const next = applyBubbleDesignToDraft(getDraft(), selectedSlot, slots, result, decorationFiles, Date.now());
    replaceDraft(next);
    markUserRole(selectedSlot.role);
    if (result.spec.design.syncTextColorOnApply) markUserRole(result.spec.side === "me" ? "chat_bubble_me_color" : "chat_bubble_you_color");
    const warningSuffix = result.warnings.length ? ` ${result.warnings[0].message}` : "";
    setNotice({ tone: result.warnings.length ? "warning" : "success", message: `${selectedSlot.label} 슬롯에 말풍선을 적용했습니다.${warningSuffix}` });
    if (selectedSlot) scheduleInteractionEvent("bubble_edit_completed", selectedSlot, { edit_type: "builder" });
    return true;
  };

  const openSaveDialog = () => {
    if (blockWhileMaterializationPending()) return;
    setSaveMode(activeUserTemplate ? "overwrite" : "saveAs");
    setSaveName(projectName ?? activeUserTemplate?.name ?? `${displayTemplateName} 복사본`);
    setSaveDialogOpen(true);
  };

  const openSystemSaveDialog = () => {
    if (blockWhileMaterializationPending()) return;
    if (!isAdminMode) {
      setNotice({ tone: "warning", message: "시스템 템플릿 저장은 관리자 화면에서만 사용할 수 있습니다." });
      return;
    }

    const initialMetadata = getSystemTemplateDialogInitialization({
      activeSystemTemplate,
      current: {
        title: systemTitle,
        description: systemDescription,
        tags: systemTags,
        status: systemStatus,
        visibility: systemVisibility,
        pricingType: systemPricingType,
        priceAmount: systemPriceAmount,
        creditCost: systemCreditCost,
      },
      fallbackTitle: displayTemplateName,
      initialized: systemTemplateMetadataInitializedRef.current,
    });
    if (initialMetadata) {
      setSystemTitle(initialMetadata.title);
      setSystemDescription(initialMetadata.description);
      setSystemTags(initialMetadata.tags);
      setSystemStatus(initialMetadata.status);
      setSystemVisibility(initialMetadata.visibility);
      setSystemPricingType(initialMetadata.pricingType);
      setSystemPriceAmount(initialMetadata.priceAmount);
      setSystemCreditCost(initialMetadata.creditCost);
      systemTemplateMetadataInitializedRef.current = true;
    }
    setSystemSaveDialogOpen(true);
  };

  // 반대 플랫폼으로 전환할 수 있는가. 저장·내보내기 중 여부(`platformSwitchBusyRef`)가 이 렌더에서 갱신된 뒤에 읽는다.
  const platformToggleBlock = showPlatformToggle ? getSwitchBlock(platform === "android" ? "ios" : "android") : null;
  const platformToggle = (size: "default" | "touch") => (
    <PlatformToggle platform={platform} blockReason={platformToggleBlock} size={size} onChange={(next) => void switchPlatform(next)} />
  );

  const compareAnalysis = aiPreview ? createThemeProjectAnalysis(activeTemplate, platform, slots, aiPreview.uploads, aiPreview.colors, aiPreview.candidateSelections) : analysis;
  const compareBubbleEdits = aiPreview ? Object.fromEntries((["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"] as const).map(role => [role, slotEditFromRole(role, slots, aiPreview.bubbleGeometry, aiPreview.bubbleMarkers, aiPreview.bubbleInsets, aiPreview.bubbleStretch, aiPreview.bubbleFlipX)])) : renderedPreviewBubbleEdits;
  const previewProps = {
    passcodeMode: platform === "android" ? passcodeMode : "number" as const,
    onPasscodeModeChange: setPasscodeMode,
    analysis: compareAnalysis,
    activeSection: previewSection,
    template: activeTemplate,
    templateId,
    slots,
    editorSlots: previewEditorSlots,
    colors: aiPreview?.colors ?? colors,
    selections: aiPreview?.candidateSelections ?? candidateSelections,
    bubbleEdits: compareBubbleEdits,
    selectedSlotId: selectedSlot?.id,
    selectionPulseKey,
    deviceFrame: showPlatformToggle,
    onSelectSlot: selectPreviewSlot,
    onNavigate: setPreviewSection,
  };

  const mobilePreviewClearance = mobileSheetLiveHeight != null ? `min(${Math.round(mobileSheetLiveHeight)}px, ${mobileSheetHeight.half})` : mobileSheetSnap === "collapsed" ? mobileSheetHeight.collapsed : mobileSheetHeight.half;
  // 시트가 올라오면 가로 헤더 밴드를 접고 프리뷰 양옆 여백의 rail로 전역 행동을 넘긴다.
  const mobileSheetRaised = mobileSheetSnap !== "collapsed" || mobileSheetLiveHeight != null;
  // rail은 스냅이 확정된 뒤에만 띄운다. 접힌 상태에서 끌어올리는 도중에는 프리뷰가 아직 전체 폭이라
  // 좌우 여백이 25px밖에 없어, 드래그 내내 버튼이 프리뷰를 덮는다.
  const mobileActionRailVisible = mobileSheetSnap !== "collapsed";
  const mobileUsesSourceToggle = Boolean(selectedSlot && getBackgroundSourcePair(selectedSlot, slots));

  const quickEditPanel = (
    <ProjectQuickEditPanel
      slot={selectedSlot}
      slots={slots}
      file={selectedFile}
      uploads={uploads}
      colors={colors}
      selections={candidateSelections}
      adminAssets={adminAssetsWithPreview}
      hasMoreAdminAssets={Boolean(adminAssetCursor)}
      isLoadingAdminAssets={isLoadingAdminAssets}
      allowTemplateAssetRemoval={isAdminMode}
      templateId={templateId}
      template={activeTemplate}
      platform={platform}
      selectedBubbleSlot={selectedBubbleSlot}
      pairedBubbleSlot={selectedBubblePairSlot}
      geometry={selectedSlot ? bubbleGeometry[selectedSlot.id] : undefined}
      markers={selectedSlot ? bubbleMarkers[selectedSlot.id] : undefined}
      insets={selectedSlot ? bubbleInsets[selectedSlot.id] : undefined}
      stretch={selectedSlot ? bubbleStretch[selectedSlot.id] : undefined}
      flipX={selectedSlot ? bubbleFlipX[selectedSlot.id] : undefined}
      onFlipXChange={(next) => {
        if (!selectedSlot) return;
        markUserRole(selectedSlot.role);
        setBubbleFlipX((current) => (next ? { ...current, [selectedSlot.id]: true } : omitBubbleEditValue(current, selectedSlot.id)));
        scheduleInteractionEvent("bubble_edit_completed", selectedSlot, { edit_type: "flip" });
      }}
      fileInputRefs={fileInputRefs}
      onUpload={uploadSlot}
      onRemoveUpload={removeUploadedSlotCandidate}
      onEditedUpload={uploadEditedSlot}
      onColorChange={changeColor}
      onUnlinkColor={(slot) => {
        markUserRole(slot.role);
        showAutoColorUndo([slot.id], `‘${slot.label}’ 색을 기준 색에 맞췄어요`);
        unlinkColor(slot, true);
      }}
      imageColorPalette={activeImageColorPalette}
      imageColorPaletteError={selectedSlotPaletteError}
      recommendedColor={selectedSlot ? mainColorRecommendations[selectedSlot.id] : undefined}
      contrastWarning={selectedSlot ? contrastWarnings[selectedSlot.id] : undefined}
      isAutoColor={Boolean(selectedSlot && candidateSelections[selectedSlot.id] === autoMainPaletteCandidateId)}
      canApplyAutoColor={Boolean(selectedSlot?.autoColorRecipe && mainColorRecommendations[selectedSlot.id] && !autoColorPending && (mainBackgroundFile || selectedSlot.role !== "main_background_color"))}
      canApplyAutoColorToAll={Boolean(!autoColorPending && Object.keys(mainColorRecommendations).length)}
      autoColorSummary={autoColorSummary}
      onApplyAutoColor={() => selectedSlot && applyAutoColor(selectedSlot)}
      onApplyAutoColorToAll={applyAutoColorToAll}
      onSelectCandidate={selectCandidate}
      onSelectAdminAsset={(slot, asset) => void selectAdminAsset(slot, asset)}
      onLoadMoreAdminAssets={() => void loadMoreAdminAssets()}
      onGeometryChange={(geometry) => { if (!selectedSlot) return; markUserRole(selectedSlot.role); setBubbleGeometry((current) => ({ ...current, [selectedSlot.id]: geometry })); setLiveBubblePreview(null); }}
      onMarkersChange={(markers) => { if (!selectedSlot) return; markUserRole(selectedSlot.role); setBubbleGeometry((current) => omitBubbleEditValue(current, selectedSlot.id)); setBubbleMarkers((current) => ({ ...current, [selectedSlot.id]: markers })); scheduleInteractionEvent("bubble_edit_completed", selectedSlot, { edit_type: "markers" }); }}
      onInsetsChange={(insets) => { if (!selectedSlot) return; markUserRole(selectedSlot.role); setBubbleGeometry((current) => omitBubbleEditValue(current, selectedSlot.id)); setBubbleInsets((current) => ({ ...current, [selectedSlot.id]: insets })); scheduleInteractionEvent("bubble_edit_completed", selectedSlot, { edit_type: "insets" }); }}
      onStretchChange={(stretch) => { if (!selectedSlot) return; markUserRole(selectedSlot.role); setBubbleGeometry((current) => omitBubbleEditValue(current, selectedSlot.id)); setBubbleStretch((current) => ({ ...current, [selectedSlot.id]: stretch })); scheduleInteractionEvent("bubble_edit_completed", selectedSlot, { edit_type: "stretch" }); }}
      candidateOpen={candidateOpen}
      onToggleCandidates={() => setCandidateOpen((current) => !current)}
      onOpenBubbleBuilder={openBubbleBuilder}
      onCopyBubbleToPair={requestBubbleCopyToPair}
      onBubblePreviewChange={(edit) => { if (selectedSlot) setLiveBubblePreview({ role: selectedSlot.role, edit }); }}
    />
  );

  const mobileEditPanel = (
    <MobileQuickEditPanel
      slot={selectedSlot}
      slots={slots}
      file={selectedFile}
      uploads={uploads}
      colors={colors}
      selections={candidateSelections}
      adminAssets={adminAssetsWithPreview}
      hasMoreAdminAssets={Boolean(adminAssetCursor)}
      isLoadingAdminAssets={isLoadingAdminAssets}
      onLoadMoreAdminAssets={() => void loadMoreAdminAssets()}
      allowTemplateAssetRemoval={isAdminMode}
      templateId={templateId}
      template={activeTemplate}
      platform={platform}
      selectedBubbleSlot={selectedBubbleSlot}
      pairedBubbleSlot={selectedBubblePairSlot}
      geometry={selectedSlot ? bubbleGeometry[selectedSlot.id] : undefined}
      markers={selectedSlot ? bubbleMarkers[selectedSlot.id] : undefined}
      insets={selectedSlot ? bubbleInsets[selectedSlot.id] : undefined}
      stretch={selectedSlot ? bubbleStretch[selectedSlot.id] : undefined}
      flipX={selectedSlot ? bubbleFlipX[selectedSlot.id] : undefined}
      onFlipXChange={(next) => {
        if (!selectedSlot) return;
        markUserRole(selectedSlot.role);
        setBubbleFlipX((current) => (next ? { ...current, [selectedSlot.id]: true } : omitBubbleEditValue(current, selectedSlot.id)));
        scheduleInteractionEvent("bubble_edit_completed", selectedSlot, { edit_type: "flip" });
      }}
      contrastWarning={selectedSlot ? contrastWarnings[selectedSlot.id] : undefined}
      imageColorPaletteError={selectedSlotPaletteError}
      recommendedColor={selectedSlot ? mainColorRecommendations[selectedSlot.id] : undefined}
      isAutoColor={Boolean(selectedSlot && candidateSelections[selectedSlot.id] === autoMainPaletteCandidateId)}
      canApplyAutoColor={Boolean(selectedSlot?.autoColorRecipe && mainColorRecommendations[selectedSlot.id] && !autoColorPending && (mainBackgroundFile || selectedSlot.role !== "main_background_color"))}
      canApplyAutoColorToAll={Boolean(!autoColorPending && Object.keys(mainColorRecommendations).length)}
      autoColorSummary={autoColorSummary}
      fileInputRefs={fileInputRefs}
      onUpload={uploadSlot}
      onEditedUpload={uploadEditedSlot}
      onRemoveUpload={removeUploadedSlotCandidate}
      onColorChange={changeColor}
      onUnlinkColor={unlinkColor}
      onSelectCandidate={selectCandidate}
      onSelectAdminAsset={(slot, asset) => void selectAdminAsset(slot, asset)}
      onApplyAutoColor={() => selectedSlot && applyAutoColor(selectedSlot)}
      onApplyAutoColorToAll={applyAutoColorToAll}
      onGeometryChange={(geometry) => { if (!selectedSlot) return; markUserRole(selectedSlot.role); setBubbleGeometry((current) => ({ ...current, [selectedSlot.id]: geometry })); setLiveBubblePreview(null); }}
      onMarkersChange={(markers) => { if (!selectedSlot) return; markUserRole(selectedSlot.role); setBubbleMarkers((current) => ({ ...current, [selectedSlot.id]: markers })); }}
      onInsetsChange={(insets) => { if (!selectedSlot) return; markUserRole(selectedSlot.role); setBubbleInsets((current) => ({ ...current, [selectedSlot.id]: insets })); }}
      onStretchChange={(stretch) => { if (!selectedSlot) return; markUserRole(selectedSlot.role); setBubbleStretch((current) => ({ ...current, [selectedSlot.id]: stretch })); scheduleInteractionEvent("bubble_edit_completed", selectedSlot, { edit_type: "geometry" }); }}
      onOpenBubbleBuilder={openBubbleBuilder}
      onCopyBubbleToPair={requestBubbleCopyToPair}
      onBubblePreviewChange={(edit) => { if (selectedSlot) setLiveBubblePreview({ role: selectedSlot.role, edit }); }}
      candidateGridExpanded={mobileCandidateGridExpanded}
      onToggleCandidateGrid={toggleMobileCandidateGrid}
    />
  );

  if (editorTabLockStatus === "blocked") {
    return (
      <main className="grid min-h-[100dvh] place-items-center bg-tt-canvas p-5 text-tt-ink">
        <section className="w-full max-w-md rounded-[28px] border border-[#dbe3ed] bg-white p-6 text-center shadow-[0_24px_72px_rgba(15,23,42,0.12)]">
          <h1 className="text-xl font-black">다른 탭에서 편집 중입니다.</h1>
          <p className="mt-3 text-sm font-semibold leading-6 text-[#64748b]">
            작업 충돌을 막기 위해 편집기는 한 탭에서만 사용할 수 있습니다. 기존 편집 탭을 종료한 뒤 다시 열어 주세요.
          </p>
          <button type="button" className="mt-6 min-h-11 w-full rounded-xl bg-[#0f172a] px-4 text-sm font-black text-white" onClick={leaveEditor}>
            {isAdminMode ? "관리자 페이지로 돌아가기" : "템플릿 갤러리로 돌아가기"}
          </button>
        </section>
      </main>
    );
  }

  if (editorTabLockStatus === "pending") {
    return (
      <main className="grid min-h-[100dvh] place-items-center bg-tt-canvas p-5 text-tt-ink">
        <p className="text-sm font-bold text-[#64748b]">편집기를 준비하는 중입니다.</p>
      </main>
    );
  }

  // 배경을 비워 두면 안 된다. 비면 `body`의 `--color-background`(#e8f1ff, 채도 9%)가 그대로
  // 비치는데, 프리뷰 패널에도 배경이 없어 사용자가 자기 테마 색을 판단하는 자리가 파란 면에 둘러싸인다.
  // 그러면 안쪽 색이 동시대비로 반대편(주황·붉은 쪽)으로 밀려 보여, 색을 고르는 화면에서 특히 나쁘다.
  // 값은 위 로딩·오류 상태와 같게 맞춰 진입할 때 배경이 튀지 않게 한다.
  //
  // 채도를 피하는 것이지 밝기를 좇는 것이 아니다. #f8fafc(휘도 250)일 때는 흰 패널과 6단계밖에
  // 차이가 나지 않아, 면을 나누는 일이 사실상 1px 테두리 하나에 걸려 있었다. 가이드 영상에서
  // 그 한계가 드러났다 — 1920으로 찍어 1148px로 줄여 보여주면 1px이 양옆과 섞여 테두리 대비가
  // 절반(26 → 14)으로 깎이고, 패널이 배경에 녹는다. 화면이 작거나 밝은 곳에서 보는 사용자도
  // 같은 것을 본다.
  //
  // #eef1f5는 휘도 241로 패널과 14단계를 벌리면서 채도는 2.7%다 — 위에서 경계한 #e8f1ff의
  // 1/3이라 색상 밀림은 일어나지 않는다. 면끼리의 차이라 축소에도 그대로 남는다.
  return (
    // 슬롯·섹션·편집 컨트롤의 첫 상호작용을 캡처해 미리보기 힌트를 영구 숨긴다.
    <main onClickCapture={() => document.dispatchEvent(new Event("tt-preview-interaction"))} onChangeCapture={() => document.dispatchEvent(new Event("tt-preview-interaction"))} className="tt-edit-scroll min-h-[100dvh] w-full max-w-full overflow-x-hidden overflow-y-auto bg-tt-canvas px-3 py-3 text-tt-ink md:px-3 md:py-4 lg:h-[100dvh] lg:overflow-hidden lg:pl-0">
      {selectedSlot && selectedBubbleSlot && selectedBubbleVariant ? <BubbleBuilderDialog open={bubbleBuilderOpen} side={selectedBubbleSlot} variant={selectedBubbleVariant} slotLabel={selectedSlot.label} platform={platform} initialSpec={selectedBubbleDesign?.design.variants ? undefined : selectedBubbleDesign} initialDecorationFiles={bubbleDecorationSources} onOpenChange={setBubbleBuilderOpen} onApply={applyBubbleDesign} onDecorationReadPendingChange={handleBubbleDecorationReadPendingChange} /> : null}
      {initialLoadState.status !== "ready" || viewportMode !== "desktop" ? (
        <div className={`pointer-events-none fixed left-1/2 z-[90] w-[min(92vw,460px)] -translate-x-1/2 ${initialLoadState.status === "ready" && viewportMode === "mobile" && !mobileSheetRaised ? "top-20" : "top-3"}`}>
          <AnimatePresence>{notice ? <HeaderNotice key="notice" notice={notice} onDismiss={dismissNotice} /> : null}</AnimatePresence>
        </div>
      ) : null}
      {pendingAutosave ? (
        <AutosaveResumeDialog
          record={pendingAutosave}
          onResume={() => answerAutosaveDecision("resume")}
          onDiscard={() => answerAutosaveDecision("discard")}
          onClose={() => {
            // resume/discard 어느 쪽도 답하지 않는다 — answerAutosaveDecision을 부르면 useEditorBootstrap의
            // 대기 중인 결정이 "resume 아님"으로 풀리면서 clearAutosaveDraft가 초안을 지운다. 여기서는
            // 화면만 닫고 나가서 초안을 그대로 남긴다. bootstrap의 Promise는 컴포넌트가 언마운트되며 함께
            // 버려지므로 별도로 정리할 필요가 없다.
            setPendingAutosave(null);
            leaveEditor();
          }}
        />
      ) : null}
      <Dialog.Root open={Boolean(pendingBubbleCopy)} onOpenChange={(open) => { if (!open) setPendingBubbleCopy(null); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[110] bg-slate-950/40 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-[111] w-[calc(100vw-32px)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-[24px] border border-[#dbe3ed] bg-white p-5 shadow-[0_24px_72px_rgba(15,23,42,0.24)] outline-none">
            <Dialog.Title className="text-lg font-black text-[#0f172a]">말풍선 설정을 덮어쓸까요?</Dialog.Title>
            <Dialog.Description className="mt-2 text-sm font-semibold leading-6 text-[#64748b]">
              {pendingBubbleCopy ? <><strong className="font-black text-[#334155]">{pendingBubbleCopy.targetSlot.label}</strong>에 선택한 말풍선 이미지와 조절값을 적용합니다. 기존 설정은 바뀝니다.</> : null}
            </Dialog.Description>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <Dialog.Close asChild><button type="button" className="min-h-11 rounded-xl border border-[#d1d5db] bg-white px-3 text-sm font-black text-[#475569] transition hover:bg-[#f8fafc]">취소</button></Dialog.Close>
              <button type="button" className="min-h-11 rounded-xl bg-[#0f172a] px-3 text-sm font-black text-white transition hover:bg-[#1e293b]" onClick={() => { if (!pendingBubbleCopy) return; const copy = pendingBubbleCopy; setPendingBubbleCopy(null); void copyBubbleToPair(copy.sourceSlot, copy.targetSlot); }}>적용하기</button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      {saveDialogOpen ? (
        <SaveTemplateDialog
          activeUserTemplate={activeUserTemplate}
          isSaving={isSavingTemplate}
          mode={saveMode}
          name={saveName}
          onClose={() => {
            if (!isSavingTemplate) setSaveDialogOpen(false);
          }}
          onModeChange={setSaveMode}
          onNameChange={setSaveName}
          onSubmit={() => {
            if (!blockWhileMaterializationPending()) void saveCurrentTemplate();
          }}
        />
      ) : null}
      {inAppExportGateOpen && inAppBrowser ? (
        <InAppBrowserExportGate
          browser={inAppBrowser}
          currentUrl={typeof window === "undefined" ? "" : window.location.href}
          onClose={() => setInAppExportGateOpen(false)}
          onContinue={() => {
            inAppExportAcknowledgedRef.current = true;
            setInAppExportGateOpen(false);
            void openExportDialog();
          }}
        />
      ) : null}
      {exportDialogOpen ? (
        <ExportDialog
          isExporting={isExporting}
          isExportQueued={isExportQueued}
          isPreparingExport={isPreparingExport}
          downloadResult={exportDownloadResult}
          preparationError={exportPreparationError}
          platform={platform}
          exportMode={exportMode}
          exportName={exportName}
          progressStep={exportProgressStep}
          elapsedSeconds={exportElapsedSeconds}
          accountState={accountState}
          isAccountLoading={isAccountLoading}
          isCancellingExport={isCancellingExport}
          onClose={() => {
            if (!isExporting || isExportQueued) {
              setExportDialogOpen(false);
            }
          }}
          onModeChange={setExportMode}
          onNameChange={(value) => {
            setExportName(value);
          }}
          onLogin={() => void persistRecoveryThenNavigate("login_required", "login", { exportMode, name: exportName })}
          onBuyCredits={() => {
            trackAnalyticsEvent("export_blocked_insufficient_credits", { platform, export_mode: exportMode, credits_remaining: accountState?.credits ?? 0 });
            void persistRecoveryThenNavigate("insufficient_credits", "credits", { exportMode, name: exportName });
          }}
          onRetryPreparation={() => {
            if (!blockWhileMaterializationPending()) void openExportDialog();
          }}
          onSubmit={() => {
            if (!blockWhileMaterializationPending()) void submitExport();
          }}
          onCancelExport={() => void cancelExport()}
        />
      ) : null}
      {isAdminMode && systemSaveDialogOpen ? (
        <SystemTemplateSaveDialog
          isSaving={isSavingSystemTemplate}
          title={systemTitle}
          description={systemDescription}
          tags={systemTags}
          status={systemStatus}
          visibility={systemVisibility}
          pricingType={systemPricingType}
          priceAmount={systemPriceAmount}
          creditCost={systemCreditCost}
          roleChanges={roleChanges}
          onConfirmRoleChanges={resolveRoleChanges}
          onClose={() => {
            if (!isSavingSystemTemplate) setSystemSaveDialogOpen(false);
          }}
          onTitleChange={setSystemTitle}
          onDescriptionChange={setSystemDescription}
          onTagsChange={setSystemTags}
          onStatusChange={setSystemStatus}
          onVisibilityChange={setSystemVisibility}
          onPricingTypeChange={setSystemPricingType}
          onPriceAmountChange={setSystemPriceAmount}
          onCreditCostChange={setSystemCreditCost}
          onSubmit={() => {
            if (!blockWhileMaterializationPending()) void saveSystemTemplate();
          }}
        />
      ) : null}
      {exitConfirmOpen ? (
        <ExitConfirmDialog
          hasUnsavedChanges={hasUnsavedChanges}
          isExporting={exportExitGuardActive}
          isSaving={exitSaveState === "saving"}
          saveFailed={exitSaveState === "error"}
          onCancel={cancelExit}
          onConfirm={() => void confirmExit()}
          onDiscard={navigateAfterExit}
        />
      ) : null}

      {initialLoadState.status === "loading" ? (
        <InitialTemplateLoadingPanel
          message={initialLoadState.message ?? "템플릿을 불러오는 중입니다."}
          detail={initialLoadState.detail}
          current={initialLoadState.current}
          total={initialLoadState.total}
        />
      ) : null}
      {initialLoadState.status === "error" ? <InitialTemplateErrorPanel message={initialLoadState.message ?? "템플릿을 불러오지 못했습니다."} onStartDefault={startDefaultTemplate} /> : null}

      {/*
        `/template`에서만 안내하면 정작 편집을 시작한 뒤에는 경고가 사라진다. 브라우저를 옮기는 순간
        편집 내용이 따라가지 않으므로, 편집을 시작하기 전에 알수록 손해가 작다. `/template`에서 닫았으면
        그 컴포넌트의 보관 기간 동안은 여기서도 다시 뜨지 않는다 — 다운로드 시점은 게이트가 따로 막는다.
      */}
      <InAppBrowserNotice ready={initialLoadState.status === "ready"} hasRecentWork />


      {initialLoadState.status === "ready" ? (
        <div data-editor-entry className={viewportMode === "mobile" ? "flex h-[calc(100dvh-1.5rem)] min-h-0 min-w-0 w-full flex-col overflow-hidden" : "grid h-[calc(100dvh-1.5rem)] min-h-full min-w-0 w-full grid-rows-[auto_1fr] gap-3 md:h-[calc(100dvh-2rem)] md:gap-4 lg:h-full lg:grid-rows-[auto_minmax(0,1fr)]"}>
          {viewportMode === "desktop" ? (
            <header className="flex min-w-0 w-full items-center justify-between gap-tt-2 py-0 lg:pl-3">
              <div className="flex items-center min-w-0 gap-2 justify-self-start md:gap-4">
                <button
                  type="button"
                  onClick={requestExit}
                  aria-label="편집 종료"
                  className="tt-press grid h-10 w-10 shrink-0 place-items-center rounded-tt-control border border-tt-line bg-tt-surface-faint text-xl font-bold leading-none text-tt-ink transition hover:bg-tt-surface"
                >
                  &larr;
                </button>
                <h1 className="truncate text-lg font-semibold tracking-[-0.02em] text-tt-ink md:text-[22px]"><InlineProjectName value={displayTemplateName} onSave={renameProject} /></h1>
                {!showPlatformToggle ? (
                  <div className="hidden shrink-0 rounded-full border border-tt-line bg-tt-surface-faint px-2.5 py-1 text-[11px] font-semibold text-tt-ink-soft md:block">
                    {platform === "android" ? "Android" : "iOS"}
                  </div>
                ) : null}
                {!isAdminMode ? <AutosaveStatusBadge status={autosaveStatus} savedAt={autosaveSavedAt} className="hidden shrink-0 !text-tt-ink-soft md:inline-flex" /> : null}
              </div>

              <div className="relative flex h-10 min-w-0 flex-1 items-center justify-center px-2">
                <div className="pointer-events-none absolute top-1/2 z-[90] w-[min(100%,460px)] -translate-y-1/2"><AnimatePresence>{notice ? <HeaderNotice key="notice" notice={notice} onDismiss={dismissNotice} /> : null}</AnimatePresence></div>
                {!notice && aiJob.progress.state !== "idle" && aiJob.progress.state !== "cancelled" && aiJob.progress.text ? (
                  <span className="tt-header-generation" role="status" aria-live="polite">
                    <span className="tt-header-generation-text truncate">{aiJob.progress.text}</span>
                    {aiJob.progress.busy ? (
                      <span className="tt-header-generation-track" role="progressbar" aria-label={aiJob.progress.text}>
                        <span className="tt-header-generation-bar" />
                      </span>
                    ) : null}
                  </span>
                ) : null}
              </div>

              <div className="flex max-w-full min-w-0 items-center justify-end gap-2">
                <div className="absolute right-[calc(clamp(320px,30vw,460px)/2)] translate-x-1/2"><PasscodeModeControls visible={activeSection === "passcode" && platform === "android"} mode={passcodeMode} onChange={setPasscodeMode} platformControl={showPlatformToggle ? platformToggle("default") : undefined} /></div>
                <Tooltip.Provider delayDuration={260}>
                  {isAdminMode ? (
                    <HeaderIconButton label="시스템 템플릿으로 저장" onClick={openSystemSaveDialog} busy={isSavingSystemTemplate} />
                  ) : (
                    <>
                      <HeaderIconButton label="내 템플릿으로 저장" onClick={openSaveDialog} busy={isSavingTemplate} />
                      <HeaderIconButton label="다운로드" onClick={() => requestExport()} busy={isPreparingExport || isExporting} primary />
                    </>
                  )}
                </Tooltip.Provider>
              </div>
            </header>
          ) : null}

          {viewportMode === "mobile" ? (
            <div className="flex flex-col h-full min-h-0 overflow-hidden">
              <MobileEditActionBar
                visible={!mobileSheetRaised}
                isAdminMode={isAdminMode}
                isSaving={isAdminMode ? isSavingSystemTemplate : isSavingTemplate}
                isExporting={isExporting}
                isPreparingExport={isPreparingExport}
                templateName={displayTemplateName}
                onNameChange={renameProject}
                autosaveStatus={autosaveStatus}
                autosaveSavedAt={autosaveSavedAt}
                platformControl={showPlatformToggle ? platformToggle("touch") : undefined}
                aiControl={showAiEntry ? { onOpen: () => { setAiPreview(null); setMobileSheetMode((current) => current === "ai" && mobileSheetRaised ? "edit" : "ai"); setMobileSheetSnap("half"); }, busy: aiJob.progress.busy, ready: aiJob.progress.hasUnreadReady, resultKey: readyResultKey, open: mobileSheetMode === "ai" && mobileSheetRaised } : undefined}
                onBack={requestExit}
                onSave={isAdminMode ? openSystemSaveDialog : openSaveDialog}
                onExport={() => requestExport()}
              />
              <div
                className="relative flex-1 min-h-0 overflow-hidden"
                style={{
                  paddingBottom: mobilePreviewClearance,
                  transition: mobileSheetLiveHeight != null ? "none" : "padding-bottom var(--tt-time-panel-enter) var(--tt-ease-layout)",
                }}
              >
                {showAiSettings && roleDraftEnabled && aiJob.progress.state !== "idle" && aiJob.progress.state !== "cancelled" && aiJob.progress.text ? <div className="pointer-events-none absolute inset-x-16 top-1 z-10 text-center" aria-live="polite"><span className="tt-header-generation-text truncate">{aiJob.progress.text}</span>{aiJob.progress.busy ? <span className="tt-header-generation-track" role="progressbar" aria-label={aiJob.progress.text}><span className="tt-header-generation-bar" /></span> : null}</div> : null}
                <MobileScaledPreview section={activeSection} framed placement={mobileSheetSnap === "collapsed" ? "center" : "raised"} isResizing={mobileSheetLiveHeight != null}>
                  <ProjectPreviewPanel hintSuppressed={Boolean(readyResultKey)} {...previewProps} deviceFrame className="w-full h-full" />
                </MobileScaledPreview>
                {activeSection === "passcode" && platform === "android" ? <div className="absolute left-1 z-20" style={{ bottom: `calc(${mobilePreviewClearance} + 0.5rem)` }}><PasscodeModeControls mobile visible mode={passcodeMode} onChange={setPasscodeMode} /></div> : null}
                {mobileActionRailVisible ? (
                  <MobileEditActionRail
                    snap={mobileSheetSnap}
                    platformControl={showPlatformToggle ? platformToggle("touch") : undefined}
                    aiControl={showAiEntry ? { onOpen: () => { setAiPreview(null); setMobileSheetMode((current) => current === "ai" && mobileSheetRaised ? "edit" : "ai"); setMobileSheetSnap("half"); }, busy: aiJob.progress.busy, ready: aiJob.progress.hasUnreadReady, resultKey: readyResultKey, open: mobileSheetMode === "ai" && mobileSheetRaised } : undefined}
                    isAdminMode={isAdminMode}
                    isSaving={isAdminMode ? isSavingSystemTemplate : isSavingTemplate}
                    isExporting={isExporting}
                    isPreparingExport={isPreparingExport}
                    autosaveStatus={autosaveStatus}
                    autosaveSavedAt={autosaveSavedAt}
                    onBack={requestExit}
                    onSave={isAdminMode ? openSystemSaveDialog : openSaveDialog}
                    onExport={() => requestExport()}
                  />
                ) : null}
              </div>
              <MobileEditSheet
                snap={mobileSheetSnap}
                aiMode={mobileSheetMode === "ai"}
                onSnapChange={setMobileSheetSnap}
                onLiveHeightChange={setMobileSheetLiveHeight}
                ariaLabel={selectedSlot ? `${selectedSlot.label} 편집 패널` : "요소 편집 패널"}
              >
                {showAiEntry ? <div className={mobileSheetMode === "ai" && mobileSheetSnap !== "collapsed" ? "flex min-h-0 flex-1 flex-col" : "hidden"} inert={mobileSheetMode !== "ai" || mobileSheetSnap === "collapsed"} onFocusCapture={(event) => { if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) { setMobileSheetSnap("full"); event.target.scrollIntoView?.({ block: "nearest" }); } }}>
                  <MobileAiSheetContent>
                    {isSignedIn ? <AiSidePanel analyticsVisible={aiPanelVisible} canResetAiRole={aiResultApply.canResetAiRole} onResetAiRole={aiResultApply.resetAiRole} initialQuality={initialAiQuality} presentation="mobile" onPromptSubmit={() => { (document.activeElement as HTMLElement | null)?.blur(); setMobileSheetSnap("half"); }} onDirectEdit={() => { setAiPreview(null); setMobileSheetMode("edit"); }} aiProject={aiProject} currentRoleDraft={roleDraft} selectedSlot={selectedSlotId ? selectedSlot : undefined} platform={platform} templateId={templateId} onPreviewRevision={setAiPreview} onApplyEngineRevision={aiResultApply.applyEngineRevision} onSelectBackground={aiResultApply.selectBackground} aiJob={aiJob} applying={aiResultApply.applying} canUndoAiApply={aiResultApply.canUndoAiApply} bubbleFallback={aiResultApply.bubbleFallback} lastSummary={aiResultApply.lastSummary} onApplyEngineResult={aiResultApply.applyEngineResult} onRetryBubbleCompose={aiResultApply.retryBubbleCompose} onUndoAiApply={aiResultApply.undoAiApply} /> : <div className="p-5 text-sm"><p>AI 기능을 사용하려면 로그인이 필요해요.</p><button type="button" className="mt-4 min-h-11 rounded-xl bg-tt-ink px-4 font-bold text-tt-surface" onClick={() => void persistRecoveryThenNavigate("login_required", "login", { exportMode, name: exportName }, "ai")}>로그인</button></div>}
                  </MobileAiSheetContent>
                </div> : null}
                {mobileSheetMode === "edit" ? <>
                <div className="shrink-0">
                  <MobileSectionNav
                    activeSection={activeSection}
                    slots={authoringSlots}
                    onSelectSection={selectSection}
                    localReview={
                      showLocalReview
                        ? {
                            active: localReviewOpen,
                            onSelect: () => {
                              setLocalReviewOpen(true);
                              setMobileSheetSnap((current) => (current === "collapsed" ? "half" : current));
                            },
                          }
                        : undefined
                    }
                  />
                </div>
                {mobileSheetSnap !== "collapsed" ? (
                  <div className="min-h-0 flex-1 overflow-y-auto pr-1 [scrollbar-color:#cbd5e1_transparent] [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#cbd5e1]">
                    {showLocalReview && localReviewOpen && localReviewReport ? (
                      <LocalReviewPanel
                        report={localReviewReport}
                        aiSummary={aiResultApply.lastSummary}
                        lastAiJobId={lastAiJobId}
                        previewSection={previewSection}
                        onPreviewSection={setPreviewSection}
                        onGoToSlot={selectPreviewSlot}
                      />
                    ) : (
                    <div className="grid gap-3 pb-2">
                      <MobileGroupSlotList
                        groups={groups}
                        activeGroup={activeGroup}
                        onSelectGroup={selectGroup}
                        slots={visibleSlots}
                        compatibilitySlots={visibleCompatibilitySlots}
                        allSlots={slots}
                        selectedSlotId={selectedSlot?.id}
                        uploads={uploads}
                        colors={colors}
                        selections={candidateSelections}
                        templateId={templateId}
                        template={activeTemplate}
                        adminAssets={adminAssetsWithPreview}
                        contrastWarnings={contrastWarnings}
                        hideSlotPicker={mobileUsesSourceToggle}
                        onSelectSlot={requestMobileSlotChange}
                      />
                      {selectedSlot ? (
                        <div className="border-t border-tt-line py-3">{mobileEditPanel}</div>
                      ) : null}
                    </div>
                    )}
                  </div>
                ) : (
                  <div className="sr-only" aria-live="polite">
                    편집 패널이 섹션 선택 상태로 접혔습니다.
                  </div>
                )}
                </> : null}
              </MobileEditSheet>
            </div>
          ) : viewportMode === "pending" ? (
            <div className="min-h-0" />
          ) : (
            // 섹션레일,편집창,프리뷰
            <section className="grid min-h-0 min-w-0 w-full grid-cols-1 content-start gap-tt-4 lg:grid-cols-[auto_minmax(360px,1fr)_clamp(320px,30vw,460px)] lg:grid-rows-1">
              <div className="order-1 h-full min-w-0 lg:order-none">
                <ProjectSectionRail
                  activeSection={activeSection}
                  slots={authoringSlots}
                  onSelectSection={selectSection}
                  localReview={showLocalReview ? { active: localReviewOpen, onSelect: () => setLocalReviewOpen(true) } : undefined}
                  drawerBadge={{ busy: aiJob.progress.busy, ready: aiJob.progress.hasUnreadReady, resultKey: readyResultKey }}
                  onDrawerOpenChange={setSidePanelOpen}
                  openRequest={drawerOpenRequest}
                  drawerContent={
                    drawerContent ??
                    (showAiEntry ? (
                      isSignedIn ? <AiSidePanel analyticsVisible={aiPanelVisible} canResetAiRole={aiResultApply.canResetAiRole} onResetAiRole={aiResultApply.resetAiRole} initialQuality={initialAiQuality}
                        aiProject={aiProject}
                        currentRoleDraft={roleDraft}
                        selectedSlot={selectedSlotId ? selectedSlot : undefined}
                        platform={platform}
                        templateId={templateId}
                        onPreviewRevision={setAiPreview}
                        onApplyEngineRevision={aiResultApply.applyEngineRevision}
                        onSelectBackground={aiResultApply.selectBackground}
                        aiJob={aiJob}
                        applying={aiResultApply.applying}
                        canUndoAiApply={aiResultApply.canUndoAiApply}
                        bubbleFallback={aiResultApply.bubbleFallback}
                        lastSummary={aiResultApply.lastSummary}
                        onApplyEngineResult={aiResultApply.applyEngineResult}
                        onRetryBubbleCompose={aiResultApply.retryBubbleCompose}
                        onUndoAiApply={aiResultApply.undoAiApply}
                      /> : <div className="p-5 text-sm"><p>AI 기능을 사용하려면 로그인이 필요해요.</p><button type="button" className="mt-4 min-h-11 rounded-xl bg-tt-ink px-4 font-bold text-tt-surface" onClick={() => void persistRecoveryThenNavigate("login_required", "login", { exportMode, name: exportName }, "ai")}>로그인</button></div>
                    ) : undefined)
                  }
                  devPreview={process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_DEV_ADMIN_PREVIEW === "1"}
                  onOpenSettings={showAiSettings ? () => setAiSettingsOpen(true) : undefined}
                />
              </div>

              {showLocalReview && localReviewOpen && localReviewReport ? (
                <section className="order-3 grid min-h-0 min-w-0 overflow-hidden lg:order-none">
                  <LocalReviewPanel
                    report={localReviewReport}
                    aiSummary={aiResultApply.lastSummary}
                    lastAiJobId={lastAiJobId}
                    previewSection={previewSection}
                    onPreviewSection={setPreviewSection}
                    onGoToSlot={selectPreviewSlot}
                  />
                </section>
              ) : (
              <section className="order-3 grid min-h-0 min-w-0 grid-cols-1 gap-tt-3 overflow-hidden md:grid-cols-[minmax(150px,224px)_minmax(0,1fr)] md:gap-tt-3 lg:order-none xl:grid-cols-[minmax(150px,224px)_minmax(0,1fr)]">
                <ProjectGroupRail
                  groups={groups}
                  activeGroup={activeGroup}
                  onSelectGroup={selectGroup}
                  slots={visibleSlots}
                  compatibilitySlots={visibleCompatibilitySlots}
                  allSlots={slots}
                  selectedSlotId={selectedSlot?.id}
                  uploads={uploads}
                  colors={colors}
                  selections={candidateSelections}
                  templateId={templateId}
                  template={activeTemplate}
                  contrastWarnings={contrastWarnings}
                  onSelectSlot={(slot) => {
                    focusSlot(slot.id);
                    setPreviewSection(isSlotVisibleInSection(slot, activeSection) ? activeSection : slot.section);
                    revealSlot(slot);
                    setMobileEditSheetOpen(true);
                  }}
                />

                <button
                  ref={mobileEditTriggerButtonRef}
                  type="button"
                  className="inline-flex min-h-11 items-center justify-between gap-3 rounded-2xl border border-tt-line-strong bg-tt-surface-quiet px-4 text-left text-sm font-bold text-tt-link shadow-sm lg:hidden"
                  onClick={() => setMobileEditSheetOpen(true)}
                >
                  <span className="min-w-0 truncate">{selectedSlot ? `${selectedSlot.label} 편집` : "선택한 요소 편집"}</span>
                  <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-[11px] font-black">열기</span>
                </button>

                {mobileEditSheetOpen ? (
                  <button
                    type="button"
                    className="fixed inset-0 z-40 bg-slate-950/35 backdrop-blur-[1px] lg:hidden"
                    aria-label="편집 패널 닫기"
                    onClick={() => setMobileEditSheetOpen(false)}
                  />
                ) : null}

                <div
                  ref={mobileEditSheetRef}
                  role={mobileEditSheetOpen ? "dialog" : undefined}
                  aria-modal={mobileEditSheetOpen ? "true" : undefined}
                  aria-label={selectedSlot ? `${selectedSlot.label} 편집 패널` : "요소 편집 패널"}
                  className={`${mobileEditSheetOpen ? "fixed inset-x-3 bottom-3 z-50 grid max-h-[82dvh] grid-rows-[auto_minmax(0,1fr)] overflow-hidden rounded-[28px] border border-[#dbe3ed] bg-white p-3 shadow-[0_28px_80px_rgba(15,23,42,0.28)]" : "hidden"} min-h-0 min-w-0 lg:static lg:z-auto lg:grid lg:h-full lg:max-h-full lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none`}
                >
                  <div className="mb-2 grid gap-2 rounded-2xl bg-[#f8fafc] px-3 py-2 lg:hidden">
                    <span className="mx-auto h-1 w-10 rounded-full bg-[#cbd5e1]" aria-hidden="true" />
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[11px] font-black uppercase tracking-[0.12em] text-tt-link">Quick edit</p>
                        <strong className="block truncate text-sm font-black text-[#0f172a]">{selectedSlot?.label ?? "선택한 요소"}</strong>
                        <span className="mt-0.5 block truncate text-[11px] font-bold text-[#64748b]">
                          {sectionLabels[activeSection]} · {groupLabels[activeGroup] ?? activeGroup}
                          {selectedSlot?.fileName ? ` · ${selectedSlot.fileName}` : ""}
                        </span>
                      </div>
                      <button
                        ref={mobileEditCloseButtonRef}
                        type="button"
                        className="grid size-9 shrink-0 place-items-center rounded-full border border-[#e5e7eb] bg-white text-[#475569] transition hover:bg-[#f8fafc] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring"
                        aria-label="편집 패널 닫기"
                        onClick={() => setMobileEditSheetOpen(false)}
                      >
                        <X size={17} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <div className="min-h-0 overflow-y-auto pr-1 [scrollbar-color:#cbd5e1_transparent] [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#cbd5e1] lg:h-full lg:rounded-xl lg:bg-tt-surface lg:p-4 lg:ring-1 lg:ring-inset lg:ring-tt-line">
                    {quickEditPanel}
                  </div>
                </div>
              </section>
              )}

              {/* 프리뷰섹션 */}
              <div className="order-2 grid min-h-0 min-w-0 place-items-center py-2 [container-type:size] lg:order-none">
                <div className="flex max-h-full w-[min(46.154cqh,calc(100%-28px))] min-w-0 flex-col items-center gap-2">
              <ProjectPreviewPanel hintSuppressed={Boolean(readyResultKey)}
                {...previewProps}
                deviceFrame
                className="aspect-[1080/2340] w-full"
              />
                </div>
              </div>
            </section>
          )}
        </div>
      ) : null}
      {showAiSettings ? <AiSettingsModal open={aiSettingsOpen} onClose={() => setAiSettingsOpen(false)} /> : null}
    </main>
  );
}


// flipX(boolean)까지 같은 helper로 복사하므로 원시값도 받는다. 복제는 객체일 때만 의미가 있다.
function copyBubbleEditValue<T>(current: Partial<Record<string, T>>, sourceSlotId: string, targetSlotId: string) {
  const next = { ...current };
  const value = current[sourceSlotId];
  if (value === undefined) {
    delete next[targetSlotId];
  } else {
    next[targetSlotId] = typeof value === "object" && value !== null && typeof structuredClone === "function" ? structuredClone(value) : value;
  }
  return next;
}

function bubbleVariantFromRole(role: ThemeResourceRole): BubbleBuilderVariant | null {
  if (role === "bubble_me_1" || role === "bubble_you_1") return "first";
  if (role === "bubble_me_2" || role === "bubble_you_2") return "group";
  return null;
}

function getBubbleDesign(designs: BubbleDesigns, role: ThemeResourceRole, legacySide: BubbleBuilderSide): BubbleFamilyDesignSpec | undefined {
  return designs[role] ?? (designs as Record<string, BubbleFamilyDesignSpec | undefined>)[legacySide];
}

function getFocusableElements(container: HTMLElement | null) {
  if (!container) return [];
  return Array.from(
    container.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ).filter((element) => !element.hasAttribute("disabled") && element.getAttribute("aria-hidden") !== "true" && element.offsetParent !== null);
}

function slotEditFromRole(
  role: ThemeResourceRole,
  slots: ThemeAssetSlot[],
  bubbleGeometry: Partial<Record<string, BubbleGeometry>>,
  bubbleMarkers: Partial<Record<string, Markers>>,
  bubbleInsets: Partial<Record<string, Insets>>,
  bubbleStretch: Partial<Record<string, StretchPoint>>,
  bubbleFlipX: Partial<Record<string, boolean>>,
): BubbleEditState | undefined {
  const slot = slots.find((item) => item.role === role);
  if (!slot) return undefined;

  const next = {
    geometry: bubbleGeometry[slot.id],
    markers: bubbleMarkers[slot.id],
    insets: bubbleInsets[slot.id],
    stretch: bubbleStretch[slot.id],
    flipX: bubbleFlipX[slot.id],
  };

  // 반전만 있고 좌표 편집이 없는 슬롯도 편집 상태다. flipX를 빼면 하류가 반전을 못 본다.
  return next.geometry || next.markers || next.insets || next.stretch || next.flipX ? next : undefined;
}

function omitBubbleEditValue<T>(values: Partial<Record<string, T>>, slotId: string) {
  if (!(slotId in values)) return values;
  const next = { ...values };
  delete next[slotId];
  return next;
}

function HeaderIconButton({ label, onClick, busy, primary = false }: { label: string; onClick: () => void; busy: boolean; primary?: boolean }) {
  const Icon = busy ? LoaderCircle : primary ? Download : Save;
  const accessibleLabel = busy ? (primary ? "다운로드 준비 중" : label === "시스템 템플릿으로 저장" ? "시스템 템플릿 저장 중" : "저장 중") : label;
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <button type="button" aria-label={accessibleLabel} aria-busy={busy} onClick={onClick} disabled={busy} className={`tt-press grid size-10 shrink-0 place-items-center rounded-full transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring disabled:cursor-wait disabled:opacity-60 ${primary ? "bg-tt-ink text-tt-surface hover:bg-tt-ink-soft" : "border border-tt-line-strong bg-tt-surface text-tt-ink-soft hover:bg-tt-surface-faint"}`}>
          <Icon size={18} aria-hidden="true" className={busy ? "animate-spin motion-reduce:animate-none" : undefined} />
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content side="bottom" sideOffset={8} className="radix-tooltip-content z-[80] rounded-lg border border-tt-line bg-tt-surface px-3 py-2 text-xs font-semibold text-tt-ink shadow-lg">{accessibleLabel}</Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
