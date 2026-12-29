"use client";
import { useAppChannel } from "@/components/runtime/AppChannelProvider";
import { captureBaseline, userModifiedRoles } from "@/lib/theme/engineResult/aiProject";
import { BubbleBodyStylePanel } from "./BubbleBodyStylePanel";
import { canRecolorBubbles, getChangedRecolorRoles, recolorBubbles, recolorRoles } from "@/lib/theme/engineResult/compose/dom/recolorBubbles";
import { isBubbleBodyRole, type BubbleBodyRole, type BubbleBodyStyleMap } from "@/lib/theme/engineResult/compose/bodyStyle";
import { projectDraftToPlatform } from "@/lib/theme/role/projection";

import { openAiBubbleEditor } from "./aiBubbleEdit";

import { saveLastPlatform } from "@/components/project/lastPlatform";
import { bubbleVariantFromRole } from "@/components/project/slotRoles";
import { getSlotCapabilities } from "@/components/project/slotCapabilities";
import { buildSlotEditorProps } from "@/components/project/slot-editor/buildSlotEditorProps";
import { UploadPreviewUrlsProvider } from "@/components/project/slot-editor/UploadPreviewUrlsContext";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { AnimatePresence } from "motion/react";
import InAppBrowserNotice from "@/components/common/InAppBrowserNotice";
import { useExitFullscreenOnLeave } from "@/components/project/MobileFullscreenButton";
import { detectInAppBrowser, type InAppBrowser } from "@/lib/browser/inAppBrowser";
import { InitialTemplateErrorPanel, InitialTemplateLoadingPanel } from "@/components/project/dialogs/InitialTemplatePanels";
import { createEditorSignature, createRoleEditorSignature } from "@/components/project/draftSignature";
import { persistEditorSession } from "@/components/project/editorSession";
import { clearTemplateStart, templateStartAnalytics } from "@/components/project/templateStartUrl";
import { isSameStartScene } from "@/components/project/startScreenNavigation";
import { arrivePhoneTransition, cancelPhoneTransition, handlePhoneTransitionUnsettled } from "@/components/template/phoneTransition";
import type { ActiveSystemTemplate, ActiveUserTemplate, EditorRestoredState, InitialLoadState } from "@/components/project/editorTypes";
import { HeaderNotice } from "@/components/project/HeaderNotice";
import { getBubbleDesign } from "@/components/project/projectImporterHelpers";
import { MobileQuickEditPanel } from "@/components/project/MobileQuickEditPanel";
import { ProjectQuickEditPanel } from "@/components/project/ProjectQuickEditPanel";
import { mobileSheetHeight, type MobileSheetSnap } from "@/components/project/MobileEditSheet";
import { PlatformToggle } from "@/components/project/PlatformToggle";
import { EditorDesktopLayout } from "@/components/project/layout/EditorDesktopLayout";
import { EditorDialogs } from "@/components/project/layout/EditorDialogs";
import { EditorMobileLayout } from "@/components/project/layout/EditorMobileLayout";
import { editorTabLockScreen } from "@/components/project/layout/EditorTabLockScreen";
import { buildAiBindings } from "@/components/project/layout/buildAiBindings";
import type { EditorHeaderBindings, EditorListBindings } from "@/components/project/layout/editorLayoutTypes";
import { mobileSheetLiveVar } from "@/components/project/mobileSheetLiveVar";
import { buildLocalReviewReport } from "@/components/project/localReview";
import { bubbleSlotFromRole, type BubbleEditState } from "@/components/project/projectModel";
import { useAdminTemplateForm } from "@/components/project/hooks/useAdminTemplateForm";
import { useAiEditorBridge } from "@/components/project/hooks/useAiEditorBridge";
import { useAiHistoryResume } from "@/components/project/hooks/useAiHistoryResume";
import { useAiResultApply } from "@/components/project/hooks/useAiResultApply";
import { useAutoColorActions } from "@/components/project/hooks/useAutoColorActions";
import { removeDeniedSelections, useCatalogSelectionValidation, type DeniedSelection } from "@/components/project/hooks/useCatalogSelectionValidation";
import { getResolvedColor } from "@/lib/theme/project/state";
import { useDraftUndo } from "@/components/project/hooks/useDraftUndo";
import { useEditorHistory, useEditorHistoryShortcuts } from "@/components/project/hooks/useEditorHistory";
import { useLocalVariants } from "@/components/project/hooks/useLocalVariants";
import { useEditorBootstrap } from "@/components/project/hooks/useEditorBootstrap";
import { useEditorDebugHandle } from "@/components/project/hooks/useEditorDebugHandle";
import { useEditorExitGuard } from "@/components/project/hooks/useEditorExitGuard";
import { useEditorFeatureFlags } from "@/components/project/hooks/useEditorFeatureFlags";
import { useEditorNavigation } from "@/components/project/hooks/useEditorNavigation";
import { useEditorNotice } from "@/components/project/hooks/useEditorNotice";
import { useEditorReadyAnalytics } from "@/components/project/hooks/useEditorReadyAnalytics";
import type { PreviewReadySignal } from "@/components/project/hooks/usePreviewReady";
import { useEditorPreviewModel } from "@/components/project/hooks/useEditorPreviewModel";
import { useEditorSessionPersistence } from "@/components/project/hooks/useEditorSessionPersistence";
import { useInteractionAnalytics } from "@/components/project/hooks/useInteractionAnalytics";
import { platformSwitchMergeMessage } from "@/components/project/systemTemplateMergeNotice";
import { useLatestCallback } from "@/components/project/hooks/useLatestCallback";
import { useMaterializationTracker } from "@/components/project/hooks/useMaterializationTracker";
import { useProjectAssetUploads } from "@/components/project/hooks/useProjectAssetUploads";
import { useProjectAutoColors } from "@/components/project/hooks/useProjectAutoColors";
import { useRevisionColorNotice } from "@/components/project/hooks/useRevisionColorNotice";
import { useProjectExport } from "@/components/project/hooks/useProjectExport";
import { useRoleEditorState } from "@/components/project/hooks/useRoleEditorState";
import { useSelectedSlotHydration } from "@/components/project/hooks/useSelectedSlotHydration";
import { useSingleEditorTab } from "@/components/project/hooks/useSingleEditorTab";
import { useSlotMutations } from "@/components/project/hooks/useSlotMutations";
import { useTemplatePersistence } from "@/components/project/hooks/useTemplatePersistence";
import { useThemeDraft } from "@/components/project/hooks/useThemeDraft";
import { useUnsavedChangesWarning } from "@/components/project/hooks/useUnsavedChangesWarning";
import { usePreviewSelectionOutline } from "@/components/project/hooks/usePreviewSelectionOutline";
import { useUploadPreviewUrls } from "@/components/project/hooks/useUploadPreviewUrls";
import { useViewportMode } from "@/components/project/hooks/useViewportMode";
import { trackAnalyticsEvent } from "@/lib/analytics/ga4";
import { createInitialThemeDraft, getSystemVariantIdForPlatform, type ThemeDraft } from "@/lib/theme/project/draft";
import { getAdminCompatibilitySlots, getAuthoringSlots } from "@/lib/theme/project/authoringPolicy";
import { clearRecoveryDraft, type RecoveryExportOptions } from "@/lib/theme/project/recoveryDraft";
import type { DraftCommandContext } from "@/lib/theme/project/draftCommands";
import { createRoleDraftFromView } from "@/lib/theme/role/editorState";
import { isSystemTemplateSwitchEnabled } from "@/lib/theme/role/persistence";
import { getThemeSlots, getThemeTemplate, type ThemeStartPayload, type ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemePlatform, ThemeResourceRole } from "@/lib/theme/types";

const AiSettingsModal = dynamic(() => import("@/components/project/AiSettingsModal").then((module) => module.AiSettingsModal), { ssr: false, loading: () => null });

type ProjectImporterClientProps = {
  mode?: "user" | "admin";
  drawerContent?: ReactNode;
};

/** 첫 폰이 준비됐다. 측정용으로 기록하고(사용자 데이터는 담지 않는다) 갤러리에서 온 전환이 있으면 도착시킨다. */
const handlePreviewReady = ({ section, platform, frame, rect, failedImages }: PreviewReadySignal) => {
  performance.mark("tt-edit-preview-ready", { detail: { section, platform, failedImages, x: rect.x, y: rect.y, width: rect.width, height: rect.height } });
  arrivePhoneTransition(frame, (origin) => isSameStartScene(origin, { section, platform }));
};

export default function ProjectImporterClient({ mode = "user", drawerContent }: ProjectImporterClientProps) {
  const { isAndroidPlayApp } = useAppChannel();
  const isAdminMode = mode === "admin";
  const router = useRouter();
  const searchParams = useSearchParams();
  const resumeToken = searchParams.get("resume");
  const editorTabLockStatus = useSingleEditorTab(mode);
  const [templateId, setTemplateId] = useState<ThemeTemplateId>("basic");
  const [initialLoadState, setInitialLoadState] = useState<InitialLoadState>({ status: "idle" });
  const [platform, setPlatform] = useState<ThemePlatform>("android");
  const [passcodeMode, setPasscodeMode] = useState<"number" | "pattern">("number");
  const [sidePanelOpen, setSidePanelOpen] = useState(false);
  const [drawerOpenRequest, setDrawerOpenRequest] = useState(0);
  // 첫 마운트의 기본 선택(자동 색 연동 등)은 초안이 처음부터 들고 시작한다. 부트스트랩이 초안을 채우면 그 값으로 통째로 바뀐다.
  const { draft, ensureSystemTemplateUploadsHydrated, getDraft, hydratePreviewUploads, hydrateSystemTemplateUploads, replaceDraft, runCommand, setCandidateSelections, setColors, setRemoteUploadRefs, setUploads } = useThemeDraft(createInitialThemeDraft("android", "basic"));
  const { uploads, remoteUploadRefs, colors, candidateSelections, bubbleDesigns, bubbleDecorationSources } = draft;
  const [activeUserTemplate, setActiveUserTemplate] = useState<ActiveUserTemplate | null>(null);
  const [activeSystemTemplate, setActiveSystemTemplate] = useState<ActiveSystemTemplate | null>(null);
  const { notice, setNotice, announcement, announce, undoRef, clearAutoColorUndo, dismissNotice } = useEditorNotice(`${platform}|${templateId}|${activeSystemTemplate?.id ?? ""}|${activeUserTemplate?.id ?? ""}`);
  // 업로드 미리보기 blob URL은 여기서 한 번만 만들어 그룹 레일·편집 패널이 함께 쓴다.
  const uploadPreviewUrls = useUploadPreviewUrls(uploads);
  const applyDeniedCatalogSelections = useCallback((denied: DeniedSelection[], latest: ThemeDraft) => {
    // 응답 시점의 최신 초안으로 걷어낸다. 요청 시점 클로저의 uploads는 그 사이 바뀌었을 수 있다.
    const next = removeDeniedSelections(latest, denied);
    setRemoteUploadRefs(() => next.remoteUploadRefs);
    setUploads(() => next.uploads);
    setCandidateSelections(() => next.candidateSelections);
  }, [setUploads, setCandidateSelections, setRemoteUploadRefs]);
  const noticeDeniedCatalogSelections = useCallback(() => setNotice({ tone: "info", message: "현재 대상에 사용할 수 없는 추천 에셋을 해제했어요." }), [setNotice]);
  const [candidateOpen, setCandidateOpen] = useState(false);
  // 인앱 브라우저에서 다운로드를 누르면 빌드 전에 한 번 안내한다. 계속을 고르면 이 세션에서는 다시 묻지 않는다.
  const [inAppBrowser, setInAppBrowser] = useState<InAppBrowser | null>(null);
  const [inAppExportGateOpen, setInAppExportGateOpen] = useState(false);
  const inAppExportAcknowledgedRef = useRef(false);
  useExitFullscreenOnLeave();
  useEffect(() => {
    setInAppBrowser(detectInAppBrowser(navigator.userAgent));
  }, []);
  const [mobileSheetMode, setMobileSheetMode] = useState<"edit" | "ai">("edit");
  const [mobileSheetSnap, setMobileSheetSnap] = useState<MobileSheetSnap>("collapsed");
  const [mobileCandidateGridExpanded, setMobileCandidateGridExpanded] = useState(false);
  // 드래그 중 높이는 state가 아니라 프리뷰 컨테이너의 CSS 변수로 전달한다. 루트는 드래그 시작·끝에만 다시 그린다.
  const [mobileSheetDragging, setMobileSheetDragging] = useState(false);
  const mobilePreviewAreaRef = useRef<HTMLDivElement | null>(null);
  const [liveBubblePreview, setLiveBubblePreview] = useState<{ role: ThemeResourceRole; edit: BubbleEditState } | null>(null);
  const loadReady = initialLoadState.status === "ready";
  const revalidateCatalogSelections = useCatalogSelectionValidation({ enabled: !isAdminMode && loadReady, platform, uploads, getDraft, apply: applyDeniedCatalogSelections, onDenied: noticeDeniedCatalogSelections });
  const viewportMode = useViewportMode();
  const activeTemplate = getThemeTemplate(templateId);
  const slots = useMemo(() => getThemeSlots(platform), [platform]);
  // 기본 편집 surface는 일반·관리자 모드가 같다. 관리자는 필요한 경우에만 원본 호환 슬롯을 별도 접기 영역에서 연다.
  const authoringSlots = useMemo(() => getAuthoringSlots(slots, platform), [platform, slots]);
  const adminCompatibilitySlots = useMemo(() => (isAdminMode ? getAdminCompatibilitySlots(slots, platform) : []), [isAdminMode, platform, slots]);
  const nav = useEditorNavigation({
    slots,
    authoringSlots,
    adminCompatibilitySlots,
    viewportMode,
    setMobileSheetSnap,
    memoryResetKey: `${searchParams.toString()}|${templateId}|${mode}|${initialLoadState.status}|${activeUserTemplate?.id ?? ""}|${activeSystemTemplate?.id ?? ""}`,
  });
  const { activeSection, activeGroup, selectedSlotId, selectedSlot } = nav;
  const [systemTemplateBundleId, setSystemTemplateBundleId] = useState<string | null>(null);
  // 내 템플릿 작업이 시작된 시스템 템플릿(집계용 출처). systemTemplateBundleId와 섞지 않는다 — 그쪽은
  // 편집 중인 시스템 템플릿의 저장·직접 사용 export가 읽는다.
  const [sourceSystemTemplateBundleId, setSourceSystemTemplateBundleId] = useState<string | null>(null);
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [saveMode, setSaveMode] = useState<"overwrite" | "saveAs">("saveAs");
  const [saveName, setSaveName] = useState("");
  const adminForm = useAdminTemplateForm({ isAdminMode });
  const [bodyStyleOpen, setBodyStyleOpen] = useState(false);
  const [bodyStyleInitialRole, setBodyStyleInitialRole] = useState<BubbleBodyRole | undefined>(undefined);
  const [bubbleBuilderOpen, setBubbleBuilderOpen] = useState(false);
  const [previewOutline, setPreviewOutline] = usePreviewSelectionOutline();
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const { uploadRequestTrackerRef, hasPendingMaterialization, hasPendingMaterializationReads, invalidatePendingSlotUpload, handleBubbleDecorationReadPendingChange, trackPendingSlotRead, blockWhileMaterializationPending, runPlatformBound, isMaterializationPending, handlePlatformSwitchBlocked } = useMaterializationTracker({ setNotice });

  // 편집기 상태의 정본(RoleDraft)과 플랫폼 전환. 저장·내보내기 훅은 이 아래에 선언되어(서로 순환 의존) 진행 여부를 ref로 넘긴다.
  const { adminRoleAuthorityEnabled, roleDraftEnabled, isSignedIn, showLocalReview, showPlatformToggle, showAiEntry, showAiSettings } = useEditorFeatureFlags({ isAdminMode, activeSystemTemplate });
  const platformSwitchBusyRef = useRef(false);
  const exportOpenRef = useRef(false);
  const isPlatformSwitchBusy = useCallback((fromExport = false) => platformSwitchBusyRef.current || (!fromExport && exportOpenRef.current), []);
  const requestDrawerOpen = useCallback(() => setDrawerOpenRequest((count) => count + 1), []);
  const bridge = useAiEditorBridge({
    activeUserTemplateId: activeUserTemplate?.id,
    setNotice,
    platform,
    projectScope: `${templateId}|${activeUserTemplate?.id ?? ""}|${activeSystemTemplate?.id ?? ""}`,
    loadReady,
    enabled: showAiSettings && roleDraftEnabled,
    showAiSettings,
    roleDraftEnabled,
    viewportMode,
    sidePanelOpen,
    mobileSheetMode,
    mobileSheetSnap,
    setMobileSheetMode,
    setMobileSheetSnap,
    requestDrawerOpen,
  });
  const { aiProject, aiProjectRef, changeAiProject, aiPreview } = bridge;
  const { staged, beginRestore, cancelRestore } = bridge.aiJob;
  const [aiSettingsOpen, setAiSettingsOpen] = useState(false);
  const { setSelectedSlotId } = nav;
  const carriedNoticeRef = useRef<string | undefined>(undefined);
  const clearHistoryRef = useRef<() => void>(() => {});
  const handlePlatformSwitched = useCallback((next: ThemePlatform) => {
    // 슬롯 ID가 플랫폼마다 달라 이전 단계를 그대로 되돌릴 수 없다.
    clearHistoryRef.current();
    if (showPlatformToggle) saveLastPlatform(next);
    // 슬롯 ID·그룹이 플랫폼마다 다르므로 이전 플랫폼 기준 화면 상태를 정리한다.
    setSelectedSlotId(undefined);
    setLiveBubblePreview(null);
    setBubbleBuilderOpen(false);
    setCandidateOpen(false);
    // 같은 템플릿에서 오갈 때마다 되풀이하지 않는다.
    const carried = !isAdminMode && !activeUserTemplate && activeSystemTemplate && carriedNoticeRef.current !== activeSystemTemplate.id
      ? platformSwitchMergeMessage(activeSystemTemplate.roleMerge, next) : null;
    if (!carried) return;
    carriedNoticeRef.current = activeSystemTemplate?.id;
    setNotice({ tone: "info", message: carried });
  }, [activeSystemTemplate, activeUserTemplate, isAdminMode, setNotice, setSelectedSlotId, showPlatformToggle]);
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
  });
  // 저장·내보내기·AI 적용·말풍선 창이 열려 있으면 초안을 되돌리지 않는다. 판정 값은 아래에서 채워진다.
  const historyBlockedRef = useRef(false);
  const history = useEditorHistory({
    getDraft,
    replaceDraft,
    getRoleDraft,
    seedRoleDraft,
    getAiProject: () => aiProjectRef.current,
    changeAiProject,
    isBlocked: () => historyBlockedRef.current || isPlatformSwitchBusy() || isMaterializationPending(),
    onRestored: (direction) => {
      setLiveBubblePreview(null);
      clearAutoColorUndo();
      announce(direction === "undo" ? "되돌렸어요" : "다시 적용했어요");
    },
  });
  useEditorHistoryShortcuts(history.undo, history.redo);
  clearHistoryRef.current = history.clear;
  const runRecordedCommand: typeof runCommand = (command, ctx) => history.record(
    () => runCommand(command, ctx),
    command.type === "set-color" || command.type === "apply-theme-tone" ? `${command.type}:${command.slotId}` : undefined,
  );
  const runWithUndo = useDraftUndo({ getDraft, replaceDraft, setNotice, undoRef, clearAutoColorUndo, announce, onRestored: () => setLiveBubblePreview(null), history });
  useEditorDebugHandle({ platform, roleDraft, getRoleDraft, getSwitchBlock, switchPlatform, setColors });
  const { scheduleInteractionEvent, trackFirstValueReached } = useInteractionAnalytics();

  const [projectName, setProjectName] = useState<string | null>(null);
  const renameProject = (name: string) => {
    setProjectName(name);
    setActiveUserTemplate(current => current ? { ...current, name } : current);
    if (isAdminMode) adminForm.setSystemTitle(name);
  };
  const displayTemplateName = projectName ?? activeUserTemplate?.name ?? activeSystemTemplate?.title ?? activeTemplate.name;
  const session = useEditorSessionPersistence({
    mode,
    isAdminMode,
    loadReady,
    templateId,
    platform,
    templateName: displayTemplateName,
    activeUserTemplate,
    activeSystemTemplate,
    systemTemplateBundleId,
    sourceSystemTemplateBundleId,
    nav,
    draft,
    getDraft,
    roleDraft,
    systemTemplateMetadata: adminForm.metadata,
    systemTemplateMetadataInitializedRef: adminForm.initializedRef,
    aiProject,
    aiProjectRef,
    setNotice,
    blockWhileMaterializationPending,
  });
  const { analysis, previewProps } = useEditorPreviewModel({ activeTemplate, templateId, platform, slots, authoringSlots, adminCompatibilitySlots, draft, liveBubblePreview, aiPreview, nav, showPlatformToggle, passcodeMode, setPasscodeMode, showSelectionOutline: previewOutline });
  const autoColors = useProjectAutoColors({ historyRevision: history.revision, activeTemplate, analysis, candidateSelections, colors, platform, setCandidateSelections, setColors, slots, templateId, themeMode: draft.themeMode, colorSeeds: draft.colorSeeds, draftSnapshot: draft, getDraft, bubbleEdits: { geometry: draft.bubbleGeometry, markers: draft.bubbleMarkers, insets: draft.bubbleInsets, stretch: draft.bubbleStretch } });
  // 잠금화면도 함께 센다. 훅 안의 기록 effect는 이미 넷을 다 기다리는데 여기만 셋이면, 분석이
  // 끝나기 전에 벌크 버튼이 눌려 옛 값이 저장되고 곧바로 effect가 덮어쓴다.
  const autoColorPending = autoColors.mainPalettePending || autoColors.chatPalettePending || autoColors.bubblePalettePending || autoColors.passcodePalettePending;

  const candidateContextKey = selectedSlot ? getSlotCapabilities(selectedSlot, slots).candidateContextKey : undefined;
  useEffect(() => {
    setCandidateOpen(false);
  }, [candidateContextKey]);

  // 후보 보기 방식은 시트 높이와 독립적이다. 같은 말풍선 그룹 안에서는 슬롯을 바꿔도
  // 비교 흐름을 유지하고, 다른 화면/그룹으로 이동할 때만 간단히 보기로 되돌린다.
  useEffect(() => {
    setMobileCandidateGridExpanded(false);
  }, [activeGroup, activeSection]);

  const selectedBubbleSlot = selectedSlot ? bubbleSlotFromRole(selectedSlot.role) : null;
  const selectedBubbleVariant = selectedSlot ? bubbleVariantFromRole(selectedSlot.role) : null;
  const selectedBubbleDesign = selectedSlot && selectedBubbleSlot ? getBubbleDesign(bubbleDesigns, selectedSlot.role, selectedBubbleSlot) : undefined;
  const openBubbleBuilder = () => setBubbleBuilderOpen(true);
  const adminAssets = useProjectAssetUploads({ platform, selectedSlot, setNotice });
  const { adminAssetsWithPreview } = adminAssets;
  const persistence = useTemplatePersistence({
    getAiJobId: () => aiProjectRef.current?.jobId ?? activeUserTemplate?.aiJobId,
    getAiProject: () => aiProjectRef.current,
    activeSystemTemplate,
    activeUserTemplate,
    getDraft,
    ensureSystemTemplateUploadsHydrated,
    getRoleDraft,
    isAdminMode,
    mode,
    onTemplateSaved: () => { setProjectName(null); session.markDraftSaved(); },
    platform,
    saveMode,
    saveName,
    setActiveSystemTemplate,
    setActiveUserTemplate,
    setNotice,
    setSaveDialogOpen,
    setSystemSaveDialogOpen: adminForm.setSystemSaveDialogOpen,
    setSystemTemplateBundleId,
    setSourceSystemTemplateBundleId,
    sourceSystemTemplateBundleId,
    systemCreditCost: adminForm.systemCreditCost,
    systemDescription: adminForm.systemDescription,
    systemPriceAmount: adminForm.systemPriceAmount,
    systemPricingType: adminForm.systemPricingType,
    systemStatus: adminForm.systemStatus,
    systemTags: adminForm.systemTags,
    systemTemplateBundleId,
    systemTitle: adminForm.systemTitle,
    systemVisibility: adminForm.systemVisibility,
    templateId,
  });
  const exportFlow = useProjectExport({
    aiProvenance: aiProject ? { appliedRevision: aiProject.appliedRevision } : null,
    systemTemplateBundleId: activeSystemTemplate && !activeUserTemplate ? (systemTemplateBundleId ?? activeSystemTemplate.bundleId) : null,
    // 합쳐 연 시스템 템플릿은 활성 플랫폼의 variant를 출처로 기록한다(분석용). 합치지 않았으면 연 variant 그대로다.
    systemTemplateVariantId: activeUserTemplate ? null : getSystemVariantIdForPlatform(activeSystemTemplate, platform),
    // 내 템플릿 작업만 파생 출처를 보낸다. 직접 사용 경로와 한 export에 함께 실리지 않는다.
    sourceSystemTemplateBundleId: activeUserTemplate ? sourceSystemTemplateBundleId : null,
    activeTemplate,
    getDraft,
    displayTemplateName,
    ensureSystemTemplateUploadsHydrated,
    // 내보내기 결과물(APK·ktheme 등)로는 편집 상태를 되돌릴 수 없다. 사용자가 내 템플릿으로
    // 저장하지 않았다면 편집 원본은 여전히 저장되지 않은 상태이므로 자동 저장과 이탈 경고를 유지한다.
    // 복구 draft는 인증·충전 왕복 전용이라 목적을 다했으므로 여기서 정리한다.
    onExportCompleted: () => clearRecoveryDraft(mode),
    onCatalogAccessDenied: revalidateCatalogSelections,
    onUnauthenticated: (exportOptions) => session.persistRecoveryThenNavigate("login_required", "login", exportOptions),
    platform,
    setNotice,
    slots,
    templateId,
  });
  // AI 적용은 초안을 통째로 바꾼다. 그 전에 띄운 실행 취소가 새 초안에 옛 값을 섞지 않게 만료시킨다.
  const replaceDraftFromAi = useCallback((next: ThemeDraft) => { clearAutoColorUndo(); replaceDraft(next); }, [clearAutoColorUndo, replaceDraft]);
  const onRevisionApplied = useRevisionColorNotice({ platform, templateId, template: activeTemplate, slots, draft, getDraft, replaceDraft, runWithUndo, setNotice, scope: `${activeUserTemplate?.id ?? ""}|${activeSystemTemplate?.id ?? ""}` });
  const aiResultApply = useAiResultApply({
    staged,
    aiProject,
    onAiProjectChange: changeAiProject,
    onRevisionApplied,
    beginHistory: history.begin,
    roleDraftEnabled,
    platform,
    templateId,
    activeTemplateKey: `${activeUserTemplate?.id ?? ""}|${activeSystemTemplate?.id ?? ""}`,
    isBusy: isPlatformSwitchBusy,
    getRoleDraft,
    seedRoleDraft,
    replaceDraft: replaceDraftFromAi,
    flushAutosave: session.flushAutosave,
  });
  // AI 이력으로 시작하면 결과를 적용할 때까지 로딩 화면을 유지한다. 먼저 열면 다른 테마가 잠깐 보인다.
  const [aiHistoryStart, setAiHistoryStart] = useState<{ jobId: string; replacesRecentWork: boolean } | null>(null);
  const handleAiJobStart = useCallback((jobId: string, options: { replacesRecentWork: boolean }) => setAiHistoryStart({ jobId, ...options }), []);
  const retryAiHistory = useAiHistoryResume({
    jobId: aiHistoryStart?.jobId ?? null,
    apply: (manifest, files, options) => aiResultApply.applyEngineResult(manifest, files, { ...options, skipAutosave: aiHistoryStart?.replacesRecentWork }),
    platform,
    beginRestore,
    onLoaded: (title) => {
      // AI 테마는 새 작업이다. 이전 템플릿의 정체성이 남으면 저장 창이 그 템플릿을 덮어쓰려 한다.
      setProjectName(title);
      setActiveUserTemplate(null);
      setActiveSystemTemplate(null);
      setSystemTemplateBundleId(null);
      setSourceSystemTemplateBundleId(null);
      if (aiHistoryStart?.replacesRecentWork) session.rebaseToLoadedDraft();
      setAiHistoryStart(null);
      history.clear();
      setInitialLoadState({ status: "ready" });
    },
    onFailed: () => setInitialLoadState({ status: "error", source: "ai", message: "AI 테마를 불러오지 못했어요", detail: "연결이 불안정하거나 삭제된 테마일 수 있어요. 이전 작업과 내 템플릿은 그대로 남아 있어요." }),
  });
  const { localReviewOpen } = nav;
  const localReviewReport = useMemo(
    () => showLocalReview && localReviewOpen
      ? buildLocalReviewReport({ platform, slots: authoringSlots, uploads, colors, selections: candidateSelections, contrastWarnings: autoColors.contrastWarnings, aiSummary: aiResultApply.lastSummary })
      : null,
    [aiResultApply.lastSummary, authoringSlots, candidateSelections, colors, autoColors.contrastWarnings, localReviewOpen, platform, showLocalReview, uploads],
  );

  const exportExitGuardActive = exportFlow.isExporting && !exportFlow.isExportQueued;
  const { hasUnsavedChanges } = session;
  const exitGuard = useEditorExitGuard({
    router,
    exitDestination: isAdminMode ? "/admin/templates" : "/template",
    // 자동 저장이 끝났거나 지금 저장하면 되는 편집은 묻지 않는다. 관리자 편집은 자동 저장이 없어 늘 묻는다.
    forceConfirm: exportExitGuardActive || (isAdminMode && hasUnsavedChanges),
    isAutosaveSettled: session.isAutosaveSettled,
    flushAutosave: session.flushAutosave,
    blockWhileMaterializationPending,
    hasPendingMaterializationReads,
  });
  // 저장·내보내기 중이거나 그 대화상자가 열려 있으면 플랫폼 전환을 막는다(저장하는 값이 중간에 바뀌지 않게).
  // 말풍선 빌더가 열려 있는 동안도 막는다: 적용(`generateBubbleAsset` → `applyBubbleDesign`)은 await 뒤에 클릭 시점 렌더의 슬롯·초안으로 쓴다.
  exportOpenRef.current = exportFlow.exportDialogOpen;
  historyBlockedRef.current = bodyStyleOpen;
  platformSwitchBusyRef.current = persistence.isSavingTemplate || persistence.isSavingSystemTemplate || exportFlow.isExporting || exportFlow.isPreparingExport || saveDialogOpen || adminForm.systemSaveDialogOpen || exitGuard.exitConfirmOpen || bubbleBuilderOpen || aiResultApply.applying;

  /**
   * 다운로드의 단일 입구. 인앱 브라우저면 빌드가 시작되기 전에 한 번 안내한다.
   *
   * 내보내기는 크레딧을 쓰는데 인앱 브라우저는 파일을 받지 못한다. 다이얼로그를 연 뒤나 제출한 뒤에
   * 알리면 크레딧이 이미 나간 상태가 되므로, 다이얼로그를 열기도 전에 끼어든다.
   */
  const requestExport = () => {
    if (blockWhileMaterializationPending()) return;
    if (!isAndroidPlayApp && inAppBrowser && !inAppExportAcknowledgedRef.current) {
      setInAppExportGateOpen(true);
      return;
    }
    void exportFlow.openExportDialog();
  };

  const { resumeExportDialog } = exportFlow;
  const handleRecoveryRestored = useLatestCallback((exportOptions: RecoveryExportOptions) => {
    if (searchParams.get("entry") === "ai") {
      setNotice({ tone: "success", message: "이전 편집 내용을 복원했어요." });
      setMobileSheetMode("ai");
      setMobileSheetSnap("half");
      setDrawerOpenRequest((current) => current + 1);
      return;
    }
    void resumeExportDialog(exportOptions);
  });
  const handleAutosaveRestored = useCallback(() => {
    trackAnalyticsEvent("autosave_recovered", { mode });
  }, [mode]);

  // 부트스트랩 효과의 의존성이므로 참조가 바뀌면 안 된다. 최신 값은 `useLatestCallback`이 읽는다.
  // 복원 effect가 렌더 전에도 현재 내 템플릿을 알 수 있게 `handleRestored`에서도 바로 갱신한다.
  const userTemplateIdRef = useRef<string | undefined>(undefined);
  userTemplateIdRef.current = activeUserTemplate?.id;
  const isActiveUserTemplate = useLatestCallback((id: string) => userTemplateIdRef.current === id);
  const handleRestored = useLatestCallback((state: EditorRestoredState) => {
    history.clear();
    setTemplateId(state.templateId);
    setPlatform(state.platform);
    if (state.navigation) nav.restoreNavigation(state.navigation);
    replaceDraft(state.draft);
    if (roleDraftEnabled) seedRoleDraft(state.roleDraft);
    if (state.projectName !== undefined) setProjectName(state.projectName);
    if (state.activeUserTemplate !== undefined) {
      userTemplateIdRef.current = state.activeUserTemplate?.id;
      setActiveUserTemplate(state.activeUserTemplate);
    }
    if (state.activeSystemTemplate !== undefined) setActiveSystemTemplate(state.activeSystemTemplate);
    if (state.systemTemplateBundleId !== undefined) setSystemTemplateBundleId(state.systemTemplateBundleId);
    if (state.sourceSystemTemplateBundleId !== undefined) setSourceSystemTemplateBundleId(state.sourceSystemTemplateBundleId);
    if (state.systemTemplateMetadata) adminForm.applyMetadata(state.systemTemplateMetadata);
    if (state.aiProject !== undefined) changeAiProject(state.aiProject ?? undefined);
  });

  const [downloadRequested, setDownloadRequested] = useState(false);
  const handleUrlStart = useLatestCallback((start: ThemeStartPayload) => {
    if (start.focus) setMobileSheetSnap("half");
    setDownloadRequested(start.intent === "download");
    if (start.urlTemplate) trackAnalyticsEvent("template_started", templateStartAnalytics(start.urlTemplate, start.platform));
  });
  const requestUrlExport = useLatestCallback(requestExport);
  useEffect(() => {
    if (!loadReady || !downloadRequested || hasPendingMaterialization) return;
    setDownloadRequested(false);
    requestUrlExport();
  }, [loadReady, downloadRequested, hasPendingMaterialization, requestUrlExport]);

  useEditorBootstrap({
    onUrlStart: handleUrlStart,
    onTemplateAiRestored: bridge.onTemplateAiRestored,
    beginAiRestore: bridge.beginAiRestore,
    isActiveUserTemplate,
    enabled: editorTabLockStatus === "acquired",
    hydratePreviewUploads,
    mode,
    onRestored: handleRestored,
    onAutosaveArmed: session.armAutosave,
    onAiJobStart: handleAiJobStart,
    onAutosaveRestored: handleAutosaveRestored,
    onRecoveryRestored: handleRecoveryRestored,
    requestAutosaveDecision: session.requestAutosaveDecision,
    resumeToken,
    setInitialLoadState,
    setNotice,
    roleDraftEnabled,
  });

  // 작업 접수 전에는 결과물을 놓칠 수 있어 이탈을 경고한다. 큐에 들어간 Android 작업은 서버에서 계속 진행된다.
  useUnsavedChangesWarning(!session.autosaveSettled || exportExitGuardActive || hasPendingMaterialization);

  useSelectedSlotHydration({ loadReady, selectedSlot, slots, remoteUploadRefs, hydrateSystemTemplateUploads });
  useEditorReadyAnalytics({ loadReady, activeSystemTemplate, activeUserTemplate, templateId, platform });

  const startDefaultTemplate = () => {
    if (mode === "user") clearTemplateStart();
    nav.resetSelectionMemory();
    clearAutoColorUndo();
    history.clear();
    aiResultApply.clearAiApplyState();
    cancelRestore();
    changeAiProject(undefined);
    void clearRecoveryDraft(mode).catch((error) => console.error(error));
    persistEditorSession(mode, { templateId: "basic", platform: "android", editMode: mode });
    setTemplateId("basic");
    setPlatform("android");
    nav.restoreNavigation({ activeSection: "main", activeGroup: "background", selectedSlotId: undefined });
    const defaultDraft = createInitialThemeDraft("android", "basic");
    replaceDraft(defaultDraft);
    // 숨겨진 role 값까지 새로 시작한다. 기존 자동 저장은 첫 편집이 저장될 때 교체된다(내 템플릿은 그대로).
    const defaultRoleDraft = roleDraftEnabled ? createRoleDraftFromView(defaultDraft, "android", "basic") : undefined;
    seedRoleDraft(defaultRoleDraft);
    const defaultSystemMetadata = adminForm.resetToDefault(getThemeTemplate("basic").name);
    // 새 작업이므로 잃을 것이 없다. 상태가 반영되기를 기다리지 않고 이 초안을 바로 기준선으로 삼는다.
    session.resetBaseline(defaultRoleDraft ? createRoleEditorSignature(defaultRoleDraft, defaultSystemMetadata) : createEditorSignature(defaultDraft, defaultSystemMetadata));
    setActiveUserTemplate(null);
    setActiveSystemTemplate(null);
    setSystemTemplateBundleId(null);
    setSourceSystemTemplateBundleId(null);
    setInitialLoadState({ status: "ready" });
  };

  // 초안 변경 규칙은 `lib/theme/project/draftCommands`가 가진다. 여기서는 명령 하나를 부르고, 결과의 사실(`effects`)에 UI가 반응한다.
  const commandContext = (): DraftCommandContext => ({ slots, templateId, template: activeTemplate, platform, now: Date.now() });
  const autoColorActions = useAutoColorActions({
    slots,
    templateId,
    activeTemplate,
    colors,
    candidateSelections,
    selectedSlot,
    autoColors: {
      mainColorRecommendations: autoColors.mainColorRecommendations,
      mainBackgroundFile: autoColors.mainBackgroundFile,
      autoColorPending,
      contrastWarnings: autoColors.contrastWarnings,
      paletteContext: autoColors.paletteContext,
      paletteErrors: { main: autoColors.imageColorPaletteError, chat: autoColors.chatImageColorPaletteError, bubble: autoColors.bubbleImageColorPaletteError, passcode: autoColors.passcodeImageColorPaletteError },
    },
    runCommand: runRecordedCommand,
    commandContext,
    setNotice,
    runWithUndo,
    clearAutoColorUndo,
    setSelectedSlotId,
    pulseSelection: nav.pulseSelection,
    scheduleInteractionEvent,
    trackFirstValueReached,
  });
  const mutations = useSlotMutations({
    slots,
    templateId,
    activeTemplate,
    platform,
    uploads,
    candidateSelections,
    selectedSlot,
    selectedBubbleSlot,
    adminAssets: adminAssetsWithPreview,
    getDraft,
    runCommand: runRecordedCommand,
    commandContext,
    setNotice,
    clearAutoColorUndo,
    runWithUndo,
    materialization: { uploadRequestTrackerRef, invalidatePendingSlotUpload, trackPendingSlotRead, runPlatformBound },
    navigation: { focusSlot: nav.focusSlot, revealSlot: nav.revealSlot },
    analytics: { scheduleInteractionEvent, trackFirstValueReached },
    effects: { onBackgroundSourceChanged: autoColorActions.notifyBackgroundSourceChanged, onLiveBubblePreviewReset: () => setLiveBubblePreview(null), showManualColorNotice: autoColorActions.showManualColorNotice },
  });

  const localVariants = useLocalVariants({
    getDraft,
    getRoleDraft,
    seedRoleDraft,
    replaceDraft,
    runCommand: runRecordedCommand,
    commandContext,
    history,
    isBlocked: () => historyBlockedRef.current || isPlatformSwitchBusy() || isMaterializationPending(),
    imageSurfaces: () => ({
      ...(autoColors.mainBackgroundFile ? {
        main_background_color: autoColors.activeImageColorPalette?.average ?? colorOf("main_background_color"),
        main_header_color: autoColors.activeImageColorPalette?.top ?? colorOf("main_header_color"),
      } : {}),
      ...(autoColors.chatBackgroundFile ? { chat_background_color: autoColors.activeChatImagePalette?.average ?? colorOf("chat_background_color") } : {}),
      ...(autoColors.passcodeBackgroundFile ? { passcode_background_color: autoColors.activePasscodeImagePalette?.average ?? colorOf("passcode_background_color") } : {}),
    }),
  });
  const colorOf = (role: ThemeResourceRole) => getResolvedColor(slots.find((slot) => slot.role === role), colors, candidateSelections, templateId, activeTemplate, slots);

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
    adminForm.initializeForDialog(activeSystemTemplate, displayTemplateName);
    adminForm.setSystemSaveDialogOpen(true);
  };

  // 반대 플랫폼으로 전환할 수 있는가. 저장·내보내기 중 여부(`platformSwitchBusyRef`)가 이 렌더에서 갱신된 뒤에 읽는다.
  const platformToggleBlock = showPlatformToggle ? getSwitchBlock(platform === "android" ? "ios" : "android") : null;
  const platformToggle = (size: "default" | "touch") => (
    <PlatformToggle platform={platform} blockReason={platformToggleBlock} size={size} onChange={(next) => void switchPlatform(next)} />
  );

  // 시트가 올라오면 가로 헤더 밴드를 접고 프리뷰 양옆 여백의 rail로 전역 행동을 넘긴다.
  const mobileSheetRaised = mobileSheetSnap !== "collapsed" || mobileSheetDragging;
  const slotEditorProps = buildSlotEditorProps({ selectedSlot, selectedBubbleSlot, slots, draft, analysis, templateId, activeTemplate, platform, isAdminMode, adminAssets, autoColors, autoColorActions, mutations, fileInputRefs, openBubbleBuilder, setLiveBubblePreview });
  // 두 패널을 모두 만들지 않는다. 지금 뷰포트에 마운트되는 쪽만 만든다.
  const canRecolor = canRecolorBubbles(roleDraft);
  const openBodyStyle = (role?: BubbleBodyRole) => {
    const slotRole = selectedSlot && isBubbleBodyRole(selectedSlot.role) ? selectedSlot.role : undefined;
    setBodyStyleInitialRole(role ?? slotRole);
    setBodyStyleOpen(true);
  };
  const onOpenBubbleColor = canRecolor && selectedBubbleSlot ? () => openBodyStyle() : undefined;
  const applyBodyStyle = async (style?: BubbleBodyStyleMap) => {
    const currentView = getDraft();
    const current = getRoleDraft();
    if (!current || isPlatformSwitchBusy()) throw new Error("busy");
    const next = await recolorBubbles(current, style, getChangedRecolorRoles(current, style), recolorRoles);
    if (getDraft() !== currentView) throw new Error("stale");
    clearAutoColorUndo();
    seedRoleDraft(next); replaceDraft(projectDraftToPlatform(next, platform).draft);
    if (aiProject) {
      const baseline = { ...aiProject.baseline };
      const rendered = captureBaseline(next);
      const modified = userModifiedRoles(current, aiProject);
      for (const role of ["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"] as const) if (!modified.includes(role)) baseline[role] = rendered[role];
      changeAiProject({ ...aiProject, baseline });
    }
  };
  const quickEditPanel = viewportMode === "desktop"
    ? <ProjectQuickEditPanel onOpenBubbleColor={onOpenBubbleColor} {...slotEditorProps} candidateOpen={candidateOpen} onToggleCandidates={() => setCandidateOpen((current) => !current)} />
    : null;
  const mobileEditPanel = viewportMode === "mobile"
    ? <><MobileQuickEditPanel {...slotEditorProps} onOpenBubbleColor={onOpenBubbleColor} candidateGridExpanded={mobileCandidateGridExpanded} onToggleCandidateGrid={() => {
        const nextExpanded = !mobileCandidateGridExpanded;
        setMobileCandidateGridExpanded(nextExpanded);
        // 4×4 후보 페이지를 처음 열 때만 필요한 공간을 확보한다. 이후 시트 드래그나 간단히 보기 전환은 서로의 상태를 바꾸지 않는다.
        if (nextExpanded) setMobileSheetSnap("full");
      }} /></>
    : null;

  // 사용자가 답하거나 읽어야 하는 화면은 전환용 폰이 가리지 않는다.
  const needsAttention = editorTabLockStatus === "blocked" || initialLoadState.status === "error" || Boolean(session.pendingAutosave);
  useLayoutEffect(() => {
    if (needsAttention) cancelPhoneTransition();
  }, [needsAttention]);

  const tabLockScreen = editorTabLockScreen(editorTabLockStatus, isAdminMode, exitGuard.leaveEditor);
  if (tabLockScreen) return tabLockScreen;

  const aiLoginRequired = <div className="p-5 text-sm"><p>AI 기능을 사용하려면 로그인이 필요해요.</p><button type="button" className="mt-4 min-h-11 rounded-xl bg-tt-ink px-4 font-bold text-tt-surface" onClick={() => void session.persistRecoveryThenNavigate("login_required", "login", { exportMode: exportFlow.exportMode, name: exportFlow.exportName }, "ai")}>로그인</button></div>;
  const header: EditorHeaderBindings = {
    isAdminMode, platform, displayTemplateName, renameProject, showPlatformToggle, platformToggle,
    autosaveStatus: session.autosaveStatus,
    autosaveSavedAt: session.autosaveSavedAt,
    isSavingSystemTemplate: persistence.isSavingSystemTemplate,
    isSavingTemplate: persistence.isSavingTemplate,
    isPreparingExport: exportFlow.isPreparingExport,
    isExporting: exportFlow.isExporting,
    requestExit: exitGuard.requestExit,
    openSystemSaveDialog, openSaveDialog, requestExport,
    history,
  };
  const onBubbleEdit = (role?: BubbleBodyRole) => { if (canRecolor) { openBodyStyle(role); return; } openAiBubbleEditor({ slots, preferredRole: role, selectSlot: nav.selectRailSlot, clearPreview: () => bridge.setAiPreview(null), setMode: setMobileSheetMode, setSnap: setMobileSheetSnap }); };
  const ai = buildAiBindings({ bridge, aiResultApply, roleDraft, selectedSlot: selectedSlotId ? selectedSlot : undefined, platform, templateId, flags: { showAiEntry, showAiSettings, roleDraftEnabled, isSignedIn }, loginRequired: aiLoginRequired, openSettings: () => setAiSettingsOpen(true), onBubbleEdit, localVariants });
  const list: EditorListBindings = { slots, authoringSlots, uploads, colors, candidateSelections, templateId, activeTemplate, contrastWarnings: autoColors.contrastWarnings, adminAssetsWithPreview };
  const review = { showLocalReview, localReviewReport };
  const mobilePreviewClearance = `var(${mobileSheetLiveVar}, ${mobileSheetSnap === "collapsed" ? mobileSheetHeight.collapsed : mobileSheetHeight.half})`;

  return (
    // 슬롯·섹션·편집 컨트롤의 첫 상호작용을 캡처해 미리보기 힌트를 영구 숨긴다.
    // 배경을 비우면 `body`의 채도 높은 파란 배경이 비쳐, 사용자가 자기 테마 색을 판단하는 자리가 동시대비로 왜곡된다.
    // 채도를 낮추면서 흰 패널과 면 대비가 남는 `bg-tt-canvas`(#eef1f5)를 쓴다. 로딩·오류 상태와 같은 값이다.
    <UploadPreviewUrlsProvider value={uploadPreviewUrls}>
    <main className="tt-edit-scroll min-h-[var(--tt-dvh)] w-full max-w-full overflow-x-hidden overflow-y-auto bg-tt-canvas py-3 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] text-tt-ink md:py-4 lg:h-[var(--tt-dvh)] lg:overflow-hidden lg:pl-0">
      {bodyStyleOpen && canRecolor && roleDraft && <BubbleBodyStylePanel draft={roleDraft} initialRole={bodyStyleInitialRole} onApply={applyBodyStyle} onClose={() => setBodyStyleOpen(false)} />}
      <EditorDialogs
        onGiftSwitch={showPlatformToggle && exportFlow.exportDialogOpen && !getSwitchBlock(platform === "android" ? "ios" : "android", true) ? () => {
          const next = platform === "android" ? "ios" : "android";
          if (switchPlatform(next, true).ok) void exportFlow.openExportDialog(next);
        } : undefined}
        platform={platform}
        isAdminMode={isAdminMode}
        bubbleBuilder={selectedSlot && selectedBubbleSlot && selectedBubbleVariant ? {
          open: bubbleBuilderOpen,
          side: selectedBubbleSlot,
          variant: selectedBubbleVariant,
          slotLabel: selectedSlot.label,
          platform,
          initialSpec: selectedBubbleDesign?.design.variants ? undefined : selectedBubbleDesign,
          initialDecorationFiles: bubbleDecorationSources,
          onOpenChange: setBubbleBuilderOpen,
          replacesExisting: Boolean(selectedBubbleDesign?.design.variants),
          onApply: mutations.applyBubbleDesign,
          onDecorationReadPendingChange: handleBubbleDecorationReadPendingChange,
        } : null}
        autosaveResume={{
          record: session.pendingAutosave,
          onAnswer: session.answerAutosaveDecision,
          // resume/replace 어느 쪽도 답하지 않는다 — answer를 부르면 useEditorBootstrap의 대기 중인 결정이 풀리면서
          // 나가는 동안 새 테마가 열린다. 화면만 닫고 나가서 초안을 그대로 남긴다.
          onClose: () => { session.dismissAutosaveDecision(); exitGuard.leaveEditor(); },
        }}
        unsavedNavigation={{ open: session.unsavedNavigation !== null, onCancel: session.cancelUnsavedNavigation, onConfirm: session.confirmUnsavedNavigation }}
        saveTemplate={{ open: saveDialogOpen, activeUserTemplate, mode: saveMode, name: saveName, onClose: () => setSaveDialogOpen(false), onModeChange: setSaveMode, onNameChange: setSaveName }}
        inAppGate={{
          open: !isAndroidPlayApp && inAppExportGateOpen,
          browser: inAppBrowser,
          onClose: () => setInAppExportGateOpen(false),
          onContinue: () => { inAppExportAcknowledgedRef.current = true; setInAppExportGateOpen(false); void exportFlow.openExportDialog(); },
        }}
        exportFlow={exportFlow}
        persistence={persistence}
        adminForm={adminForm}
        exitGuard={exitGuard}
        hasUnsavedChanges={hasUnsavedChanges}
        exportExitGuardActive={exportExitGuardActive}
        blockWhileMaterializationPending={blockWhileMaterializationPending}
        persistRecoveryThenNavigate={session.persistRecoveryThenNavigate}
      />
      <p aria-live="polite" className="sr-only">{announcement}</p>
      {/* 불러오는 동안에는 같은 자리에 로딩 안내가 있다. 알림은 끝난 뒤에 보이고, 닫힘 시간도 그때부터 센다. */}
      {initialLoadState.status !== "loading" && (!loadReady || viewportMode !== "desktop") ? (
        <div className={`pointer-events-none fixed left-1/2 z-[90] w-[min(92vw,460px)] -translate-x-1/2 ${loadReady && viewportMode === "mobile" && !mobileSheetRaised ? "top-20" : "top-3"}`}>
          <AnimatePresence>{notice ? <HeaderNotice key="notice" notice={notice} onDismiss={dismissNotice} /> : null}</AnimatePresence>
        </div>
      ) : null}
      {initialLoadState.status === "loading" ? (
        <InitialTemplateLoadingPanel
          message={initialLoadState.message ?? "템플릿을 불러오는 중입니다."}
          detail={initialLoadState.detail}
          current={initialLoadState.current}
          total={initialLoadState.total}
        />
      ) : null}
      {initialLoadState.status === "error" && initialLoadState.source === "ai" ? (
        <InitialTemplateErrorPanel
          message={initialLoadState.message ?? "AI 테마를 불러오지 못했어요"}
          detail={initialLoadState.detail}
          onRetry={() => { setInitialLoadState({ status: "loading", message: "AI 테마를 불러오는 중이에요." }); retryAiHistory(); }}
          backLink={{ href: "/template?tab=personal", label: "내 템플릿으로" }}
        />
      ) : initialLoadState.status === "error" ? <InitialTemplateErrorPanel message={initialLoadState.message ?? "템플릿을 불러오지 못했습니다."} detail={initialLoadState.detail} onRetry={() => window.location.reload()} onStartDefault={startDefaultTemplate} /> : null}

      {/*
        `/template`에서만 안내하면 정작 편집을 시작한 뒤에는 경고가 사라진다. 브라우저를 옮기는 순간
        편집 내용이 따라가지 않으므로, 편집을 시작하기 전에 알수록 손해가 작다. `/template`에서 닫았으면
        그 컴포넌트의 보관 기간 동안은 여기서도 다시 뜨지 않는다 — 다운로드 시점은 게이트가 따로 막는다.
      */}
      <InAppBrowserNotice ready={loadReady} hasRecentWork />

      {loadReady ? (
        <div data-editor-entry className={viewportMode === "mobile" ? "flex h-[calc(var(--tt-dvh)-1.5rem)] min-h-0 min-w-0 w-full flex-col overflow-hidden" : "grid h-[calc(var(--tt-dvh)-1.5rem)] min-h-full min-w-0 w-full grid-rows-[auto_1fr] gap-3 md:h-[calc(var(--tt-dvh)-2rem)] md:gap-4 lg:h-full lg:grid-rows-[auto_minmax(0,1fr)]"}>
          {viewportMode === "desktop" ? (
            <EditorDesktopLayout
              nav={nav} header={header} ai={ai} list={list} review={review}
              notice={notice} dismissNotice={dismissNotice} previewProps={previewProps} onPreviewReady={handlePreviewReady} onPreviewUnsettled={handlePhoneTransitionUnsettled}
              passcodeMode={passcodeMode} setPasscodeMode={setPasscodeMode}
              setSidePanelOpen={setSidePanelOpen} drawerOpenRequest={drawerOpenRequest} drawerContent={drawerContent}
              quickEditPanel={quickEditPanel}
            />
          ) : viewportMode === "mobile" ? (
            <EditorMobileLayout
              nav={nav} header={header} ai={ai} list={list} review={review} previewProps={previewProps} onPreviewReady={handlePreviewReady} onPreviewUnsettled={handlePhoneTransitionUnsettled}
              passcodeMode={passcodeMode} setPasscodeMode={setPasscodeMode}
              sheet={{
                mode: mobileSheetMode, setMode: setMobileSheetMode,
                snap: mobileSheetSnap, setSnap: setMobileSheetSnap,
                dragging: mobileSheetDragging, setDragging: setMobileSheetDragging,
                raised: mobileSheetRaised,
                // rail은 스냅이 확정된 뒤에만 띄운다. 접힌 상태에서 끌어올리는 도중에는 프리뷰가 아직 전체 폭이라
                // 좌우 여백이 25px밖에 없어, 드래그 내내 버튼이 프리뷰를 덮는다.
                actionRailVisible: mobileSheetSnap !== "collapsed",
                previewClearance: mobilePreviewClearance,
                previewAreaRef: mobilePreviewAreaRef,
              }}
              mobileEditPanel={mobileEditPanel}
            />
          ) : (
            <div className="min-h-0" />
          )}
        </div>
      ) : null}
      {showAiSettings ? <AiSettingsModal open={aiSettingsOpen} onClose={() => setAiSettingsOpen(false)} previewOutline={previewOutline} onPreviewOutlineChange={setPreviewOutline}
        jobId={bridge.aiJob.lastJobId ?? aiProject?.jobId ?? activeUserTemplate?.aiJobId} /> : null}
    </main>
    </UploadPreviewUrlsProvider>
  );
}
