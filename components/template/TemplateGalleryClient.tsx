"use client";
import { AI_GENERATION_QUALITY } from "@/components/project/aiQuality";
import { readTemplateConceptParam } from "./conceptHandoff";
import { keyAfterFailure } from "./aiRequestKey";
import { trackAiGenerationStarted, trackAiInteraction } from "@/lib/analytics/aiFunnel";

import { showLocalTemplate } from "./localTemplate";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { useAiConsent } from "@/components/project/hooks/useAiConsent";
import { ArrowLeft, ArrowRight, Eye, Gift, Hash, Menu, SendHorizontal, Plus, Search, Settings, Smile, Trash2, UserPlus, UserRound, X } from "lucide-react";
import { GalleryTabs, parseGalleryTab, type GalleryTab } from "./GalleryTabs";
import { AccountSavedThemes } from "@/components/account/AccountSavedThemes";
import { useAppChannel } from "@/components/runtime/AppChannelProvider";
import { useAppBack } from "@/components/runtime/useAppBack";
import SiteHeader from "@/components/layout/SiteHeader";
import InAppBrowserNotice from "@/components/common/InAppBrowserNotice";
import { PreviewPhoneFrame } from "@/components/project/PreviewPhoneFrame";
import BubbleCanvasPreview from "@/components/preview/BubbleCanvasPreview";
import TemplateCard from "@/components/template/TemplateCard";
import TemplateVisualPreview from "@/components/template/TemplateVisualPreview";
import { bakeUserTemplateCardThumbnail } from "@/components/template/userTemplateCardThumbnail";
import { preparePersonalPreviewUploads } from "@/components/template/personalPreviewUploads";
import { getResolvedAssetUrl, getResolvedColor, getSelectedCandidate, getSelectedUpload } from "@/lib/theme/project/state";
import { resolvePlatformPreviewColor } from "@/lib/theme/project/platformColor";
import { buildTabIconUrls, createSystemTemplatePreviewUrls, createSystemTemplatePreviewVisual, getCorePreviewImageUrls, type SignedUrlCache, type TemplatePreviewVisual } from "@/lib/theme/systemTemplates/preview";
import { chatListPreviewRows, chatroomPreviewMessages, friendBirthdayRows, previewScreens, type PreviewScreenId, type PreviewTabKey } from "@/lib/theme/systemTemplates/previewScreenData";
import { previewUrlOf } from "@/lib/theme/assetCatalog/previewUrl";
import { systemTemplateRepository, type SystemTemplateSummary } from "@/lib/theme/systemTemplates";
import { isDefaultSystemTemplate } from "@/lib/theme/systemTemplates/types";
import { getThemeSlots, templateStartStorageKey, themeTemplates, type ThemeAssetSlot, type ThemeTemplate } from "@/lib/theme/templates";
import { readAutosaveDraft, type EditorAutosaveDraft } from "@/lib/theme/project/autosaveDraft";
import { deleteUserTemplate, getUserTemplate, listUserTemplateRecords, toUserTemplateSummary, type UserTemplateRecord, type UserTemplateSummary } from "@/lib/theme/userTemplates";
import { trackAnalyticsEvent } from "@/lib/analytics/ga4";
import { getSystemVariantIdForPlatform } from "@/lib/theme/project/draft";
import type { ThemePlatform, ThemeResourceRole } from "@/lib/theme/types";
import type { ThemeStartPayload } from "@/lib/theme/templates";
import { useAdminSession } from "@/components/project/hooks/useAdminSession";
import { isPlatformToggleFlagEnabled, shouldShowPlatformToggle } from "@/components/project/platformToggleGate";
import { isRoleDraftReadEnabled } from "@/lib/theme/role/persistence";
import { readLastPlatform } from "@/components/project/lastPlatform";
import { discardPendingTemplateStart } from "@/components/project/editorSession";
import { watchStartAbandon } from "@/components/template/startAbandonWatch";
import { beginPhoneTransition, cancelPhoneTransition, getPhoneTransitionState } from "@/components/template/phoneTransition";
import { createTemplateStartHandoff, discardPreparedTemplateStart, prepareTemplateStart, type TemplateStartResources, type TemplateStartTarget } from "@/components/project/templateStartHandoff";
import { loadSystemTemplateStart, loadUserTemplateStart, prefersReducedData } from "@/components/template/templateStartPreparation";
import { acquireSharedImageUrl, releaseSharedImageUrl } from "@/lib/theme/preview/sharedImageCache";
import { rememberSystemStartPlatform, selectStartVariant } from "@/components/template/galleryStart";
import TemplateAiPromptBar, { type TemplateAiPromptBarProps, type TemplateAiSuggestion } from "@/components/template/TemplateAiPromptBar";
import AiTemplateModal from "@/components/template/AiTemplateModal";
import { type AiPromptTemplate } from "@/lib/theme/aiPromptTemplates";
import { useAiTemplates } from "./useAiTemplates";
import { matchTemplatesByConcept } from "@/components/template/conceptTemplateMatch";
import { isAiSettingsFlagEnabled } from "@/components/project/aiSettingsGate";
import { writeAiStartHandoff } from "@/components/project/aiStartHandoff";
import { AiEngineClientError, createAiJob } from "@/lib/theme/engineResult/client";
import { aiHistoryTitle, visiblePersonalAiHistory } from "./personalAiHistory";
import { loadAiHistoryRecord } from "./aiHistoryRecord";
import { AiHistoryCardVisual } from "./AiHistoryCardVisual";
import { useAiHistoryThumbnails } from "./useAiHistoryThumbnails";
import type { AiHistoryDto } from "@/lib/theme/server/aiGenerationHistory";
import { AutosaveResumeDialog } from "@/components/project/dialogs/AutosaveResumeDialog";
import { aiJobEditPath } from "@/components/project/aiJobUrl";
import { usePersonalAiHistory } from "./usePersonalAiHistory";

type GalleryTemplateItem =
  | {
    id: string;
    kind: "base";
    title: string;
    description?: string;
    baseTemplate: ThemeTemplate;
    visual: TemplatePreviewVisual;
  }
  | {
    id: string;
    kind: "system";
    title: string;
    description?: string;
    baseTemplate: ThemeTemplate;
    bundleId: string;
    variants: Partial<Record<ThemePlatform, SystemTemplateSummary>>;
    previewTemplate: SystemTemplateSummary;
    visual: TemplatePreviewVisual;
  };

type TemplatePreviewModel = {
  title: string;
  eyebrow: string;
  closeLabel: string;
  androidLabel: string;
  iosLabel: string;
  visual: TemplatePreviewVisual;
  /**
   * 미리 구워 둔 화면 이미지(공개 버킷). 있으면 원본 에셋을 받지 않고 이것만 띄운다.
   * 없는 화면은 `visual`로 그리는 기존 DOM 렌더로 떨어진다.
   */
  screenImages?: Partial<Record<PreviewScreenId, string>>;
  availablePlatforms?: ThemePlatform[];
  note?: string;
  onStart: (platform: ThemePlatform, screenId?: PreviewScreenId) => void;
  /** 시작 버튼에 focus·pointerdown이 들어왔다. 고른 플랫폼의 준비를 미리 시작한다. */
  onIntent?: (platform: ThemePlatform) => void;
  onDelete?: () => void;
  deleteLabel?: string;
  /** 시작할 플랫폼이 이미 정해진 작업을 잇는다. 플랫폼별 시작 버튼 대신 이 버튼 하나만 보인다. */
  continueAction?: { label: string; onContinue: () => void };
};

type PendingTemplateStart = {
  payload: ThemeStartPayload;
  analytics: { templateKey: string; templateSource: "base" | "system" | "user" | "ai"; platform: ThemePlatform };
  preferredSystemPlatform?: ThemePlatform;
  /** 갤러리가 본 레코드의 `updatedAt`. */
  revision?: number;
  /** 내 템플릿의 저장 원본. 미리보기용으로 가공한 레코드가 아니다. */
  userRecord?: UserTemplateRecord;
  screenId?: PreviewScreenId;
};

export default function TemplateGalleryClient() {
  const { ensureConsent, consentDialog } = useAiConsent();
  const router = useRouter();
  const toggleFlag = isPlatformToggleFlagEnabled();
  const roleDraftRead = isRoleDraftReadEnabled();
  const isAdminSession = useAdminSession(toggleFlag && roleDraftRead);
  const roleStart = shouldShowPlatformToggle({ toggleFlag, roleDraftRead, isAdminSession, isAdminMode: false });
  const showAiPromptBar = true;
  const [aiLoginOpen, setAiLoginOpen] = useState(false);
  const [selectedGalleryTemplateId, setSelectedGalleryTemplateId] = useState<string | null>(null);
  const { isAndroidPlayApp } = useAppChannel();
  // 주소가 탭의 단일 출처다. 웹 탭, 앱 하단 탭, 브라우저 뒤로가기가 모두 주소만 바꾼다.
  const galleryTab = parseGalleryTab(useSearchParams().get("tab"));
  const openGalleryTab = (tab: GalleryTab) => { const url = new URL(window.location.href); url.searchParams.set("tab", tab); window.history.pushState(null, "", url); };
  // 앱에는 갤러리 안의 탭이 없어 탭 패널 역할도 붙이지 않는다.
  const tabPanel = (tab: GalleryTab) => ({ id: `template-panel-${tab}`, ...(isAndroidPlayApp ? {} : { role: "tabpanel", "aria-labelledby": `template-tab-${tab}` }) });
  const aiPromptTemplates = useAiTemplates(showAiPromptBar);
  const activeGalleryTab = !showAiPromptBar && galleryTab === "ai" ? "theme" : galleryTab;
  const selectedAiCards = useRef(new Set<string>());
  const galleryAvailability = useRef<boolean | undefined>(undefined);
  useEffect(() => { if (galleryAvailability.current !== showAiPromptBar) { galleryAvailability.current = showAiPromptBar; trackAiInteraction("gallery_viewed", { ai_tab_available: showAiPromptBar }); } }, [showAiPromptBar]);
  const [templateSelection, setTemplateSelection] = useState<TemplateAiPromptBarProps["templateSelection"]>();
  const [selectedAiTemplate, setSelectedAiTemplate] = useState<AiPromptTemplate | null>(null);
  const aiModalSessionRef = useRef(0);
  const [userTemplates, setUserTemplates] = useState<UserTemplateSummary[]>([]);
  const aiHistory = usePersonalAiHistory(activeGalleryTab === "personal");
  const [systemTemplates, setSystemTemplates] = useState<SystemTemplateSummary[]>([]);
  const [systemUploadPreviewUrls, setSystemUploadPreviewUrls] = useState<SignedUrlCache>({});
  // 상세 에셋을 다 받아 둔 템플릿의 id. 이 값이 열려 있는 템플릿과 같을 때만 실제 프리뷰를 그린다.
  const [detailPreviewReadyId, setDetailPreviewReadyId] = useState<string | null>(null);
  const [isSystemTemplatesLoading, setIsSystemTemplatesLoading] = useState(true);
  const [isLoadingMoreTemplates, setIsLoadingMoreTemplates] = useState(false);
  const [systemTemplateCursor, setSystemTemplateCursor] = useState<string>();
  const [notice, setNotice] = useState<string | null>(null);
  const [userTemplatesFailed, setUserTemplatesFailed] = useState(false);
  const [userTemplatesReload, setUserTemplatesReload] = useState(0);
  const [systemTemplatesFailed, setSystemTemplatesFailed] = useState(false);
  const [systemTemplatesReload, setSystemTemplatesReload] = useState(0);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);
  const [selectedUserTemplateRecord, setSelectedUserTemplateRecord] = useState<UserTemplateRecord | null>(null);
  const [userTemplatePreviewUrls, setUserTemplatePreviewUrls] = useState<Record<string, string>>({});
  const [userTemplateCardVisuals, setUserTemplateCardVisuals] = useState<Record<string, TemplatePreviewVisual>>({});
  const [isUserTemplatePreviewLoading, setIsUserTemplatePreviewLoading] = useState(false);
  const [recentWork, setRecentWork] = useState<EditorAutosaveDraft | null>(null);
  const [isRecentWorkResolved, setIsRecentWorkResolved] = useState(false);
  const [isUserTemplatesResolved, setIsUserTemplatesResolved] = useState(false);
  const [recentWorkVisual, setRecentWorkVisual] = useState<TemplatePreviewVisual | null>(null);
  const [isRecentWorkPreviewOpen, setIsRecentWorkPreviewOpen] = useState(false);
  /** 미리보기로 연 AI 이력. `record`는 결과를 조립한 뒤에 채워진다. */
  const [aiHistoryPreview, setAiHistoryPreview] = useState<{ item: AiHistoryDto; platform: ThemePlatform; record: UserTemplateRecord | null; urls: Record<string, string> } | null>(null);
  const aiHistoryPreviewControllerRef = useRef<AbortController | null>(null);
  const aiHistoryThumbnails = useAiHistoryThumbnails();
  const [pendingTemplateStart, setPendingTemplateStart] = useState<PendingTemplateStart | null>(null);
  const [aiPromptConcept, setAiPromptConcept] = useState("");
  const [initialAiConcept, setInitialAiConcept] = useState("");
  useEffect(() => { setInitialAiConcept(readTemplateConceptParam(window.location.search)); }, []);
  const [debouncedAiConcept, setDebouncedAiConcept] = useState("");
  const [isSubmittingAiPrompt, setIsSubmittingAiPrompt] = useState(false);
  const [aiPromptError, setAiPromptError] = useState<string | null>(null);
  const [pendingAiSubmission, setPendingAiSubmission] = useState<{
    concept: string;
    files: File[];
    quality?: number;
    styleTemplateId?: string;
    resolve: (ok: boolean) => void;
  } | null>(null);
  const aiIdempotencyRef = useRef<{ signature: string; key: string } | null>(null);
  const lastShownSuggestionKeyRef = useRef<string>("");
  /** 열어 본 내 템플릿의 저장 원본. 편집기에는 미리보기용 사본이 아니라 이것을 넘긴다. */
  const userTemplateSourceRef = useRef<UserTemplateRecord | null>(null);
  const phoneFrameRef = useRef<HTMLDivElement | null>(null);
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => { isMountedRef.current = false; };
  }, []);
  const userTemplateCardPreviewUrlsRef = useRef<Record<string, Record<string, string>>>({});
  /*
   * 구운 합성 썸네일의 blob URL. **목록 effect 전용**이고 키는 템플릿 id다.
   *
   * 최근 작업은 아래 별도 ref가 소유한다. 예전에는 둘이 이 ref를 함께 썼는데, 목록 effect가 자기
   * 이전 썸네일을 정리하려고 ref 전체를 revoke하면서 최근 작업이 방금 넣은 URL까지 죽였다. 그 URL은
   * 이미 `recentWorkVisual`에 들어가 있어 카드가 깨진 이미지가 됐다. 각자 만든 것만 각자 정리한다.
   */
  const userTemplateCardThumbnailUrlsRef = useRef<Record<string, string>>({});
  const recentWorkThumbnailUrlRef = useRef<string | null>(null);
  const viewedTemplateRef = useRef<string | null>(null);
  const galleryTemplates = createGalleryTemplates(systemTemplates, systemUploadPreviewUrls, !isSystemTemplatesLoading).map((item) => ({
    ...item,
    onStart: (platform: ThemePlatform, screenId?: PreviewScreenId) => {
      if (item.kind === "system") {
        const request = createSystemStartRequest(item, platform);
        if (request) requestTemplateStart({ ...request, screenId });
      } else {
        start(item.baseTemplate, platform, screenId);
      }
    },
    onIntent: (platform: ThemePlatform) => {
      const request = item.kind === "system" ? createSystemStartRequest(item, platform) : undefined;
      if (request) prepareStart(request);
    },
  }));
  const selectedGalleryTemplate = galleryTemplates.find((template) => template.id === selectedGalleryTemplateId) ?? null;
  const userPreviewModel = selectedUserTemplateRecord ? createUserTemplatePreviewModel(selectedUserTemplateRecord, userTemplatePreviewUrls, startUserTemplate, (template, platform) => prepareStart(createUserStartRequest(template, platform)), handleDeleteUserTemplate) : null;
  const previewModel = selectedGalleryTemplate ? createGalleryTemplatePreviewModel(selectedGalleryTemplate, selectedGalleryTemplate.onStart, selectedGalleryTemplate.onIntent)
    : userPreviewModel
      ?? (isRecentWorkPreviewOpen && recentWork ? createContinuePreviewModel("최근 작업", recentWorkVisual ?? createRecordPreviewVisual(autosaveToUserTemplateRecord(recentWork)), continueRecentWork) : null)
      ?? (aiHistoryPreview ? createContinuePreviewModel(aiHistoryTitle(aiHistoryPreview.item), createRecordPreviewVisual(aiHistoryPreview.record ?? emptyPreviewRecord(aiHistoryPreview.platform), aiHistoryPreview.urls), () => startAiHistory(aiHistoryPreview.item, aiHistoryPreview.platform)) : null);
  const isPreviewOpen = Boolean(previewModel);
  const isPreviewLoading = selectedGalleryTemplate
    ? selectedGalleryTemplate.kind === "system" && detailPreviewReadyId !== selectedGalleryTemplate.id
    : Boolean(aiHistoryPreview && !aiHistoryPreview.record);
  useEffect(() => {
    if (isPreviewOpen) router.prefetch("/edit");
  }, [isPreviewOpen, router]);
  // 시작하지 않고 떠나면 예열한 것을 바로 놓는다. 시작한 요청은 편집기가 가져갈 때까지 남는다.
  useEffect(() => () => discardPreparedTemplateStart(), []);
  const visibleAiHistory = visiblePersonalAiHistory(aiHistory, userTemplates);
  const hasPersonalItems = Boolean(recentWork) || userTemplates.length > 0 || visibleAiHistory.length > 0;
  // 최근 작업과 저장 목록이 모두 읽힌 뒤에야 "내 템플릿" 구역을 그린다(순서가 바뀌며 흔들리지 않게).
  const isPersonalResolved = isRecentWorkResolved && isUserTemplatesResolved;

  // 카드 목록은 cardPreviewPath만 받아 두므로, 모달을 열면 채팅 배경·말풍선 같은 상세 에셋의
  // 서명 URL을 그때 발급한다. 그 사이 프리뷰를 그리면 URL이 없는 슬롯이 base 템플릿 기본
  // 에셋으로 떨어져 어피치가 잠깐 스친다. URL을 받고 핵심 이미지를 브라우저에 올린 뒤에야
  // 준비됨으로 표시하고, 그전에는 스켈레톤을 보여 준다.
  useEffect(() => {
    const selected = selectedGalleryTemplate;
    if (selected?.kind !== "system") return;

    // 구워 둔 화면이 4개 다 있으면 원본 에셋을 받을 이유가 없다. 원본 서명도 건너뛴다.
    // 모달 한 번에 8MB 가까이 나가던 것이 여기서 사라진다.
    const bakedScreens = resolveScreenImages(selected.previewTemplate);
    if (hasEveryScreenImage(bakedScreens)) {
      let bakedActive = true;
      setDetailPreviewReadyId(null);

      void (async () => {
        // 첫 화면만 기다렸다가 연다. 나머지 셋은 배경에서 받아 두므로 화면을 넘길 때
        // 빈 프레임이 스치지 않는다. 4장을 다 기다리면 모달이 그만큼 늦게 열린다.
        const [first, ...rest] = previewScreens.map(({ id }) => bakedScreens?.[id]).filter((url): url is string => Boolean(url));
        try {
          await preloadPreviewImages([first]);
        } finally {
          if (bakedActive) setDetailPreviewReadyId(selected.id);
        }
        if (bakedActive && rest.length > 0) void preloadPreviewImages(rest);
      })();

      return () => {
        bakedActive = false;
      };
    }

    let active = true;
    setDetailPreviewReadyId(null);

    void (async () => {
      try {
        const urls = await createSystemTemplatePreviewUrls([selected.previewTemplate], systemUploadPreviewUrls, { includeDetails: true });
        if (!active) return;
        setSystemUploadPreviewUrls(urls);
        const visual = createSystemTemplatePreviewVisual({
          template: selected.baseTemplate,
          platform: selected.previewTemplate.platform,
          summary: selected.previewTemplate,
          signedUrls: urls,
        });
        await preloadPreviewImages(getCorePreviewImageUrls(visual));
      } catch (error) {
        // 이미지를 못 받아도 프리뷰 자체는 열려야 한다. 색상과 받은 것만으로 그린다.
        console.error(error);
      } finally {
        if (active) setDetailPreviewReadyId(selected.id);
      }
    })();

    return () => { active = false; };
  }, [selectedGalleryTemplateId]);

  useEffect(() => {
    return () => {
      releasePreviewUrls(userTemplatePreviewUrls);
    };
  }, [userTemplatePreviewUrls]);

  const aiHistoryPreviewUrls = aiHistoryPreview?.urls;
  useEffect(() => () => releasePreviewUrls(aiHistoryPreviewUrls), [aiHistoryPreviewUrls]);
  useEffect(() => () => aiHistoryPreviewControllerRef.current?.abort(), []);

  useEffect(() => {
    return () => {
      releaseNestedPreviewUrls(userTemplateCardPreviewUrlsRef.current);
      userTemplateCardPreviewUrlsRef.current = {};
    };
  }, []);

  // 목록 썸네일만 정리한다. 최근 작업 것은 그쪽 effect가 자기 cleanup에서 해제한다.
  useEffect(() => {
    return () => {
      revokeObjectUrls(userTemplateCardThumbnailUrlsRef.current);
    };
  }, []);

  useEffect(() => {
    let active = true;
    let previewUrls: Record<string, string> = {};
    void readAutosaveDraft("user")
      .then(async (record) => {
        if (!active || !record) return;
        const previewRecord = autosaveToUserTemplateRecord(record);
        setRecentWork(record);
        previewRecord.uploads = await preparePersonalPreviewUploads(previewRecord.uploads, record.draft.remoteUploadRefs);
        if (!active) return;
        previewUrls = createUserTemplatePreviewUrls(previewRecord);
        const baseTemplate = themeTemplates.find((template) => template.id === previewRecord.templateId) ?? themeTemplates[0];
        setRecentWorkVisual(createUserTemplatePreviewVisual(previewRecord, baseTemplate, previewUrls));
        // CSS 목업을 먼저 보여 준 뒤, 갤러리 카드와 같은 합성 썸네일을 구워지는 대로 얹는다.
        void bakeUserTemplateCardThumbnail(previewRecord).then((objectUrl) => {
          if (!objectUrl) return;
          // 화면을 이미 떠났으면 이 URL은 아무도 쓰지 않는다. 그대로 두면 해제되지 않는다.
          if (!active) {
            URL.revokeObjectURL(objectUrl);
            return;
          }
          recentWorkThumbnailUrlRef.current = objectUrl;
          setRecentWorkVisual((current) => (current ? { ...current, cardPreviewImage: objectUrl } : current));
        });
      })
      .catch((error) => {
        console.error(error);
        if (active) setNotice("최근 작업을 불러오지 못했어요.");
      })
      .finally(() => {
        if (active) setIsRecentWorkResolved(true);
      });
    return () => {
      active = false;
      releasePreviewUrls(previewUrls);
      if (recentWorkThumbnailUrlRef.current) {
        URL.revokeObjectURL(recentWorkThumbnailUrlRef.current);
        recentWorkThumbnailUrlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    let active = true;
    const loadUserTemplateSummaries = async () => {
      try {
        // 목록 요약과 카드 렌더가 같은 레코드를 쓴다. 한 번만 읽고 요약을 파생시킨다.
        const records = await listUserTemplateRecords();
        if (!active) return;
        setUserTemplatesFailed(false);
        setUserTemplates(records.map(toUserTemplateSummary));
        setIsUserTemplatesResolved(true);
        const nextUrls: Record<string, Record<string, string>> = {};
        const nextVisuals: Record<string, TemplatePreviewVisual> = {};
        const previewRecords = await Promise.all(records.map(async (record) => ({ ...record, uploads: await preparePersonalPreviewUploads(record.uploads) })));
        if (!active) return;
        for (const record of previewRecords) {
          const baseTemplate = themeTemplates.find((template) => template.id === record.templateId) ?? themeTemplates[0];
          const urls = createUserTemplatePreviewUrls(record);
          nextUrls[record.id] = urls;
          nextVisuals[record.id] = createUserTemplatePreviewVisual(record, baseTemplate, urls);
        }
        // 참조를 세므로 정확히 한 번만 해제해야 한다. 두 번 실행될 수 있는 setState updater 안에서 하지 않는다.
        releaseNestedPreviewUrls(userTemplateCardPreviewUrlsRef.current);
        userTemplateCardPreviewUrlsRef.current = nextUrls;
        setUserTemplateCardVisuals(nextVisuals);
        // 이 ref에는 목록이 만든 것만 들어 있다. 최근 작업 썸네일은 별도 ref가 소유하므로 여기서 죽지 않는다.
        revokeObjectUrls(userTemplateCardThumbnailUrlsRef.current);
        userTemplateCardThumbnailUrlsRef.current = {};
        // CSS 목업을 먼저 보여 준 뒤, 갤러리 카드와 같은 합성 썸네일을 구워지는 대로 하나씩 얹는다.
        void Promise.all(
          previewRecords.map(async (record) => {
            const objectUrl = await bakeUserTemplateCardThumbnail(record);
            if (!objectUrl) return;
            // 화면을 이미 떠났으면 이 URL은 아무도 쓰지 않는다. 그대로 두면 해제되지 않는다.
            if (!active) {
              URL.revokeObjectURL(objectUrl);
              return;
            }
            userTemplateCardThumbnailUrlsRef.current[record.id] = objectUrl;
            setUserTemplateCardVisuals((current) => (current[record.id] ? { ...current, [record.id]: { ...current[record.id], cardPreviewImage: objectUrl } } : current));
          }),
        );
      } catch (error) {
        console.error(error);
        if (active) {
          setUserTemplates([]);
          releaseNestedPreviewUrls(userTemplateCardPreviewUrlsRef.current);
          userTemplateCardPreviewUrlsRef.current = {};
          setUserTemplateCardVisuals({});
          setUserTemplatesFailed(true);
          setIsUserTemplatesResolved(true);
        }
      }
    };

    void loadUserTemplateSummaries();

    return () => {
      active = false;
    };
  }, [userTemplatesReload]);

  useEffect(() => {
    let active = true;
    systemTemplateRepository
      .listPage({ limit: 12, publicOnly: true })
      .then(async (page) => {
        const previewUrls = await createSystemTemplatePreviewUrls(page.items, systemUploadPreviewUrls);
        if (active) {
          setSystemTemplatesFailed(false);
          setSystemTemplates(page.items);
          setSystemTemplateCursor(page.nextCursor);
          setSystemUploadPreviewUrls(previewUrls);
        }
      })
      .catch((error) => {
        console.error(error);
        if (active) {
          setSystemTemplates([]);
          setSystemTemplatesFailed(true);
        }
      })
      .finally(() => {
        if (active) setIsSystemTemplatesLoading(false);
      });

    return () => {
      active = false;
    };
    // 다시 시도할 때만 다시 받는다. 받은 서명 URL이 바뀌었다고 목록을 새로 부르지 않는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [systemTemplatesReload]);

  const loadMoreSystemTemplates = async () => {
    if (!systemTemplateCursor || isLoadingMoreTemplates) return;
    try {
      setIsLoadingMoreTemplates(true);
      setLoadMoreFailed(false);
      const page = await systemTemplateRepository.listPage({ cursor: systemTemplateCursor, limit: 12, publicOnly: true });
      const previewUrls = await createSystemTemplatePreviewUrls(page.items, systemUploadPreviewUrls);
      setSystemTemplates((current) => [...current, ...page.items.filter((item) => !current.some((existing) => existing.id === item.id))]);
      setSystemTemplateCursor(page.nextCursor);
      setSystemUploadPreviewUrls(previewUrls);
    } catch (error) {
      console.error(error);
      setLoadMoreFailed(true);
    } finally {
      setIsLoadingMoreTemplates(false);
    }
  };

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 2800);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedAiConcept(aiPromptConcept), 200);
    return () => window.clearTimeout(timer);
  }, [aiPromptConcept]);

  const aiSuggestions = useMemo<TemplateAiSuggestion[]>(() => {
    if (!showAiPromptBar || !debouncedAiConcept.trim()) return [];
    const systemItems = galleryTemplates.filter(
      (item): item is (typeof galleryTemplates)[number] & { kind: "system" } => item.kind === "system",
    );
    const matched = matchTemplatesByConcept(
      debouncedAiConcept,
      systemItems.map((item) => ({
        id: item.id,
        title: item.title,
        description: item.description,
        tags: item.previewTemplate.tags ?? [],
        bundleId: item.bundleId,
      })),
      3,
    );
    const byId = new Map(systemItems.map((item) => [item.id, item]));
    return matched
      .map((entry) => {
        const found = byId.get(entry.id);
        return found ? { id: found.id, title: found.title, visual: found.visual } : null;
      })
      .filter((item): item is TemplateAiSuggestion => item !== null);
  }, [debouncedAiConcept, galleryTemplates, showAiPromptBar]);

  useEffect(() => {
    if (!showAiPromptBar || aiSuggestions.length === 0) return;
    const trackingKey = `${debouncedAiConcept.trim()}::${aiSuggestions.map((item) => item.id).join(",")}`;
    if (lastShownSuggestionKeyRef.current === trackingKey) return;
    lastShownSuggestionKeyRef.current = trackingKey;
    trackAnalyticsEvent("ai_prompt_suggestions_shown", { count: aiSuggestions.length });
  }, [aiSuggestions, debouncedAiConcept, showAiPromptBar]);

  const getAiIdempotencyKey = (concept: string, files: File[], quality: number, styleTemplateId?: string): string => {
    const signature = `${styleTemplateId ?? ""}::${quality}::${concept}::${files.map((f) => `${f.name}:${f.size}:${f.lastModified}`).join("|")}`;
    if (aiIdempotencyRef.current?.signature === signature) {
      return aiIdempotencyRef.current.key;
    }
    const suffix =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const key = `tpl-${suffix}`;
    aiIdempotencyRef.current = { signature, key };
    return key;
  };

  const runAiPromptSubmission = async (
    input: { concept: string; files: File[]; quality?: number; styleTemplateId?: string },
    autosaveAction?: ThemeStartPayload["autosaveAction"],
  ): Promise<boolean> => {
    const clickedAt = Date.now();
    const platform = readLastPlatform();
    if (!(await ensureConsent())) return false;
    const idempotencyKey = getAiIdempotencyKey(input.concept, input.files, AI_GENERATION_QUALITY, input.styleTemplateId);
    setIsSubmittingAiPrompt(true);
    setAiPromptError(null);

    try {
      const { jobId } = await createAiJob({
        platform,
        concept: input.concept,
        styleTemplateId: input.styleTemplateId,
        quality: AI_GENERATION_QUALITY,
        bubbleStructure: "auto",
        references: input.files,
        idempotencyKey,
      });
      trackAiGenerationStarted({ entry: "template_prompt", platform, has_references: input.files.length > 0, reference_count: input.files.length });
      writeAiStartHandoff({ jobId, concept: input.concept, platform, quality: AI_GENERATION_QUALITY, styleTemplateId: input.styleTemplateId }, clickedAt);
      launchTemplateStart(
        {
          payload: { templateId: "basic", platform, editMode: "user" },
          analytics: { templateKey: "basic", templateSource: "ai", platform },
        },
        autosaveAction,
      );
      return true;
    } catch (cause) {
      const code = (cause instanceof AiEngineClientError ? cause.code : undefined) ?? "AI_PROMPT_FAILED";
      trackAnalyticsEvent("ai_prompt_failed", { code });
      // Refunded and closed server-side: the next attempt must use a fresh key, not hit a 409.
      aiIdempotencyRef.current = keyAfterFailure(aiIdempotencyRef.current, idempotencyKey, cause);
      if (cause instanceof AiEngineClientError && cause.status === 401) {
        setAiLoginOpen(true);
      } else if (cause instanceof AiEngineClientError && (cause.code === "ENGINE_NOT_CONFIGURED" || (cause.status === 403 && cause.code !== "AI_CONSENT_REQUIRED"))) {
        setAiPromptError("지금은 사용할 수 없어요.");
      } else {
        setAiPromptError(cause instanceof Error ? cause.message : "AI 테마 생성 요청에 실패했습니다.");
      }
      return false;
    } finally {
      setIsSubmittingAiPrompt(false);
    }
  };

  const handleAiPromptSubmit = async (input: { concept: string; files: File[]; quality?: number; styleTemplateId?: string }): Promise<boolean> => {
    if (isSubmittingAiPrompt) return false;
    setIsSubmittingAiPrompt(true);
    try {
      const response = await fetch("/api/session", { cache: "no-store" });
      if (!response.ok) throw new Error("session request failed");
      const session = await response.json() as { user?: unknown };
      if (!session.user) { setAiLoginOpen(true); return false; }
    } catch {
      setAiPromptError("로그인 상태를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.");
      return false;
    } finally {
      setIsSubmittingAiPrompt(false);
    }
    // 결과를 이어받을 편집기 기능이 꺼진 빌드에서는 작업을 생성하지 않는다.
    if (!roleDraftRead || !isAiSettingsFlagEnabled()) {
      setAiPromptError("지금은 사용할 수 없어요.");
      return false;
    }
    if (recentWork) {
      return new Promise<boolean>((resolve) => {
        setPendingAiSubmission({ concept: input.concept, files: input.files, quality: input.quality, styleTemplateId: input.styleTemplateId, resolve });
      });
    }
    return runAiPromptSubmission(input);
  };

  const handleOpenAiSuggestion = (id: string) => {
    const target = galleryTemplates.find((item) => item.id === id);
    const templateKey = target?.kind === "system" ? `system:${target.bundleId}` : id;
    trackAnalyticsEvent("ai_prompt_suggestion_opened", { template_key: templateKey });
    setSelectedGalleryTemplateId(id);
  };

  const launchTemplateStart = (startRequest: PendingTemplateStart, autosaveAction?: ThemeStartPayload["autosaveAction"]) => {
    // 이동하는 동안 한 번 더 누른 것은 같은 시작이다.
    if (getPhoneTransitionState() !== "idle") return;
    const { analytics, payload } = startRequest;
    trackAnalyticsEvent("template_started", {
      template_key: analytics.templateKey,
      template_source: analytics.templateSource,
      platform: analytics.platform,
    });
    // 최근 작업 결정이 끝난 새 시작만 준비물을 넘긴다. 이어하기와 AI 시작은 다른 내용을 연다.
    const isDecidedNewStart = isRecentWorkResolved && autosaveAction !== "resume" && analytics.templateSource !== "ai";
    if (!isDecidedNewStart) discardPreparedTemplateStart();
    const handoffId = isDecidedNewStart ? createTemplateStartHandoff(toStartTarget(startRequest), (isWanted) => loadStartResources(startRequest, isWanted), startRequest.screenId) : undefined;
    localStorage.setItem(templateStartStorageKey, JSON.stringify({ ...payload, ...(autosaveAction ? { autosaveAction } : {}), ...(handoffId ? { handoffId } : {}) }));
    if (startRequest.preferredSystemPlatform) rememberSystemStartPlatform(startRequest.preferredSystemPlatform, payload.platform);
    // 편집기가 가져가기 전에 떠나면 요청을 거둔다. 남겨 두면 다음 /edit 방문이 이 시작(replace 포함)을 이어 쓴다.
    if (handoffId) watchStartAbandon(() => discardPendingTemplateStart(handoffId));
    // 무엇을 열지 정해진 시작만 폰을 이어 준다. 스켈레톤이거나 만들지 못하면 그냥 이동한다.
    if (handoffId) beginPhoneTransition({ frame: isPreviewLoading ? null : phoneFrameRef.current, screenId: startRequest.screenId });
    router.push(payload.aiJobId ? aiJobEditPath(payload.aiJobId) : "/edit");
  };

  const requestTemplateStart = (startRequest: PendingTemplateStart) => {
    // 이동을 기다리는 중에는 선택창도 다시 열지 않는다. 붙들고 있는 폰에 가려지고, 어느 답도 실행되지 않는다.
    if (getPhoneTransitionState() !== "idle") return;
    if (recentWork) {
      setPendingTemplateStart(startRequest);
      return;
    }
    launchTemplateStart(startRequest);
  };

  const start = (template: ThemeTemplate, platform: ThemePlatform, screenId?: PreviewScreenId) => {
    requestTemplateStart({
      screenId,
      payload: { templateId: template.id, platform },
      analytics: { templateKey: template.id, templateSource: "base", platform },
    });
  };

  function createUserStartRequest(template: UserTemplateSummary, platform?: ThemePlatform): PendingTemplateStart {
    const useRoleStartPlatform = roleStart && Boolean(selectedUserTemplateRecord?.roleDraft);
    const startPlatform = useRoleStartPlatform && platform ? platform : template.platform;
    const source = userTemplateSourceRef.current;
    return {
      payload: { templateId: template.templateId, platform: startPlatform, userTemplateId: template.id, ...(useRoleStartPlatform ? { useRoleStartPlatform: true } : {}) },
      analytics: { templateKey: "user_template", templateSource: "user", platform: startPlatform },
      revision: template.updatedAt,
      ...(source?.id === template.id ? { userRecord: source } : {}),
    };
  }

  function startUserTemplate(template: UserTemplateSummary, platform?: ThemePlatform, screenId?: PreviewScreenId) {
    requestTemplateStart({ ...createUserStartRequest(template, platform), screenId });
  }

  function prepareStart(request: PendingTemplateStart) {
    if (prefersReducedData()) return;
    prepareTemplateStart(toStartTarget(request), (isWanted) => loadStartResources(request, isWanted));
  }

  const openUserTemplatePreview = async (template: UserTemplateSummary) => {
    try {
      setIsUserTemplatePreviewLoading(true);
      const record = await getUserTemplate(template.id);
      if (!record) {
        setNotice("내 템플릿을 찾지 못했습니다.");
        return;
      }
      const previewRecord = { ...record, uploads: await preparePersonalPreviewUploads(record.uploads) };
      // 떠난 뒤에 URL을 획득하면 놓아 줄 쪽이 없다.
      if (!isMountedRef.current) return;
      userTemplateSourceRef.current = record;
      setSelectedGalleryTemplateId(null);
      setSelectedUserTemplateRecord(previewRecord);
      setUserTemplatePreviewUrls(createUserTemplatePreviewUrls(previewRecord));
    } catch (error) {
      console.error(error);
      setNotice("내 템플릿 미리보기를 불러오지 못했습니다.");
    } finally {
      setIsUserTemplatePreviewLoading(false);
    }
  };

  const openRecentWorkPreview = () => {
    closePreview();
    setIsRecentWorkPreviewOpen(true);
  };

  /** 모달을 먼저 열고, 결과를 받아 조립하는 동안은 폰 자리에 준비 화면을 보인다. */
  const openAiHistoryPreview = async (item: AiHistoryDto) => {
    closePreview();
    const platform = readLastPlatform();
    const controller = new AbortController();
    aiHistoryPreviewControllerRef.current = controller;
    setAiHistoryPreview({ item, platform, record: null, urls: {} });
    try {
      const record = await loadAiHistoryRecord(item, platform, controller.signal);
      if (controller.signal.aborted) return;
      setAiHistoryPreview({ item, platform, record, urls: createUserTemplatePreviewUrls(record) });
    } catch (error) {
      if (controller.signal.aborted) return;
      console.error(error);
      closePreview();
      setNotice("AI 테마를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.");
    }
  };

  function startAiHistory(item: AiHistoryDto, platform: ThemePlatform) {
    if (!item.engineJobId) return;
    requestTemplateStart({
      payload: { templateId: "basic", platform, editMode: "user", aiJobId: item.engineJobId },
      analytics: { templateKey: "ai_history", templateSource: "ai", platform },
    });
  }

  const closePreview = () => {
    aiHistoryPreviewControllerRef.current?.abort();
    aiHistoryPreviewControllerRef.current = null;
    setAiHistoryPreview(null);
    setIsRecentWorkPreviewOpen(false);
    cancelPhoneTransition();
    discardPreparedTemplateStart();
    userTemplateSourceRef.current = null;
    setSelectedGalleryTemplateId(null);
    setSelectedUserTemplateRecord(null);
    setUserTemplatePreviewUrls({});
  };

  function createSystemStartRequest(item: Extract<GalleryTemplateItem, { kind: "system" }>, platform: ThemePlatform): PendingTemplateStart | undefined {
    const variant = selectStartVariant(item.variants, platform, item.previewTemplate, roleStart);
    if (!variant) return undefined;
    const bundleId = variant.bundleId ?? variant.id;
    return {
      payload: { templateId: variant.baseTemplateId, platform: variant.platform, systemTemplateId: variant.id, systemTemplateBundleId: bundleId, editMode: "user" },
      analytics: { templateKey: `system:${bundleId}`, templateSource: "system", platform: variant.platform },
      revision: variant.updatedAt,
      ...(roleStart ? { preferredSystemPlatform: platform } : {}),
    };
  }

  function continueRecentWork() {
    if (!recentWork) return;
    launchTemplateStart({
      payload: {
        templateId: recentWork.source.templateId,
        platform: recentWork.source.platform,
        userTemplateId: recentWork.source.activeUserTemplate?.id,
        systemTemplateId: getSystemVariantIdForPlatform(recentWork.source.activeSystemTemplate, recentWork.source.platform),
        systemTemplateBundleId: recentWork.source.systemTemplateBundleId ?? recentWork.source.activeSystemTemplate?.bundleId,
        editMode: "user",
      },
      analytics: { templateKey: "recent_work", templateSource: "user", platform: recentWork.source.platform },
    }, "resume");
  }

  const startSelectedTemplate = () => {
    if (!pendingTemplateStart) return;
    setPendingTemplateStart(null);
    launchTemplateStart(pendingTemplateStart, "replace");
  };

  // 답하지 않고 닫으면 보던 미리보기로 돌아간다.
  const cancelTemplateStart = () => setPendingTemplateStart(null);

  useEffect(() => {
    if (selectedGalleryTemplate) {
      const platform = selectedGalleryTemplate.kind === "system" ? selectedGalleryTemplate.previewTemplate.platform : undefined;
      const key = `${selectedGalleryTemplate.kind}:${selectedGalleryTemplate.id}:${platform ?? "not_selected"}`;
      if (viewedTemplateRef.current === key) return;
      viewedTemplateRef.current = key;
      const templateKey = selectedGalleryTemplate.kind === "system" ? `system:${selectedGalleryTemplate.bundleId}` : selectedGalleryTemplate.baseTemplate.id;
      trackAnalyticsEvent("template_viewed", { template_key: templateKey, template_source: selectedGalleryTemplate.kind, ...(platform ? { platform } : {}) });
    } else {
      viewedTemplateRef.current = null;
    }
  }, [selectedGalleryTemplate]);

  useEffect(() => {
    if (selectedUserTemplateRecord) {
      const key = `user:${selectedUserTemplateRecord.id}:${selectedUserTemplateRecord.platform}`;
      if (viewedTemplateRef.current === key) return;
      viewedTemplateRef.current = key;
      trackAnalyticsEvent("template_viewed", { template_key: "user_template", template_source: "user", platform: selectedUserTemplateRecord.platform });
    }
  }, [selectedUserTemplateRecord]);

  async function handleDeleteUserTemplate(template: UserTemplateSummary) {
    const confirmed = window.confirm(`"${template.name}" 템플릿을 삭제하시겠습니까?`);
    if (!confirmed) return;

    try {
      await deleteUserTemplate(template.id);
      setUserTemplates((current) => current.filter((item) => item.id !== template.id));
      releasePreviewUrls(userTemplateCardPreviewUrlsRef.current[template.id]);
      delete userTemplateCardPreviewUrlsRef.current[template.id];
      setUserTemplateCardVisuals((current) => {
        const next = { ...current };
        delete next[template.id];
        return next;
      });
      const thumbnailUrl = userTemplateCardThumbnailUrlsRef.current[template.id];
      if (thumbnailUrl) {
        URL.revokeObjectURL(thumbnailUrl);
        delete userTemplateCardThumbnailUrlsRef.current[template.id];
      }
      closePreview();
      setNotice("내 템플릿을 삭제했어요.");
    } catch (error) {
      console.error(error);
      setNotice("템플릿을 삭제하지 못했어요. 다시 시도해 주세요.");
    }
  }

  return (
    <main className="relative min-h-screen overflow-x-clip bg-[var(--tt-canvas)] text-[var(--color-on-background)]">
      {consentDialog}
      <SiteHeader currentPath="/template" appTitle={{ theme: "템플릿", ai: "AI 만들기", personal: "내 테마" }[activeGalleryTab]} />

      <div className="grid gap-8 px-5 py-8 app:gap-6 app:px-4 app:py-4 mx-auto max-w-7xl md:px-8 md:py-10">
        <InAppBrowserNotice ready={isRecentWorkResolved} hasRecentWork={Boolean(recentWork)} />


        {notice ? (
          <div role="status" className="fixed inset-x-4 bottom-[calc(var(--app-tab-bar-height,0px)+max(1rem,env(safe-area-inset-bottom)))] z-[100] mx-auto flex max-w-xl items-center gap-3 rounded-[var(--tt-radius-control)] border border-[var(--tt-line)] bg-[var(--tt-surface)] py-1 pl-4 pr-1 text-sm font-medium text-[var(--color-on-surface-variant)] shadow-tt-card">
            <span className="flex-1">{notice}</span><button type="button" aria-label="알림 닫기" className="grid size-11 shrink-0 place-items-center" onClick={() => setNotice(null)}><X className="size-4" aria-hidden="true" /></button>
          </div>
        ) : null}

        {showAiPromptBar ? (
          <div className="contents" hidden={isAndroidPlayApp && activeGalleryTab !== "ai"}>
          <TemplateAiPromptBar
            templateSelection={templateSelection}
            initialConcept={initialAiConcept}
            platform={readLastPlatform()}
            busy={isSubmittingAiPrompt}
            error={aiPromptError}
            suggestions={activeGalleryTab === "theme" ? aiSuggestions : []}
            onConceptChange={(next) => {
              setAiPromptConcept(next);
              if (aiPromptError) setAiPromptError(null);
            }}
            onSubmit={handleAiPromptSubmit}
            onOpenSuggestion={handleOpenAiSuggestion}
          />
          </div>
        ) : null}

        {isAndroidPlayApp && activeGalleryTab === "personal" ? <div className="order-3"><AccountSavedThemes /></div> : null}

        {isPersonalResolved && activeGalleryTab === "personal" ? (
        <section {...tabPanel("personal")} className="order-2 grid gap-5">
          {isAndroidPlayApp ? <h2 className="-mb-2 text-base font-bold">이 휴대폰에서 편집한 테마</h2> : null}
          {userTemplatesFailed ? <ListLoadError onRetry={() => setUserTemplatesReload((count) => count + 1)} /> : null}
          {hasPersonalItems ? (
            <div className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-3 xl:gap-4">
              {recentWork ? (
                <TemplateCard
                  title="최근 작업"
                  onOpen={openRecentWorkPreview}
                  openLabel="최근 작업 미리보기"
                  mobileVisual={recentWorkVisual ? <TemplateVisualPreview visual={recentWorkVisual} size="thumb" /> : <div className="aspect-[16/15] rounded-[12px] bg-[var(--tt-surface-quiet)]" />}
                  desktopVisual={recentWorkVisual ? <TemplateVisualPreview visual={recentWorkVisual} size="card" /> : <div className="aspect-[16/15] rounded-[20px] bg-[var(--tt-surface-quiet)]" />}
                  desktopContent={<RecentWorkDesktopContent record={recentWork} />}

                />
              ) : null}
              {userTemplates.map((template) => (
                <TemplateCard
                  key={template.id}
                  title={template.name}
                  onOpen={() => void openUserTemplatePreview(template)}
                  openLabel={`${template.name} 템플릿 확인`}
                  mobileVisual={
                    userTemplateCardVisuals[template.id] ? (
                      <TemplateVisualPreview visual={userTemplateCardVisuals[template.id]} size="thumb" />
                    ) : (
                      <div className="aspect-[16/15] animate-pulse rounded-[12px] bg-[var(--color-surface-low)]" />
                    )
                  }
                  desktopVisual={<UserTemplateDesktopVisual template={template} visual={userTemplateCardVisuals[template.id]} />}
                  desktopContent={<UserTemplateDesktopContent template={template} />}
                />
              ))}
              {visibleAiHistory.map((item) => {
                const title = aiHistoryTitle(item);
                // 모바일·데스크톱 자리 중 화면에 보이는 쪽만 뷰포트 진입을 알린다.
                const visual = <AiHistoryCardVisual thumbnail={aiHistoryThumbnails.thumbnails[item.jobId]} fallbackUrl={item.thumbnailUrl} onVisible={() => aiHistoryThumbnails.request(item)} />;
                return <TemplateCard key={item.jobId} title={title} openLabel={`${title} 미리보기`} onOpen={() => void openAiHistoryPreview(item)} mobileVisual={visual} desktopVisual={visual} desktopContent={<div className="flex items-center justify-between gap-2"><span className="truncate font-bold">{title}</span><ArrowRight className="size-4 shrink-0" aria-hidden="true" /></div>} />;
              })}
            </div>
          ) : userTemplatesFailed ? null : (
            <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm font-medium text-[var(--color-on-surface-variant)]">
              아직 저장된 템플릿이 없어요 ·
              <button
                type="button"
                className="inline-flex min-h-11 items-center gap-1 font-semibold text-[var(--color-on-surface)] underline-offset-4 hover:underline"
                onClick={() => openGalleryTab("theme")}
              >
                템플릿 보기
                <ArrowRight className="size-4" />
              </button>
            </p>
          )}
        </section>
        ) : null}

        {/* ===========템플릿 갤러리=========== */}
        <section className="order-1 grid gap-5">
          <div className="sm:border-b sm:border-tt-line">
            <div>
              {/* 상단 소개 문구를 없앴으므로 갤러리 제목이 페이지의 h1이다 */}
              <h1 className="sr-only">템플릿 갤러리</h1>
              {isAndroidPlayApp ? null : <GalleryTabs active={activeGalleryTab} ai={showAiPromptBar} onChange={(tab, method) => { if (tab !== activeGalleryTab) trackAiInteraction("template_tab_changed", { tab, from_tab: activeGalleryTab, method }); openGalleryTab(tab); }} />}
            </div>
          </div>

          {showAiPromptBar ? <div {...tabPanel("ai")} hidden={activeGalleryTab !== "ai"}>
            {aiPromptTemplates.length === 0 ? <p className="py-10 text-center text-sm font-medium text-tt-ink-muted">공개된 AI 템플릿이 없어요</p> : null}
            <div className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-3 xl:gap-4">
              {aiPromptTemplates.map((template, position) => {
                // eslint-disable-next-line @next/next/no-img-element
                const visual = <img src={template.thumbnail} alt="" className="aspect-[16/15] w-full object-cover" />;
                return (
                  <TemplateCard
                    key={template.id}
                    title={template.title}
                    openLabel={template.title}
                    disabled={isSubmittingAiPrompt}
                    onOpen={() => { trackAiInteraction("ai_template_card_selected", { template_key: template.id, ...(template.styleTemplateId ? { style_template_id: template.styleTemplateId } : {}), position: position + 1, is_repeat: selectedAiCards.current.has(template.id) }); selectedAiCards.current.add(template.id); aiModalSessionRef.current += 1; setAiPromptError(null); setSelectedAiTemplate(template); }}
                    framedVisual
                    mobileVisual={visual}
                    desktopVisual={visual}
                    desktopContent={<GalleryTemplateDesktopContent template={{ title: template.title, description: "" }} />}
                  />
                );
              })}
            </div>
          </div> : null}
          <div {...tabPanel("theme")} hidden={activeGalleryTab !== "theme"}>
          <div className="grid gap-5">
          <div className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-3 xl:gap-4">
            {showLocalTemplate(process.env.NODE_ENV, process.env.NEXT_PUBLIC_SUPABASE_URL, isSystemTemplatesLoading, systemTemplates.length) ? (
              <button type="button" onClick={() => router.push("/edit")} className="rounded-2xl border border-tt-line p-5 text-left hover:bg-tt-surface-quiet">
                <strong>로컬 테스트 템플릿</strong>
                <p>로컬 개발 서버 전용 — 클릭하면 /edit 편집기로 바로 이동합니다</p>
              </button>
            ) : null}
            {galleryTemplates.map((template) => (
              <TemplateCard
                key={template.id}
                title={template.title}
                onOpen={() => setSelectedGalleryTemplateId(template.id)}
                openLabel={`${template.title} 열기`}
                mobileVisual={<TemplateVisualPreview visual={template.visual} size="thumb" />}
                desktopVisual={<TemplateVisualPreview visual={template.visual} size="card" />}
                desktopContent={<GalleryTemplateDesktopContent template={template} />}
              />
            ))}
            {isSystemTemplatesLoading ? <TemplateGallerySkeletonCards count={5} /> : null}
          </div>
          {systemTemplatesFailed ? <ListLoadError onRetry={() => { setIsSystemTemplatesLoading(true); setSystemTemplatesReload((count) => count + 1); }} /> : null}
          {!systemTemplatesFailed && !isSystemTemplatesLoading && galleryTemplates.length === 0 ? (
            <p className="py-10 text-center text-sm font-medium text-[var(--color-on-surface-variant)]">공개된 템플릿이 없어요</p>
          ) : null}
          {loadMoreFailed ? <ListLoadError onRetry={() => void loadMoreSystemTemplates()} /> : null}
          {systemTemplateCursor && !loadMoreFailed ? (
            <button type="button" className="mx-auto min-h-11 rounded-full border border-[var(--color-outline-variant)] bg-[var(--tt-surface)] px-5 text-sm font-black text-[var(--color-on-surface)] transition hover:bg-[var(--color-surface-low)] disabled:opacity-50" onClick={() => void loadMoreSystemTemplates()} disabled={isLoadingMoreTemplates}>
              {isLoadingMoreTemplates ? "불러오는 중" : "템플릿 더 보기"}
            </button>
          ) : null}
          </div>
          </div>
        </section>
      </div>

      {selectedAiTemplate ? (
        <AiTemplateModal
          template={selectedAiTemplate}
          busy={isSubmittingAiPrompt}
          error={aiPromptError}
          suppressDismiss={aiLoginOpen || Boolean(pendingAiSubmission)}
          onClose={() => {
            aiModalSessionRef.current += 1;
            setSelectedAiTemplate(null);
            setAiPromptError(null);
          }}
          onGenerate={async (input) => {
            const sessionId = aiModalSessionRef.current;
            const targetTemplate = selectedAiTemplate;
            const ok = await handleAiPromptSubmit(input);
            if (aiModalSessionRef.current !== sessionId) return ok;
            if (ok) {
              trackAiInteraction("ai_prompt_submitted", {
                platform: readLastPlatform(),
                has_references: input.files.length > 0,
                reference_count: input.files.length,
                template_key: targetTemplate.id,
                ...(targetTemplate.styleTemplateId ? { style_template_id: targetTemplate.styleTemplateId } : {}),
                prompt_edited: input.concept !== targetTemplate.promptKo,
              });
              aiModalSessionRef.current += 1;
              setSelectedAiTemplate(null);
            }
            return ok;
          }}
          onEditPrompt={({ template, prompt, files, source }) => {
            aiModalSessionRef.current += 1;
            setSelectedAiTemplate(null);
            setAiPromptError(null);
            setTemplateSelection((previous) => ({
              template,
              revision: (previous?.revision ?? 0) + 1,
              source,
              promptOverride: prompt,
              ...(files.length > 0 ? { files } : {}),
            }));
          }}
        />
      ) : null}
      {previewModel ? (
        <TemplatePreviewModal
          preview={previewModel}
          roleStart={roleStart}
          phoneFrameRef={phoneFrameRef}
          // 내 템플릿은 파일이 이미 손에 있어 기다릴 게 없다. 시스템 템플릿만 상세 에셋을 기다린다.
          isPreviewLoading={isPreviewLoading}
          onClose={closePreview}
        />
      ) : null}
      {isUserTemplatePreviewLoading ? <TemplatePreviewLoadingOverlay /> : null}
      {pendingTemplateStart && recentWork ? (
        <AutosaveResumeDialog
          record={recentWork}
          onResume={() => { setPendingTemplateStart(null); continueRecentWork(); }}
          onStartNew={startSelectedTemplate}
          onClose={cancelTemplateStart}
        />
      ) : null}
      {pendingAiSubmission && recentWork ? (
        <AutosaveResumeDialog
          record={recentWork}
          onResume={() => {
            pendingAiSubmission.resolve(false);
            setPendingAiSubmission(null);
            continueRecentWork();
          }}
          onStartNew={() => {
            const sub = pendingAiSubmission;
            setPendingAiSubmission(null);
            void runAiPromptSubmission({ concept: sub.concept, files: sub.files, quality: sub.quality, styleTemplateId: sub.styleTemplateId }, "replace").then(sub.resolve);
          }}
          onClose={() => {
            pendingAiSubmission.resolve(false);
            setPendingAiSubmission(null);
          }}
        />
      ) : null}
      <Dialog.Root open={aiLoginOpen} onOpenChange={setAiLoginOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[110] bg-black/40" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-[111] w-[calc(100%-32px)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-tt-surface p-6 shadow-tt-dialog">
            <Dialog.Title className="text-lg font-bold">로그인이 필요해요</Dialog.Title>
            <Dialog.Description className="mt-2 text-sm leading-6 text-tt-ink-muted">AI 테마를 만들려면 로그인해 주세요. 로그인 후 입력한 내용을 다시 작성해 주세요.</Dialog.Description>
            <div className="mt-5 flex justify-end gap-2">
              <Dialog.Close asChild><button type="button" className="min-h-11 rounded-xl px-4 text-sm font-bold">취소</button></Dialog.Close>
              <button type="button" className="min-h-11 rounded-xl bg-tt-ink px-4 text-sm font-bold text-tt-surface" onClick={() => router.push(`/login?returnTo=${encodeURIComponent(window.location.pathname + window.location.search)}`)}>로그인</button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </main>
  );
}

function createGalleryTemplates(systemTemplates: SystemTemplateSummary[], uploadPreviewUrls: SignedUrlCache, isLoaded: boolean): GalleryTemplateItem[] {
  const basicTemplate = themeTemplates.find((template) => template.id === "basic") ?? themeTemplates[0];

  const systemItems: GalleryTemplateItem[] = groupSystemTemplateRecords(systemTemplates).map((bundle) => {
    const previewTemplate = bundle.variants.android ?? bundle.variants.ios!;
    const baseTemplate = themeTemplates.find((item) => item.id === previewTemplate.baseTemplateId) ?? basicTemplate;
    return {
      id: `system:${bundle.id}`,
      kind: "system" as const,
      title: previewTemplate.title,
      description: previewTemplate.description,
      badge: "시스템",
      baseTemplate,
      bundleId: bundle.id,
      variants: bundle.variants,
      previewTemplate,
      visual: createSystemTemplatePreviewVisual({
        template: baseTemplate,
        platform: previewTemplate.platform,
        summary: previewTemplate,
        signedUrls: uploadPreviewUrls,
      }),
    };
  });

  // 유저용 기본(default 태그) 템플릿을 목록 최상단으로 올린다. 정렬은 안정적이라
  // 나머지 항목은 저장된 순서를 유지한다.
  systemItems.sort((a, b) => Number(isDefaultGalleryItem(b)) - Number(isDefaultGalleryItem(a)));

  // 코드 base 템플릿은 시스템 템플릿을 구성하는 내부 기준값일 뿐 갤러리 상품이 아니다.
  // 공개 시스템 템플릿이 없으면 빈 상태를 보여주며 base를 사용자용 카드로 대체 노출하지 않는다.
  return isLoaded ? systemItems : [];
}

function isDefaultGalleryItem(item: GalleryTemplateItem): boolean {
  return item.kind === "system" && isDefaultSystemTemplate(item.previewTemplate.tags);
}

/**
 * 이미지를 브라우저에 올려 둔다. 어떤 이유로든 실패하면 그냥 넘어간다.
 *
 * 한 장이 404나 만료로 실패했다고 모달 전체를 붙잡아 둘 이유는 없다. 그 슬롯만 비어 보이고
 * 나머지는 정상으로 뜨는 편이 낫다. decode()는 디코딩까지 끝내므로 첫 페인트가 밀리지 않는다.
 */
function preloadPreviewImages(urls: string[]) {
  return Promise.all(
    urls.map(
      (url) =>
        new Promise<void>((resolve) => {
          const image = new Image();
          image.onload = () => {
            void image.decode().then(() => resolve(), () => resolve());
          };
          image.onerror = () => resolve();
          image.src = url;
        }),
    ),
  );
}

function toStartTarget({ payload, preferredSystemPlatform, revision }: PendingTemplateStart): TemplateStartTarget {
  return {
    mode: "user",
    baseTemplateId: payload.templateId,
    platform: payload.platform,
    preferredPlatform: preferredSystemPlatform ?? payload.platform,
    systemTemplateId: payload.systemTemplateId,
    systemTemplateBundleId: payload.systemTemplateBundleId,
    userTemplateId: payload.userTemplateId,
    revision,
  };
}

function loadStartResources({ payload, userRecord }: PendingTemplateStart, isWanted: () => boolean): TemplateStartResources {
  if (payload.systemTemplateId) return loadSystemTemplateStart(payload.systemTemplateId, isWanted);
  return userRecord ? loadUserTemplateStart(userRecord) : {};
}

function createUserTemplatePreviewUrls(record: UserTemplateRecord) {
  const urls: Record<string, string> = {};
  for (const entries of Object.values(record.uploads)) {
    for (const entry of entries ?? []) {
      // catalog 참조만 있는 항목은 원격 preview URL을 그대로 쓴다. 공유 캐시에 없는 주소라 `releaseSharedImageUrl`이 무시한다.
      if (!entry.file) {
        if (entry.catalog?.previewUrl) urls[entry.id] = entry.catalog.previewUrl;
        continue;
      }
      urls[entry.id] = acquireSharedImageUrl(entry.file);
    }
  }
  return urls;
}

function revokeObjectUrls(urls: Record<string, string> | undefined) {
  Object.values(urls ?? {}).forEach((url) => URL.revokeObjectURL(url));
}

/** `createUserTemplatePreviewUrls`가 획득한 참조를 놓는다. 마지막 소비자가 놓을 때만 실제로 revoke된다. */
function releasePreviewUrls(urls: Record<string, string> | undefined) {
  Object.values(urls ?? {}).forEach(releaseSharedImageUrl);
}

function releaseNestedPreviewUrls(urls: Record<string, Record<string, string>>) {
  Object.values(urls).forEach(releasePreviewUrls);
}

function autosaveToUserTemplateRecord(record: EditorAutosaveDraft): UserTemplateRecord {
  return {
    id: record.id,
    name: "최근 작업",
    templateId: record.source.templateId,
    platform: record.source.platform,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    colors: record.draft.colors,
    uploads: record.draft.uploads,
    candidateSelections: record.draft.candidateSelections,
    bubbleEdits: {
      geometry: record.draft.bubbleGeometry,
      markers: record.draft.bubbleMarkers,
      insets: record.draft.bubbleInsets,
      stretch: record.draft.bubbleStretch,
      flipX: record.draft.bubbleFlipX ?? {},
    },
    bubbleBodyStyle: record.draft.bubbleBodyStyle,
    bubbleDesigns: record.draft.bubbleDesigns,
    bubbleDecorationSources: record.draft.bubbleDecorationSources,
  };
}

function createRecordPreviewVisual(record: UserTemplateRecord, urls: Record<string, string> = {}): TemplatePreviewVisual {
  return createUserTemplatePreviewVisual(record, themeTemplates.find((template) => template.id === record.templateId) ?? themeTemplates[0], urls);
}

/** 결과를 받기 전 모달의 자리. 폰 안은 준비 화면이 덮으므로 플랫폼만 의미가 있다. */
function emptyPreviewRecord(platform: ThemePlatform): UserTemplateRecord {
  return { id: "", name: "", templateId: "basic", platform, createdAt: 0, updatedAt: 0, colors: {}, uploads: {}, candidateSelections: {}, bubbleEdits: { geometry: {}, markers: {}, insets: {}, stretch: {}, flipX: {} } };
}

/** 플랫폼이 정해진 작업(최근 작업·AI 이력)의 미리보기. 다른 카드와 같은 모달을 쓰고 버튼만 하나다. */
function createContinuePreviewModel(title: string, visual: TemplatePreviewVisual, onContinue: () => void): TemplatePreviewModel {
  return {
    title,
    eyebrow: "이어서 편집",
    closeLabel: "닫기",
    androidLabel: "이어서 편집",
    iosLabel: "이어서 편집",
    visual,
    availablePlatforms: [visual.platform],
    onStart: onContinue,
    continueAction: { label: "이어서 편집", onContinue },
  };
}

function createUserTemplatePreviewModel(record: UserTemplateRecord, uploadPreviewUrls: Record<string, string>, onStart: (template: UserTemplateSummary, platform: ThemePlatform, screenId?: PreviewScreenId) => void, onIntent: (template: UserTemplateSummary, platform: ThemePlatform) => void, onDelete: (template: UserTemplateSummary) => void): TemplatePreviewModel {
  const baseTemplate = themeTemplates.find((template) => template.id === record.templateId) ?? themeTemplates[0];
  const visual = createUserTemplatePreviewVisual(record, baseTemplate, uploadPreviewUrls);
  const summary: UserTemplateSummary = {
    id: record.id,
    name: record.name,
    templateId: record.templateId,
    platform: record.platform,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    uploadCount: Object.values(record.uploads).reduce((count, entries) => count + (entries?.length ?? 0), 0),
    colorCount: Object.values(record.colors).filter(Boolean).length,
  };

  return {
    title: record.name,
    eyebrow: "내 템플릿 미리보기",
    closeLabel: "닫기",
    androidLabel: record.platform === "android" ? "Android 편집 계속하기" : "Android 사용 불가",
    iosLabel: record.platform === "ios" ? "iOS 편집 계속하기" : "iOS 사용 불가",
    visual,
    availablePlatforms: [record.platform],
    onStart: (platform, screenId) => onStart(summary, platform, screenId),
    onIntent: (platform) => onIntent(summary, platform),
    onDelete: () => onDelete(summary),
    deleteLabel: "삭제",
  };
}

function createUserTemplatePreviewVisual(record: UserTemplateRecord, template: ThemeTemplate, uploadPreviewUrls: Record<string, string>): TemplatePreviewVisual {
  const slots = getThemeSlots(record.platform);
  const templateId = template.id;

  return {
    platform: record.platform,
    chatBackgroundColor: resolveUserTemplateColor(slots, "chat_background_color", record, template, template.defaults.chatBackground),
    mainBackgroundColor: resolveUserTemplateColor(slots, "main_background_color", record, template, template.defaults.mainBackground),
    tabBackgroundColor: resolveUserTemplateColor(slots, "tab_background", record, template, template.defaults.tabBackground),
    myBubbleTextColor: resolveUserTemplateColor(slots, "chat_bubble_me_color", record, template, template.defaults.mainTitle),
    friendBubbleTextColor: resolveUserTemplateColor(slots, "chat_bubble_you_color", record, template, template.defaults.mainTitle),
    myBubbleFillColor: template.defaults.myBubble,
    friendBubbleFillColor: template.defaults.friendBubble,
    chatBackgroundImage: resolveUserTemplateImage(slots, "chat_background", record, templateId, template, uploadPreviewUrls),
    mainBackgroundImage: resolveUserTemplateImage(slots, "main_background", record, templateId, template, uploadPreviewUrls),
    tabBackgroundImage: resolveUserTemplateImage(slots, "tab_background_image", record, templateId, template, uploadPreviewUrls),
    myBubbleImage: resolveUserTemplateImage(slots, "bubble_me_1", record, templateId, template, uploadPreviewUrls),
    friendBubbleImage: resolveUserTemplateImage(slots, "bubble_you_1", record, templateId, template, uploadPreviewUrls),
    myBubbleGeometry: record.bubbleEdits.geometry[findSlotByRole(slots, "bubble_me_1")?.id ?? ""],
    myBubbleStretch: record.bubbleEdits.stretch[findSlotByRole(slots, "bubble_me_1")?.id ?? ""],
    myBubbleInsets: record.bubbleEdits.insets[findSlotByRole(slots, "bubble_me_1")?.id ?? ""],
    myBubbleMarkers: record.bubbleEdits.markers[findSlotByRole(slots, "bubble_me_1")?.id ?? ""],
    friendBubbleGeometry: record.bubbleEdits.geometry[findSlotByRole(slots, "bubble_you_1")?.id ?? ""],
    friendBubbleStretch: record.bubbleEdits.stretch[findSlotByRole(slots, "bubble_you_1")?.id ?? ""],
    friendBubbleInsets: record.bubbleEdits.insets[findSlotByRole(slots, "bubble_you_1")?.id ?? ""],
    friendBubbleMarkers: record.bubbleEdits.markers[findSlotByRole(slots, "bubble_you_1")?.id ?? ""],
    profileImage: resolveUserTemplateImage(slots, "profile_image_1", record, templateId, template, uploadPreviewUrls),
    mainHeaderColor: resolveUserTemplateColor(slots, "main_header_color", record, template, template.defaults.mainHeader),
    mainHeaderForegroundColor: resolveUserTemplateColor(slots, "main_header_foreground_color", record, template, template.defaults.mainTitle),
    bodyCellColor: resolveUserTemplateColor(slots, "main_body_cell_color", record, template, template.defaults.mainBackground),
    titleColor: resolveUserTemplateColor(slots, "main_title_color", record, template, template.defaults.mainTitle),
    descriptionColor: resolveUserTemplateColor(slots, "main_description_color", record, template, template.defaults.mainBody),
    sectionTitleColor: resolveUserTemplateColor(slots, "main_section_title_color", record, template, template.defaults.mainTitle),
    bodyCellBorderColor: resolveUserTemplateColor(slots, "main_body_cell_border_color", record, template, template.defaults.mainBody),
    unreadColor: resolveUserTemplateColor(slots, "chat_unread_count_color", record, template, template.accent),
    profileImage2: resolveUserTemplateImage(slots, "profile_image_2", record, templateId, template, uploadPreviewUrls),
    profileImage3: resolveUserTemplateImage(slots, "profile_image_3", record, templateId, template, uploadPreviewUrls),
    profileImageFull: resolveUserTemplateImage(slots, "profile_image_full_1", record, templateId, template, uploadPreviewUrls),
    tabIcons: buildTabIconUrls((role) => resolveUserTemplateImage(slots, role, record, templateId, template, uploadPreviewUrls)),
  };
}

function resolveUserTemplateColor(slots: ThemeAssetSlot[], role: ThemeResourceRole, record: UserTemplateRecord, template: ThemeTemplate, fallback: string) {
  const resolve = (readRole: ThemeResourceRole) => {
    const slot = findSlotByRole(slots, readRole);
    return getResolvedColor(slot, record.colors, record.candidateSelections, template.id, template, slots);
  };
  return resolvePlatformPreviewColor(resolve, role, fallback, record.platform);
}

function resolveUserTemplateImage(slots: ThemeAssetSlot[], role: ThemeResourceRole, record: UserTemplateRecord, templateId: ThemeTemplate["id"], template: ThemeTemplate, uploadPreviewUrls: Record<string, string>) {
  const slot = findSlotByRole(slots, role);
  const selectedUpload = getSelectedUpload(slot, record.uploads, record.candidateSelections, slots);
  if (selectedUpload) return uploadPreviewUrls[selectedUpload.id];
  return getSelectedCandidate(slot, record.candidateSelections, templateId, template)?.previewUrl ?? getResolvedAssetUrl(slot, record.uploads, record.candidateSelections, templateId, template, slots);
}

function findSlotByRole(slots: ThemeAssetSlot[], role: ThemeResourceRole) {
  return slots.find((slot) => slot.role === role);
}

//템플릿 프리뷰 정보들
function createGalleryTemplatePreviewModel(template: GalleryTemplateItem, onStart: TemplatePreviewModel["onStart"], onIntent: TemplatePreviewModel["onIntent"]): TemplatePreviewModel {
  if (template.kind === "system") {
    return {
      title: template.title,
      eyebrow: "공개 템플릿 미리보기",
      closeLabel: "닫기",
      androidLabel: "Android로 시작",
      iosLabel: "iOS로 시작",
      visual: template.visual,
      screenImages: resolveScreenImages(template.previewTemplate),
      availablePlatforms: Object.keys(template.variants) as ThemePlatform[],
      note: "템플릿 이미지는 시작 후 내 업로드 이미지로 자유롭게 교체할 수 있습니다.",
      onStart,
      onIntent,
    };
  }

  return {
    title: template.title,
    eyebrow: "기본 템플릿 미리보기",
    closeLabel: "닫기",
    androidLabel: "Android로 시작",
    iosLabel: "iOS로 시작",
    visual: template.visual,
    availablePlatforms: ["android", "ios"],
    note: "불필요한 샘플 이미지 없이 색상과 직접 업로드 중심으로 시작합니다.",
    onStart,
  };
}

/**
 * 구워 둔 화면의 공개 URL.
 *
 * 카드 썸네일과 같은 규칙이다 — 공개 버킷이라 서명이 필요 없고, 경로가 화면 id로 고정이라
 * 다시 구워도 URL이 그대로다. `updatedAt`을 쿼리로 붙여 캐시를 무효화한다.
 */
function resolveScreenImages(summary: SystemTemplateSummary): Partial<Record<PreviewScreenId, string>> | undefined {
  const paths = summary.previewMetadata.screenPreviews;
  const r2Screens = summary.previewMetadata.r2?.screens;
  if (!paths && !r2Screens) return undefined;

  // 화면별로 따로 떨어진다. 일부만 R2로 옮긴 상태에서도 나머지는 기존 경로로 그려진다.
  const entries = previewScreens
    .map(({ id }) => [id, previewUrlOf({
      r2ObjectKey: r2Screens?.[id]?.objectKey,
      legacyStoragePath: paths?.[id],
      legacyVersion: summary.updatedAt,
    })] as const)
    .filter((entry): entry is readonly [PreviewScreenId, string] => Boolean(entry[1]));

  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

/** 4화면이 모두 구워져 있으면 원본 에셋을 받을 이유가 없다. */
function hasEveryScreenImage(screenImages: Partial<Record<PreviewScreenId, string>> | undefined) {
  return Boolean(screenImages) && previewScreens.every(({ id }) => screenImages?.[id]);
}

// 제목 오른쪽 화살표. 카드 전체가 눌리므로 "템플릿 확인" 같은 문구 없이 방향만 알려 준다.
function CardTitleArrow() {
  return <ArrowRight className="size-5 shrink-0 text-[var(--color-on-surface-variant)] transition group-hover:translate-x-0.5 group-hover:text-[var(--tt-link)]" aria-hidden="true" />;
}

// 시스템 템플릿은 모두 Android/iOS를 지원하므로 플랫폼 표기는 두지 않는다.
function GalleryTemplateDesktopContent({ template }: { template: Pick<GalleryTemplateItem, "title" | "description"> }) {
  return (
    <div className="grid gap-1">
      <div className="flex items-center justify-between gap-3">
        <strong className="min-w-0 truncate font-[var(--font-display)] text-[22px] font-bold leading-tight text-[var(--color-on-surface)]">{template.title}</strong>
        <CardTitleArrow />
      </div>
      {/* 제목과 같은 설명은 반복이라 숨긴다 */}
      {template.description && template.description.trim() !== template.title.trim() ? <span className="line-clamp-1 text-[13px] leading-5 text-[var(--color-on-surface-variant)]">{template.description}</span> : null}
    </div>
  );
}

function UserTemplateDesktopVisual({ template, visual }: { template: UserTemplateSummary; visual?: TemplatePreviewVisual }) {
  return (
    <div className="relative overflow-hidden bg-[var(--tt-surface)]">
      {visual ? <TemplateVisualPreview visual={visual} size="card" /> : <UserMiniPreviewSkeleton />}
      <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--tt-surface)_90%,transparent)] px-2.5 py-1 text-[11px] font-black text-[var(--color-on-surface-variant)] shadow-sm">
        <Eye className="size-3" aria-hidden="true" />
        {visual ? "저장본 미리보기" : "준비 중"}
      </span>
      <span className="absolute right-3 top-3 rounded-full bg-[var(--color-inverse-surface)] px-2.5 py-1 text-[11px] font-black text-[var(--color-inverse-on-surface)]">
        {template.platform === "android" ? "Android" : "iOS"}
      </span>
    </div>
  );
}

function UserTemplateDesktopContent({ template }: { template: UserTemplateSummary }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-3">
        <strong className="min-w-0 truncate text-lg font-bold text-[var(--color-on-surface)]">{template.name}</strong>
        <CardTitleArrow />
      </div>
      <p className="mt-1 text-sm leading-6 text-[var(--color-on-surface-variant)]">최근 수정 {formatDate(template.updatedAt)}</p>
    </div>
  );
}

function RecentWorkDesktopContent({ record }: { record: EditorAutosaveDraft }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-2">
        <strong className="truncate text-lg font-bold text-[var(--color-on-surface)]">최근 작업</strong>
        <span className="shrink-0 rounded-full bg-[var(--tt-surface-quiet)] px-2.5 py-1 text-[11px] font-black text-[var(--tt-link)]">자동 저장</span>
      </div>
      <p className="mt-1 truncate text-sm font-semibold text-[var(--color-on-surface-variant)]">{record.source.templateName}</p>
      <p className="mt-1 text-xs leading-5 text-[var(--color-on-surface-variant)]">
        최근 수정 {formatDate(record.updatedAt)}
      </p>
    </div>
  );
}

function UserMiniPreviewSkeleton() {
  return (
    <div className="grid aspect-[16/15] grid-cols-[0.8fr_1fr] gap-2">
      <div className="grid grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden rounded-[18px] bg-[var(--tt-surface)] shadow-tt-card">
        <div className="flex items-center justify-between h-8 px-3">
          <span className="w-12 h-3 rounded-full bg-black/12" />
          <span className="grid rounded-full size-4 place-items-center bg-black/10" />
        </div>
        <div className="grid content-start gap-2 px-3 py-2">
          <span className="h-7 animate-pulse rounded-full bg-[var(--color-primary-container)]/70" />
          <span className="w-3/4 h-4 rounded-full animate-pulse bg-black/10" />
          <span className="w-5/6 h-4 rounded-full animate-pulse bg-black/10" />
        </div>
        <div className="grid items-center grid-cols-5 px-2 h-7 bg-[color-mix(in_srgb,var(--tt-surface)_90%,transparent)]">
          {Array.from({ length: 5 }).map((_, index) => (
            <span key={index} className={`mx-auto rounded-full ${index === 1 ? "size-4 bg-[var(--color-primary-container)]" : "size-3 bg-black/15"}`} />
          ))}
        </div>
      </div>
      <div className="grid content-between overflow-hidden rounded-[18px] bg-[linear-gradient(160deg,var(--tt-surface-quiet),var(--tt-surface))] p-2 shadow-tt-card">
        <span className="w-20 h-6 rounded-full bg-[color-mix(in_srgb,var(--tt-surface)_80%,transparent)]" />
        <div className="grid gap-2">
          <span className="h-8 w-4/5 animate-pulse rounded-[14px] bg-[var(--tt-surface)]" />
          <span className="h-8 w-3/4 justify-self-end animate-pulse rounded-[14px] bg-[var(--color-primary-container)]" />
          <span className="h-8 w-5/6 animate-pulse rounded-[14px] bg-[var(--tt-surface)]" />
        </div>
      </div>
    </div>
  );
}

function TemplateGallerySkeletonCards({ count }: { count: number }) {
  return (
    <>
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="grid min-h-0 content-between gap-2 overflow-hidden rounded-[16px] border border-[var(--color-outline-variant)] bg-[color-mix(in_srgb,var(--tt-surface)_70%,transparent)] p-2 shadow-tt-card sm:min-h-[360px] sm:gap-4 sm:rounded-[28px] sm:p-4">
          <div className="grid gap-1.5 sm:hidden">
            <div className="aspect-[16/15] animate-pulse rounded-[12px] bg-[var(--color-surface-low)]" />
            <div className="flex items-center justify-between gap-2">
              <span className="h-4 w-2/3 animate-pulse rounded-full bg-[var(--color-surface-low)]" />
              <span className="size-6 shrink-0 animate-pulse rounded-full bg-[var(--color-surface-low)]" />
            </div>
          </div>
          <div className="hidden sm:grid sm:gap-4">
            <div className="aspect-[16/15] animate-pulse rounded-[22px] bg-[var(--color-surface-low)]" />
            <div className="grid gap-2">
              <span className="h-5 w-20 animate-pulse rounded-full bg-[var(--color-surface-low)]" />
              <span className="h-8 w-4/5 animate-pulse rounded-xl bg-[var(--color-surface-low)]" />
              <span className="h-4 w-full animate-pulse rounded-xl bg-[var(--color-surface-low)]" />
              <span className="h-4 w-2/3 animate-pulse rounded-xl bg-[var(--color-surface-low)]" />
            </div>
          </div>
          <span className="mt-4 hidden h-10 w-28 animate-pulse rounded-full bg-[var(--color-surface-low)] sm:block" />
        </div>
      ))}
    </>
  );
}

// 템플릿 미리보기 — 화면 목록과 예시 데이터는 굽는 쪽과 공유한다(previewScreenData).

/**
 * 화면을 넘기는 좌우 버튼.
 *
 * 배경도 테두리도 두지 않는다. 화살표 자체가 바탕색과 충분히 대비되므로 판을 깔지 않아도 읽히고,
 * 프리뷰 옆에서 시선을 덜 가져간다. 보이는 것은 아이콘뿐이지만 클릭 영역은 32px(sm 이상 36px)이다.
 *
 * 판이 없으면 hover에 반응할 면도 없으므로 화살표를 제 방향으로 밀어 낸다. 색만 진해지는 것보다
 * "이쪽으로 넘어간다"가 분명하고, 누를 때는 살짝 줄여 hover가 없는 터치에서도 반응이 보이게 한다.
 */
const screenStepButtonClassName =
  "group grid size-11 shrink-0 place-items-center rounded-full text-[var(--color-on-surface-variant)] transition-colors hover:text-[var(--color-on-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-on-surface)] sm:size-9";

// 움직임을 싫어하는 사용자에게는 색 변화만 남긴다.
const screenStepIconClassName = "size-5 transition-transform duration-150 ease-out motion-safe:group-active:scale-90";

export function TemplatePreviewModal({ preview, roleStart, isPreviewLoading = false, phoneFrameRef, onClose }: { preview: TemplatePreviewModel; roleStart: boolean; isPreviewLoading?: boolean; /** 전환의 출발 위치를 재는 폰 바깥 상자. */ phoneFrameRef?: Ref<HTMLDivElement>; onClose: () => void }) {
  const [activeScreenIndex, setActiveScreenIndex] = useState(0);
  // 바깥을 눌러서 시작한 클릭만 닫는다. 모달 안에서 드래그하다 바깥에서 손을 떼면 click은 공통 조상인
  // 배경에서 발생하므로, 눌린 곳을 따로 기억하지 않으면 글자를 긁다가 창이 닫힌다.
  const backdropPressRef = useRef(false);
  const activeScreen = previewScreens[activeScreenIndex];
  const activeScreenImage = preview.screenImages?.[activeScreen.id];
  const goToPrevScreen = () => setActiveScreenIndex((current) => (current - 1 + previewScreens.length) % previewScreens.length);
  const goToNextScreen = () => setActiveScreenIndex((current) => (current + 1) % previewScreens.length);
  const canStartAndroid = preview.availablePlatforms?.includes("android") ?? true;
  const canStartIos = preview.availablePlatforms?.includes("ios") ?? true;
  const actions = [
    canStartAndroid ? { platform: "android" as const, label: preview.androidLabel, className: "bg-[var(--color-inverse-surface)] text-[var(--color-inverse-on-surface)]" } : null,
    canStartIos ? { platform: "ios" as const, label: preview.iosLabel, className: "bg-[var(--color-primary-container)] text-[var(--color-on-primary-container)]" } : null,
  ].filter((action): action is { platform: ThemePlatform; label: string; className: string } => Boolean(action));

  useAppBack(true, onClose);
  // 바깥 클릭으로 닫을 수 있으면 키보드에도 같은 수준의 탈출구가 있어야 한다.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-[var(--tt-scrim)] p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`${preview.title} 미리보기`}
      onPointerDown={(event) => {
        backdropPressRef.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && backdropPressRef.current) onClose();
      }}
    >
      <section className="grid max-h-[min(92dvh,780px)] w-full max-w-md grid-rows-[auto_minmax(0,1fr)] overflow-hidden rounded-[var(--tt-radius-panel)] bg-[var(--tt-surface)] shadow-tt-dialog">
        <header className="flex items-center justify-between gap-3 py-2 pl-4 pr-2 sm:py-3 sm:pl-5 sm:pr-3">
          <div className="min-w-0">
            <h2 className="truncate font-[var(--font-display)] text-xl font-semibold leading-tight text-[var(--color-on-surface)] sm:text-2xl">{preview.title}</h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {preview.onDelete ? (
              <button
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-[var(--color-error)] transition hover:bg-[var(--color-error-container)] focus-visible:outline-2 focus-visible:outline-[var(--color-error)]"
                type="button"
                onClick={preview.onDelete}
              >
                <Trash2 className="w-4 h-4" />
                {preview.deleteLabel ?? "삭제"}
              </button>
            ) : null}
            <button
              className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--tt-surface)] text-[var(--color-on-surface-variant)] transition hover:bg-[var(--color-surface-low)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-on-surface)]"
              type="button"
              onClick={onClose}
              aria-label={preview.closeLabel}
            >
              <X className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* 폰과 화살표 줄이 좁은 화면의 안쪽 폭보다 넓다. 열을 묶어 두지 않으면 시작 버튼까지 같이 넓어져 오른쪽으로 쏠린다. */}
        <div className="grid min-h-0 grid-cols-[minmax(0,1fr)] content-start gap-4 overflow-auto p-3 sm:p-5">
          <div className="grid min-h-0 grid-cols-[minmax(0,1fr)] content-start justify-items-center gap-3 pt-1">
            <div className="flex items-center gap-2 sm:gap-3">
              <button
                type="button"
                aria-label="이전 화면"
                className={screenStepButtonClassName}
                onClick={goToPrevScreen}
              >
                <ArrowLeft className={`${screenStepIconClassName} motion-safe:group-hover:-translate-x-1`} strokeWidth={2.2} aria-hidden="true" />
              </button>

              <ModalScreenFrame platform={preview.visual.platform} frameRef={phoneFrameRef}>
                {isPreviewLoading ? <ScreenPreviewSkeleton /> : activeScreenImage ? (
                  // 활성 화면만 렌더하므로 브라우저는 지금 보는 한 장만 받는다.
                  // next/image를 쓰지 않는다 — 이미 굽는 단계에서 표시 크기·WebP로 맞춰 둔 이미지라
                  // 최적화기를 한 번 더 태울 이득이 없다.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={activeScreenImage} alt={`${preview.title} ${activeScreen.label} 미리보기`} className="object-cover w-full h-full" decoding="async" />
                ) : (
                  <>
                    {activeScreen.id === "friends" ? <FriendsScreenPreview visual={preview.visual} /> : null}
                    {activeScreen.id === "chats" ? <ChatsScreenPreview visual={preview.visual} /> : null}
                    {activeScreen.id === "chatroom" ? <ChatroomScreenPreview visual={preview.visual} /> : null}
                    {activeScreen.id === "profile" ? <ProfileScreenPreview visual={preview.visual} /> : null}
                  </>
                )}
              </ModalScreenFrame>

              <button
                type="button"
                aria-label="다음 화면"
                className={screenStepButtonClassName}
                onClick={goToNextScreen}
              >
                <ArrowRight className={`${screenStepIconClassName} motion-safe:group-hover:translate-x-1`} strokeWidth={2.2} aria-hidden="true" />
              </button>
            </div>

            <div className="flex items-center gap-2" aria-live="polite">
              <span className="text-sm font-black text-[var(--color-on-surface)]">{activeScreen.label}</span>
              <div className="flex items-center gap-1">
                {previewScreens.map((screen, index) => (
                  <span
                    key={screen.id}
                    className={`size-1.5 rounded-full ${index === activeScreenIndex ? "bg-[var(--color-inverse-surface)]" : "bg-[var(--color-outline-variant)]"}`}
                    aria-hidden="true"
                  />
                ))}
              </div>
            </div>

            {/* {preview.note ? <p className="max-w-[280px] text-center text-xs font-semibold leading-5 text-[var(--color-on-surface-variant)]">{preview.note}</p> : null} */}
          </div>

          <div className="grid content-start min-h-0 grid-cols-2 gap-2">
            {preview.continueAction ? <button className="tt-press col-span-2 min-h-12 whitespace-nowrap rounded-full bg-[var(--tt-ink)] px-4 text-sm font-bold text-[var(--tt-on-ink)] transition-colors hover:bg-[var(--tt-ink-soft)]" type="button" onClick={preview.continueAction.onContinue}>{preview.continueAction.label}</button> : roleStart ? <button className="tt-press col-span-2 min-h-12 whitespace-nowrap rounded-full bg-[var(--tt-ink)] px-4 text-sm font-bold text-[var(--tt-on-ink)] transition-colors hover:bg-[var(--tt-ink-soft)]" type="button" onFocus={() => preview.onIntent?.(readLastPlatform())} onPointerDown={() => preview.onIntent?.(readLastPlatform())} onClick={() => preview.onStart(readLastPlatform(), activeScreen.id)}>선택한 템플릿으로 시작</button> : actions.map((action) => (
              <button key={action.platform} className={`tt-press min-h-12 whitespace-nowrap rounded-full px-4 text-sm font-bold ${actions.length === 1 ? "col-span-2" : ""} ${action.className}`} type="button" onFocus={() => preview.onIntent?.(action.platform)} onPointerDown={() => preview.onIntent?.(action.platform)} onClick={() => preview.onStart(action.platform, activeScreen.id)}>
                {action.label}
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

/**
 * 상세 에셋을 받는 동안 폰 화면 자리를 지킨다.
 *
 * 헤더·목록·하단 탭바의 골격은 실제 프리뷰와 같은 자리에 두어, 준비가 끝나고 바뀔 때
 * 레이아웃이 튀지 않게 한다. 색은 전부 중립 회색이다. 여기서 템플릿 색을 미리 칠하면
 * 기본 에셋을 보여 주지 않으려던 이유가 그대로 되살아난다.
 */
function ScreenPreviewSkeleton() {
  // `animate-pulse`의 투명도 변화는 옅은 회색 위에서 거의 보이지 않아 멈춘 화면과 구분되지 않는다.
  // 밝은 띠가 지나가는 `skeleton-shimmer`(globals.css)로 로딩 중임을 분명히 한다.
  const blockClassName = "skeleton-shimmer bg-black/10";

  return (
    <div className="grid h-full grid-rows-[auto_minmax(0,1fr)_auto] bg-[var(--color-surface-low)]" role="status" aria-label="미리보기를 준비하는 중입니다">
      <div className="flex items-center justify-between px-4 h-11">
        <span className={`w-16 h-3 rounded-full ${blockClassName}`} />
        <span className={`rounded-full size-5 ${blockClassName}`} />
      </div>
      <div className="grid content-start gap-3 px-4 py-3">
        {Array.from({ length: 5 }).map((_, index) => (
          <div key={index} className="flex items-center gap-3">
            <span className={`rounded-full size-9 shrink-0 ${blockClassName}`} />
            <span className={`flex-1 h-4 rounded-full ${blockClassName}`} />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-5 items-center gap-3 px-4 h-14 border-t border-[var(--color-outline-variant)]">
        {Array.from({ length: 5 }).map((_, index) => (
          <span key={index} className={`mx-auto rounded-lg size-6 ${blockClassName}`} />
        ))}
      </div>
    </div>
  );
}

const modalPhoneHeight = "min(74vw * 19.5 / 9, 62dvh, 540px)";
// 편집기 폰의 기준 크기(310×671.67)에 대한 비율. 두 폰의 테두리·안쪽 화면·라운드가 같은 비율로 겹친다.
const modalPhoneStyle = { height: modalPhoneHeight, "--phone-unit": `calc(${modalPhoneHeight} / 671.67)` } as CSSProperties;

function ModalScreenFrame({ platform, frameRef, children }: { platform: ThemePlatform; frameRef?: Ref<HTMLDivElement>; children: ReactNode }) {
  return <PreviewPhoneFrame platform={platform} frameRef={frameRef} sizeClassName="w-auto shrink-0" style={modalPhoneStyle}>{children}</PreviewPhoneFrame>;
}

function ScreenAvatar({ src, sizeClass = "size-10" }: { src?: string; sizeClass?: string }) {
  return (
    <span className={`grid ${sizeClass} shrink-0 place-items-center overflow-hidden rounded-full bg-[var(--color-primary-container)]/55`}>
      {src ? <img src={src} alt="" className="object-cover w-full h-full" /> : <UserRound className="size-1/2 text-[var(--color-on-primary-container)]" aria-hidden="true" />}
    </span>
  );
}

// palette-guard:allow-preview-start
// 광고 예시 배너 (테마와 무관)
function PreviewAdBanner() {
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 rounded-[10px] bg-[#f1f3f5] px-2 py-1.5" aria-label="카카오톡 광고 예시 영역">
      <span className="grid h-8 w-11 place-items-center rounded-md bg-[#e2e5e9] text-[8px] font-bold tracking-[0.08em] text-[#868e96]" aria-hidden="true">AD</span>
      <span className="min-w-0">
        <strong className="block truncate text-[9.5px] font-semibold text-[#343a40]">카카오톡 채널의 새로운 소식</strong>
        <span className="mt-0.5 block truncate text-[8px] font-medium text-[#868e96]">테마와 무관한 광고 예시 영역입니다.</span>
      </span>
    </div>
  );
}

// 하단 탭바 (테마 실제 탭 아이콘 반영)
function PreviewTabBar({ visual, active }: { visual: TemplatePreviewVisual; active: PreviewTabKey }) {
  const icons = visual.tabIcons ?? {};
  // 5개 모두 기본(비포커스) 아이콘. 굽는 쪽 drawTabBar와 같은 규칙이다.
  const tabs: Array<{ key: PreviewTabKey; label: string; icon?: string; badge?: string }> = [
    { key: "friends", label: "친구", icon: icons.friends, badge: "12" },
    { key: "chats", label: "채팅", icon: icons.chats, badge: "8" },
    { key: "now", label: "Now", icon: icons.now },
    { key: "shopping", label: "쇼핑", icon: icons.shopping },
    { key: "more", label: "더보기", icon: icons.more },
  ];
  return (
    <div
      className="grid grid-cols-5 items-center border-t border-black/5 bg-cover bg-center px-1 pb-1.5 pt-1"
      style={{ backgroundColor: visual.tabBackgroundColor, backgroundImage: visual.tabBackgroundImage ? `url(${visual.tabBackgroundImage})` : undefined }}
    >
      {tabs.map((tab) => (
        <div key={tab.key} className="grid justify-items-center gap-0.5">
          <span className="relative grid size-5 place-items-center">
            {tab.icon ? (
              <img src={tab.icon} alt="" className="object-contain w-full h-full" style={{ opacity: active === tab.key ? 1 : 0.55 }} />
            ) : (
              <span className="size-3.5 rounded-[5px] bg-black/15" style={{ opacity: active === tab.key ? 0.85 : 0.4 }} aria-hidden="true" />
            )}
            {tab.badge ? (
              <span className="absolute -right-1 -top-1 grid h-2.5 min-w-2.5 place-items-center rounded-full px-0.5 text-[6px] font-black leading-none text-white" style={{ backgroundColor: visual.unreadColor }}>
                {tab.badge}
              </span>
            ) : null}
          </span>
          <span className={`text-[7.5px] ${active === tab.key ? "font-black text-[var(--color-on-surface)]" : "font-semibold text-[var(--color-on-surface-variant)]"}`}>{tab.label}</span>
        </div>
      ))}
    </div>
  );
}

// 친구메인탭
function FriendsScreenPreview({ visual }: { visual: TemplatePreviewVisual }) {
  const avatars = [visual.profileImage, visual.profileImage2 ?? visual.profileImage, visual.profileImage3 ?? visual.profileImage];
  return (
    <div
      className="grid h-full grid-rows-[auto_minmax(0,1fr)_auto] bg-cover bg-center"
      style={{ backgroundColor: visual.mainBackgroundColor, backgroundImage: visual.mainBackgroundImage ? `url(${visual.mainBackgroundImage})` : undefined }}
    >
      <div className="flex items-center gap-2 px-3 py-2.5" style={{ backgroundColor: visual.mainHeaderColor, color: visual.mainHeaderForegroundColor }}>
        <ScreenAvatar src={avatars[0]} sizeClass="size-6" />
        <strong className="flex-1 text-[12px] font-bold">내 프로필</strong>
        <div className="flex items-center gap-2">
          <Search className="size-3.5" aria-hidden="true" />
          <UserPlus className="size-3.5" aria-hidden="true" />
          <Gift className="size-3.5" aria-hidden="true" />
          <Settings className="size-3.5" aria-hidden="true" />
        </div>
      </div>

      <div className="grid content-start gap-2 px-3 py-2 overflow-hidden">
        <div className="flex gap-1.5">
          <span className="rounded-full px-2.5 py-1 text-[10px] font-bold" style={{ backgroundColor: visual.titleColor, color: visual.mainBackgroundColor }}>친구</span>
          <span className="rounded-full border border-black/10 px-2.5 py-1 text-[10px] font-bold" style={{ color: visual.titleColor }}>추천</span>
        </div>

        <PreviewAdBanner />

        <span className="px-0.5 text-[11px] font-bold" style={{ color: visual.sectionTitleColor }}>업데이트 프로필 12</span>
        <div className="grid grid-cols-5 gap-1 px-0.5">
          {["내 프로필", "수아", "하늘", "준서", "서연"].map((name, index) => (
            <div key={name} className="grid min-w-0 gap-1 justify-items-center">
              <div className="relative">
                <ScreenAvatar src={avatars[index % avatars.length]} sizeClass="size-8" />
                {index > 0 ? <span className="absolute -top-0.5 left-1 size-1.5 rounded-full bg-[#ff7246]" aria-hidden="true" /> : null}
              </div>
              <span className="block w-full truncate text-center text-[7px] font-medium leading-[1.1]" style={{ color: visual.descriptionColor }}>{name}</span>
            </div>
          ))}
        </div>

        <span className="my-0.5 block h-px w-full" style={{ backgroundColor: visual.bodyCellBorderColor, opacity: 0.35 }} aria-hidden="true" />

        <span className="px-0.5 text-[11px] font-bold" style={{ color: visual.sectionTitleColor }}>생일인 친구 4</span>
        {friendBirthdayRows.map((row, index) => (
          <div key={row.name} className="flex items-center gap-2.5 px-0.5 py-0.5">
            <ScreenAvatar src={avatars[index % avatars.length]} sizeClass="size-9" />
            <div className="min-w-0">
              <strong className="block truncate text-[12px] font-bold leading-tight" style={{ color: visual.titleColor }}>{row.name}</strong>
              <span className="block truncate text-[10px] font-medium leading-tight" style={{ color: visual.descriptionColor }}>{row.sub}</span>
            </div>
          </div>
        ))}
      </div>

      <PreviewTabBar visual={visual} active="friends" />
    </div>
  );
}

// 채팅목록탭
function ChatsScreenPreview({ visual }: { visual: TemplatePreviewVisual }) {
  const avatars = [visual.profileImage, visual.profileImage2 ?? visual.profileImage, visual.profileImage3 ?? visual.profileImage];
  return (
    <div
      className="grid h-full grid-rows-[auto_minmax(0,1fr)_auto] bg-cover bg-center"
      style={{ backgroundColor: visual.mainBackgroundColor, backgroundImage: visual.mainBackgroundImage ? `url(${visual.mainBackgroundImage})` : undefined }}
    >
      <div className="flex items-center gap-2 px-3 py-2.5" style={{ backgroundColor: visual.mainHeaderColor, color: visual.mainHeaderForegroundColor }}>
        <strong className="flex-1 text-[13px] font-bold">채팅</strong>
        <Search className="size-3.5" aria-hidden="true" />
        <Plus className="size-3.5" aria-hidden="true" />
      </div>

      <div className="grid content-start gap-2 px-3 py-2 overflow-hidden">
        <PreviewAdBanner />
        {chatListPreviewRows.map((row, index) => (
          <div key={row.name} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5 py-0.5">
            <ScreenAvatar src={avatars[index % avatars.length]} sizeClass="size-9" />
            <div className="min-w-0">
              <strong className="block truncate text-[12px] font-bold leading-tight" style={{ color: visual.titleColor }}>{row.name}</strong>
              <span className="block truncate text-[10px] font-medium leading-tight" style={{ color: visual.descriptionColor }}>{row.message}</span>
            </div>
            <div className="grid gap-1 justify-items-end">
              <span className="text-[8.5px] font-medium" style={{ color: visual.descriptionColor, opacity: 0.85 }}>{row.time}</span>
              {row.unread > 0 ? (
                <span className="grid h-3.5 min-w-3.5 place-items-center rounded-full px-1 text-[8px] font-black leading-none text-white" style={{ backgroundColor: visual.unreadColor }}>{row.unread}</span>
              ) : null}
            </div>
          </div>
        ))}
      </div>

      <PreviewTabBar visual={visual} active="chats" />
    </div>
  );
}

// 채팅방
function ChatroomScreenPreview({ visual }: { visual: TemplatePreviewVisual }) {
  return (
    <div
      className="grid h-full grid-rows-[auto_minmax(0,1fr)_auto] bg-cover bg-center"
      style={{ backgroundColor: visual.chatBackgroundColor, backgroundImage: visual.chatBackgroundImage ? `url(${visual.chatBackgroundImage})` : undefined }}
    >
      <div className="flex items-center gap-2 rounded-t-[calc(32*var(--phone-unit))] bg-black/5 px-3 py-2.5 text-[var(--color-on-surface)] backdrop-blur-sm">
        <ArrowLeft className="size-3.5" aria-hidden="true" />
        <strong className="flex-1 truncate text-[12px] font-bold">수아</strong>
        <Search className="size-3.5" aria-hidden="true" />
        <Menu className="size-3.5" aria-hidden="true" />
      </div>

      <div className="grid content-end gap-2 px-3 py-3 overflow-hidden">
        {chatroomPreviewMessages.map((message, index) => (
          <ChatroomBubble key={index} visual={visual} mine={message.mine} variant={message.variant} text={message.text} time={message.time} />
        ))}
      </div>

      <div className="flex items-center gap-1.5 rounded-b-[calc(32*var(--phone-unit))] bg-white/85 px-2.5 py-2 backdrop-blur-sm">
        <Plus className="size-3.5 shrink-0 text-[#868e96]" aria-hidden="true" />
        <span className="flex-1 truncate rounded-full bg-white px-2.5 py-1 text-[10px] font-medium text-[#868e96] shadow-sm">메시지 입력</span>
        <Smile className="size-3.5 shrink-0 text-[#868e96]" aria-hidden="true" />
        <span className="grid rounded-full size-6 shrink-0 place-items-center" style={{ backgroundColor: visual.unreadColor }}>
          <SendHorizontal className="text-white size-3" aria-hidden="true" />
        </span>
      </div>
    </div>
  );
}

function ChatroomBubble({ visual, mine, variant, text, time }: { visual: TemplatePreviewVisual; mine: boolean; variant: 1 | 2; text: string; time: string }) {
  const image = variant === 2 ? (mine ? visual.myBubbleImage2 : visual.friendBubbleImage2) : mine ? visual.myBubbleImage : visual.friendBubbleImage;
  const geometry = variant === 2 ? (mine ? visual.myBubbleGeometry2 : visual.friendBubbleGeometry2) : mine ? visual.myBubbleGeometry : visual.friendBubbleGeometry;
  const stretch = variant === 2 ? (mine ? visual.myBubbleStretch2 : visual.friendBubbleStretch2) : mine ? visual.myBubbleStretch : visual.friendBubbleStretch;
  const insets = variant === 2 ? (mine ? visual.myBubbleInsets2 : visual.friendBubbleInsets2) : mine ? visual.myBubbleInsets : visual.friendBubbleInsets;
  const markers = variant === 2 ? (mine ? visual.myBubbleMarkers2 : visual.friendBubbleMarkers2) : mine ? visual.myBubbleMarkers : visual.friendBubbleMarkers;
  const textColor = mine ? visual.myBubbleTextColor : visual.friendBubbleTextColor;
  const fillColor = mine ? visual.myBubbleFillColor : visual.friendBubbleFillColor;
  const edit = geometry || stretch || insets || markers ? { geometry, stretch, insets, markers } : undefined;
  return (
    <div className={`flex items-end gap-1.5 ${mine ? "justify-end" : "justify-start"}`}>
      {!mine ? <ScreenAvatar src={visual.profileImage} sizeClass="size-6" /> : null}
      {mine ? <span className="mb-0.5 text-[7px] font-medium text-[var(--color-on-surface-variant)]">{time}</span> : null}
      {image ? (
        <BubbleCanvasPreview imageUrl={image} platform={visual.platform} slot={mine ? "me" : "you"} edit={edit} text={text} textColor={textColor} fillColor={fillColor} scale={0.24} className="shrink-0" />
      ) : (
        <span
          className={`max-w-[68%] px-2.5 py-1.5 text-[11px] font-medium leading-snug ${mine ? "rounded-[14px] rounded-br-[4px]" : "rounded-[14px] rounded-bl-[4px]"}`}
          style={{ backgroundColor: fillColor, color: textColor }}
        >
          {text}
        </span>
      )}
      {!mine ? <span className="mb-0.5 text-[7px] font-medium text-[var(--color-on-surface-variant)]">{time}</span> : null}
    </div>
  );
}

// 기본 프로필 사진 — profile_image_1 하나만 보여 준다(굽는 쪽 drawProfileScreen과 같은 구성).
function ProfileScreenPreview({ visual }: { visual: TemplatePreviewVisual }) {
  return (
    <div
      className="grid h-full place-content-center gap-3 bg-cover bg-center px-6 justify-items-center"
      style={{ backgroundColor: visual.mainBackgroundColor, backgroundImage: visual.mainBackgroundImage ? `url(${visual.mainBackgroundImage})` : undefined }}
    >
      <ScreenAvatar src={visual.profileImage} sizeClass="size-28" />
      <strong className="text-[13px] font-bold" style={{ color: visual.titleColor }}>내 프로필</strong>
      <p className="text-[9px] font-black uppercase tracking-[0.1em]" style={{ color: visual.descriptionColor }}>기본 프로필 사진</p>
    </div>
  );
}
// palette-guard:allow-preview-end

/** 실패한 목록 자리에 그대로 두는 안내. 떠 있는 알림은 입력창을 가리고 곧 사라져 다시 시도할 수 없다. */
function ListLoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <p role="alert" className="flex flex-wrap items-center justify-center gap-x-1.5 py-6 text-sm font-medium text-[var(--color-on-surface-variant)]">
      목록을 불러오지 못했어요 ·
      <button type="button" className="min-h-11 px-1 font-semibold text-[var(--tt-ink)] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-[var(--tt-focus-ring)]" onClick={onRetry}>다시 시도</button>
    </p>
  );
}

function TemplatePreviewLoadingOverlay() {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-[var(--tt-scrim)] p-4" role="status" aria-live="polite">
      <div className="rounded-[var(--tt-radius-panel)] bg-[var(--tt-surface)] px-5 py-4 text-sm font-semibold text-[var(--color-on-surface)] shadow-tt-dialog">
        미리보기 준비 중
      </div>
    </div>
  );
}

// 템플릿 미리보기 폰 프리뷰
function TemplatePhonePreview({ template, visual }: { template: ThemeTemplate; visual: TemplatePreviewVisual }) {
  return (
    <div
      className="mx-auto grid h-[min(48dvh,500px)] min-h-[250px] w-full max-w-[310px] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden rounded-[28px] border border-[var(--color-outline-variant)] bg-cover bg-center shadow-tt-card sm:h-[min(68dvh,540px)] sm:max-w-[330px] sm:rounded-[32px] lg:max-w-[340px]"
      style={{ backgroundColor: visual.chatBackgroundColor, backgroundImage: visual.chatBackgroundImage ? `url(${visual.chatBackgroundImage})` : undefined }}
    >
      {/* palette-guard:allow-preview-start */}
      <div className="flex h-12 items-center justify-between bg-white/60 px-4 text-xs font-black text-[var(--color-on-surface)] sm:h-14 sm:px-5 sm:text-sm">
        <span>{template.name}</span>
        <div className="flex items-center gap-3">
          <Search className="w-4 h-4" />
          <Settings className="w-4 h-4" />
        </div>
      </div>
      <div className="grid content-start min-h-0 gap-3 p-3 overflow-hidden sm:gap-4 sm:p-4">
        <div className="justify-self-center rounded-full bg-[#14343a]/18 px-5 py-1 text-xs font-bold text-white">오늘</div>
        <PreviewMessage visual={visual} mine={false} text=".." />
        <PreviewMessage visual={visual} mine text="안녕" />
        <PreviewMessage visual={visual} mine={false} text=".." />
        <PreviewMessage visual={visual} mine text=".." />
      </div>
      <div className="grid grid-cols-[36px_minmax(0,1fr)_36px] items-center gap-2 bg-white/90 px-3 py-2">
        <Plus className="h-5 w-5 justify-self-center text-[var(--color-on-surface-variant)]" />
        <span className="rounded-full bg-[var(--color-surface-low)] px-4 py-2 text-sm font-semibold text-[var(--color-on-surface-variant)]">사용자 입력</span>
        <Hash className="h-5 w-5 justify-self-center text-[var(--color-on-surface-variant)]" />
      </div>
      {/* palette-guard:allow-preview-end */}
    </div>
  );
}

function MiniAvatar({ src }: { src?: string }) {
  return (
    <span className="grid h-6 w-6 place-items-center overflow-hidden rounded-full bg-[var(--color-primary-container)]/55">
      {src ? <img src={src} alt="" className="object-cover w-full h-full" /> : <UserRound className="h-3.5 w-3.5 text-[var(--color-on-primary-container)]" />}
    </span>
  );
}

function PreviewMessage({ visual, mine, text }: { visual: TemplatePreviewVisual; mine: boolean; text: string }) {
  const bubbleImage = mine ? visual.myBubbleImage : visual.friendBubbleImage;
  const geometry = mine ? visual.myBubbleGeometry : visual.friendBubbleGeometry;
  const stretch = mine ? visual.myBubbleStretch : visual.friendBubbleStretch;
  const insets = mine ? visual.myBubbleInsets : visual.friendBubbleInsets;
  const markers = mine ? visual.myBubbleMarkers : visual.friendBubbleMarkers;
  const textColor = mine ? visual.myBubbleTextColor : visual.friendBubbleTextColor;
  const fillColor = mine ? visual.myBubbleFillColor : visual.friendBubbleFillColor;
  const edit = geometry || stretch || insets || markers ? { geometry, stretch, insets, markers } : undefined;
  return (
    <div className={`grid gap-1.5 ${mine ? "justify-items-end" : "grid-cols-[28px_minmax(0,1fr)] items-end"}`}>
      {!mine ? <MiniAvatar src={visual.profileImage} /> : null}
      {bubbleImage ? (
        <BubbleCanvasPreview imageUrl={bubbleImage} platform={visual.platform} slot={mine ? "me" : "you"} edit={edit} text={text} textColor={textColor} fillColor={fillColor} scale={0.3} className={mine ? "justify-self-end" : ""} />
      ) : (
        <span
          className={`min-h-[46px] min-w-[100px] max-w-[84%] rounded-[18px] px-6 py-4 text-sm font-semibold leading-5 ${mine ? "justify-self-end" : ""}`}
          style={{ backgroundColor: fillColor, color: textColor }}
        >
          {text}
        </span>
      )}
    </div>
  );
}

export function groupSystemTemplateRecords(templates: SystemTemplateSummary[]) {
  const map = new Map<string, { id: string; variants: Partial<Record<ThemePlatform, SystemTemplateSummary>>; updatedAt: number }>();

  for (const template of templates) {
    const bundleId = template.bundleId ?? template.id;
    const current = map.get(bundleId);
    if (current) {
      current.variants[template.platform] = template;
      current.updatedAt = Math.max(current.updatedAt, template.updatedAt);
      continue;
    }
    map.set(bundleId, {
      id: bundleId,
      variants: { [template.platform]: template },
      updatedAt: template.updatedAt,
    });
  }

  return Array.from(map.values());
}

function formatDate(timestamp: number) {
  return new Intl.DateTimeFormat("ko-KR", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(timestamp));
}
