"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { AdminInitialData } from "@/lib/admin/initialData";
import { AdminAssetConnections, AdminAssetInspector } from "@/components/admin/AdminAssetInspector";
import { useAdminAssetUsage } from "@/components/admin/hooks/useAdminAssetUsage";
import * as Dialog from "@radix-ui/react-dialog";
import { AlertTriangle, Check, Edit3, ImagePlus, Library, LoaderCircle, Save, Search, SlidersHorizontal, X, Trash2 } from "lucide-react";
import { ImageEditDialog } from "@/components/image-editor/ImageEditDialog";
import { MobileBubbleEditor } from "@/components/editor/MobileBubbleEditor";
import { BubbleBuilderEditor, type BubbleBuilderEditorHandle } from "@/components/editor/BubbleBuilderDialog";
import AdminBubbleTextPreview from "@/components/admin/AdminBubbleTextPreview";
import { AdminAssetCard, AdminAssetSkeletonGrid, libraryGridClass, TRANSPARENCY_CHECKER_STYLE } from "@/components/admin/AdminAssetLibraryCards";
import {
  deleteAdminAssetCandidate,
  getAdminAssetCandidate,
  adminAssetToFile,
  adminAssetBubbleDecorationToFile,
  bubbleAdjustmentToSpec,
  createDefaultBubbleAdjustment,
  describeAdminAssetAnalysis,
  getAdminAssetKindLabel,
  inferAdminAssetKind,
  legacyRoleFromKind,
  saveAdminAssetCandidate,
  saveAdminBubbleBuilderCandidate,
  updateAdminAssetCandidate,
  withAdminAssetPlatformVariant,
  type AdminAssetAnalysis,
  type AdminBubbleAdjustment,
  type AdminAssetCandidate,
  type AdminAssetKind,
  type AdminBubbleSpec,
} from "@/lib/theme/adminAssets";
import { createAdminAssetSaveTargets, formatAdminAssetTargets } from "@/lib/theme/adminAssetWorkspace";
import { useAdminAssetLibrary } from "@/components/admin/hooks/useAdminAssetLibrary";
import { useAdminNavigationGuard } from "@/components/admin/shell/AdminNavigationGuard";
import { shadowPublishThemeAsset, whenShadowPublishesSettle } from "@/lib/theme/assetCatalog/shadowPublishClient";
import {
  adminAssetListTileUrl,
  isAdminAssetListSortKey,
  toAdminAssetListItem,
  withPreviousCatalogRegistration,
  type AdminAssetListItem,
  type AdminAssetListPayload,
} from "@/lib/theme/adminAssetList";
import { bubbleSlotFromRole } from "@/lib/theme/project/state";
import { generateBubbleAsset, type BubbleFamilyDesignSpec, type GeneratedBubbleDesign } from "@/lib/theme/bubbleBuilder";
import { getThemeSlots } from "@/lib/theme/templates";
import type { ThemeAssetSlot } from "@/lib/theme/templates";
import type { BubbleGeometry, Insets, Markers, StretchPoint, ThemePlatform } from "@/lib/theme/types";

const assetKindOrder: AdminAssetKind[] = ["background", "icon", "bubble", "profile", "launcher", "passcode"];

const ACCEPTED_IMAGE_MIME_TYPES = ["image/png", "image/jpeg", "image/webp"];
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

type AdminBubbleBuilderDraft = {
  readonly committedId?: string;
  readonly recipe: BubbleFamilyDesignSpec;
  readonly decorations: Partial<Record<string, File>>;
  readonly variants: readonly GeneratedBubbleDesign[];
  readonly bubbleSpec: AdminBubbleSpec;
};

type AdminBubbleBuilderInitial = Pick<AdminBubbleBuilderDraft, "recipe" | "decorations">;
type BubbleWorkspaceMode = "library" | "adjust" | "builder";

type AdminBubblePreviewEdit = {
  geometry: BubbleGeometry;
  markers: Markers;
  insets: Insets;
  stretch: StretchPoint;
};

type PendingAdminAssetFileStatus = "queued" | "uploading" | "success" | "error";
type PendingAdminAssetFile = {
  title: string;
  savedId?: string;
  readonly id: string;
  readonly file: File;
  readonly previewUrl: string;
  readonly status: PendingAdminAssetFileStatus;
  readonly error?: string;
};
type AdminAssetUploadProgress = {
  readonly total: number;
  readonly completed: number;
  readonly succeeded: number;
  readonly failed: number;
  readonly activeFileName?: string;
};

function pickValidImageFiles(files: readonly File[]): { files: File[]; rejected: string[] } {
  const validFiles: File[] = [];
  const rejected: string[] = [];
  for (const file of files) {
    if (!file.type.startsWith("image/")) {
      rejected.push(`${file.name}: 이미지 파일만 추가할 수 있습니다.`);
      continue;
    }
    if (!ACCEPTED_IMAGE_MIME_TYPES.includes(file.type)) {
      rejected.push(`${file.name}: PNG, JPEG, WebP 이미지만 지원합니다.`);
      continue;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      rejected.push(`${file.name}: 20 MiB를 초과했습니다.`);
      continue;
    }
    validFiles.push(file);
  }
  return { files: validFiles, rejected };
}

function createPendingAdminAssetFile(file: File): PendingAdminAssetFile {
  return { id: crypto.randomUUID(), file, title: file.name.replace(/\.[^.]+$/, "").slice(0, 100), previewUrl: URL.createObjectURL(file), status: "queued" };
}

function getAdminAssetFileKey(file: File) {
  return `${file.name}\u0000${file.size}\u0000${file.lastModified}`;
}

export default function AdminAssetsClient({ initialData }: {
  initialData?: AdminInitialData<AdminAssetListPayload>;
}) {
  const bubblePreviewPlatform: ThemePlatform = "android";
  const [enabled, setEnabled] = useState(true);
  const [title, setTitle] = useState("");
  const [legacy, setLegacy] = useState(false);
  const [assetKind, setAssetKind] = useState<AdminAssetKind>("background");
  const [analysis, setAnalysis] = useState<AdminAssetAnalysis | null>(null);
  const [bubbleAdjustment, setBubbleAdjustment] = useState<AdminBubbleAdjustment>(createDefaultBubbleAdjustment());
  const [bubbleGeometry, setBubbleGeometry] = useState<Partial<Record<ThemePlatform, BubbleGeometry>>>({});
  const [bubblePreviewEdits, setBubblePreviewEdits] = useState<Partial<Record<ThemePlatform, AdminBubblePreviewEdit>>>({});
  const [bubbleVariantFiles, setBubbleVariantFiles] = useState<Partial<Record<ThemePlatform, File>>>({});
  const [bubblePreviewText, setBubblePreviewText] = useState("안녕하세요! 말풍선 텍스트가 이렇게 보여요.");
  const [file, setFile] = useState<File | null>(null);
  const [pendingFiles, setPendingFiles] = useState<PendingAdminAssetFile[]>([]);
  const [filePreviewUrl, setFilePreviewUrl] = useState("");
  const [dragActive, setDragActive] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [editingAsset, setEditingAsset] = useState<AdminAssetCandidate | null>(null);
  const [assetPendingDelete, setAssetPendingDelete] = useState<AdminAssetListItem | null>(null);
  const shape = !legacy && (assetKind === "background" || assetKind === "passcode") ? "portrait" : "default";
  const [pendingItem, setPendingItem] = useState<AdminAssetListItem>();
  const [failedItem, setFailedItem] = useState<AdminAssetListItem>();
  const detailItem = editingAsset ?? pendingItem ?? failedItem;
  const { usageIndex, usageError, usageVersion, detailUsage, detailError, refreshUsage, clearUsageDetails } = useAdminAssetUsage(editingAsset?.id ?? pendingItem?.id);
  const [usageFilter, setUsageFilter] = useState<"all" | "linked" | "unlinked" | "unknown" | "missing" | "hidden">("all");
  const templatesUsingPendingDelete = assetPendingDelete && detailUsage ? (detailUsage.byAssetId[assetPendingDelete.id] ?? []).map((bundle) => bundle.title) : null;
  const [isSavingAsset, setIsSavingAsset] = useState(false);
  const [isLoadingEditAsset, setIsLoadingEditAsset] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<AdminAssetUploadProgress | null>(null);
  const [deletingAssetId, setDeletingAssetId] = useState<string | null>(null);
  const [republishingAssetId, setRepublishingAssetId] = useState<string | null>(null);
  const [imageEditOpen, setImageEditOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerCloseRef = useRef<HTMLButtonElement>(null);
  const drawerOpenerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (drawerOpen) {
      drawerCloseRef.current?.focus();
    } else {
      drawerOpenerRef.current?.focus({ preventScroll: true });
      drawerOpenerRef.current = null;
    }
  }, [drawerOpen]);
  const [bubbleWorkspaceMode, setBubbleWorkspaceMode] = useState<BubbleWorkspaceMode>("library");
  const [bubbleBuilderDraft, setBubbleBuilderDraft] = useState<AdminBubbleBuilderDraft | null>(null);
  const [bubbleBuilderInitial, setBubbleBuilderInitial] = useState<AdminBubbleBuilderInitial | null>(null);
  const [bubbleDecorationReadPending, setBubbleDecorationReadPending] = useState(false);
  const [bubbleGeometryMode, setBubbleGeometryMode] = useState<"generated" | "manual">("manual");
  const [isSaveConfirmOpen, setIsSaveConfirmOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingFilesRef = useRef<PendingAdminAssetFile[]>([]);
  const imageInputHandlerRef = useRef<((files: FileList | File[] | null, options?: { queueMode?: "replace"; firstOnly?: boolean }) => void) | null>(null);

  const assetKindRef = useRef<AdminAssetKind>(assetKind);
  const bubbleWorkspaceModeRef = useRef<BubbleWorkspaceMode>(bubbleWorkspaceMode);
  const editRequestRef = useRef(0);
  const detailCacheRef = useRef(new Map<string, { asset: AdminAssetCandidate; fetchedAt: number }>());
  const rememberDetail = (asset: AdminAssetCandidate) => {
    const cache = detailCacheRef.current;
    cache.delete(asset.id);
    cache.set(asset.id, { asset, fetchedAt: Date.now() });
    if (cache.size > 40) cache.delete(cache.keys().next().value!);
  };
  const bubbleDecorationReadPendingRef = useRef(false);
  const dirtyRef = useRef(false);
  const transitionBypassRef = useRef(false);
  const pendingTransitionRef = useRef<(() => void) | null>(null);
  const [unsavedDialogOpen, setUnsavedDialogOpen] = useState(false);
  const editBaselineRef = useRef<{ asset: AdminAssetCandidate; signature: string; bubbleNormalized: boolean } | null>(null);
  const builderEditorRef = useRef<BubbleBuilderEditorHandle | null>(null);
  const pendingBuilderTransitionRef = useRef<(() => void) | null>(null);
  const builderTransitionBypassRef = useRef(false);
  const recommendedAdjustmentRef = useRef<(() => void) | null>(null);
  const confirmWorkspaceChange = useCallback((action: () => void) => {
    if (!transitionBypassRef.current && !builderTransitionBypassRef.current && builderEditorRef.current?.hasUnsavedChanges()) {
      pendingBuilderTransitionRef.current = action;
      builderEditorRef.current.requestClose();
      return true;
    }
    if (!dirtyRef.current || transitionBypassRef.current) return false;
    pendingTransitionRef.current = action;
    setUnsavedDialogOpen(true);
    return true;
  }, []);

  const handleBubbleDecorationReadPendingChange = useCallback((pending: boolean) => {
    bubbleDecorationReadPendingRef.current = pending;
    setBubbleDecorationReadPending(pending);
  }, []);
  const blockBubbleWorkspaceChange = useCallback(() => {
    if (!bubbleDecorationReadPendingRef.current && !builderEditorRef.current?.isBusy()) return false;
    setNotice("말풍선 장식 이미지를 준비 중입니다. 완료된 뒤 화면을 전환해 주세요.");
    return true;
  }, []);
  // 셸 사이드바 링크도 헤더의 관리자 링크와 같은 이탈 보호를 거친다. 저장·장식 준비 중에는 막고,
  // 저장하지 않은 변경이 있으면 확인 모달을 띄운 뒤 그 링크로 이동한다.
  useAdminNavigationGuard((href) => {
    if (isSavingAsset || blockBubbleWorkspaceChange()) return true;
    return confirmWorkspaceChange(() => { dirtyRef.current = false; window.location.assign(href); });
  });
  const bubbleEditLocked = Boolean(pendingFiles[0]?.savedId || bubbleBuilderDraft?.committedId);
  const requestBubbleWorkspaceMode = useCallback((nextMode: BubbleWorkspaceMode, prepareRecommended = false) => {
    if (bubbleEditLocked && nextMode !== "library") return;
    if (blockBubbleWorkspaceChange()) return;
    if (nextMode !== "builder" && builderEditorRef.current?.hasUnsavedChanges() && confirmWorkspaceChange(() => requestBubbleWorkspaceMode(nextMode, prepareRecommended))) return;
    if (prepareRecommended) recommendedAdjustmentRef.current?.();
    setBubbleWorkspaceMode(nextMode);
  }, [blockBubbleWorkspaceChange, bubbleEditLocked, confirmWorkspaceChange]);

  const selectAssetKind = useCallback((nextKind: AdminAssetKind | "legacy") => {
    if ((legacy ? "legacy" : assetKindRef.current) === nextKind) return;
    if (blockBubbleWorkspaceChange()) return;
    if (confirmWorkspaceChange(() => selectAssetKind(nextKind))) return;
    drawerOpenerRef.current = null;
    setDrawerOpen(false);
    // kind을 바꾸는 순간 진행 중인 상세 조회를 무효화한다. React effect보다 먼저 ref를
    // 바꿔야 빠르게 완료된 이전 응답도 새 분류의 편집 상태에 섞이지 않는다.
    setLegacy(nextKind === "legacy");
    // Unclassified assets allow metadata edits only, never create new targets.
    const editorKind = nextKind === "legacy" ? "background" : nextKind;
    assetKindRef.current = editorKind;
    editRequestRef.current += 1;
    setIsLoadingEditAsset(false);
    setTitle("");
    setFile(null);
    for (const pending of pendingFilesRef.current) URL.revokeObjectURL(pending.previewUrl);
    setPendingFiles([]);
    setAnalysis(null);
    setAssetKind(editorKind);
  }, [blockBubbleWorkspaceChange, confirmWorkspaceChange, legacy]);

  useEffect(() => {
    pendingFilesRef.current = pendingFiles;
  }, [pendingFiles]);

  useEffect(() => {
    assetKindRef.current = assetKind;
  }, [assetKind]);
  useEffect(() => { bubbleWorkspaceModeRef.current = bubbleWorkspaceMode; }, [bubbleWorkspaceMode]);

  useEffect(() => () => {
    for (const pending of pendingFilesRef.current) URL.revokeObjectURL(pending.previewUrl);
  }, []);

  const slots = useMemo(getUnifiedAdminAssetSlots, []);
  const slotGroups = useMemo(() => groupSlotsByAssetKind(slots), [slots]);
  const activeKindSlots = useMemo(() => slots.filter((slot) => inferAdminAssetKind(slot) === assetKind), [assetKind, slots]);
  const notifyLibraryError = useCallback((message: string) => setNotice(message), []);
  const {
    currentItem,
    setAssets,
    visibleAssets,
    total, loadMore,
    isLoading: isLoadingAssets,
    search: assetSearch,
    setSearch: setAssetSearch,
    sort: assetSort,
    setSort: setAssetSort,
    sortDirection: assetSortDirection,
    setSortDirection: setAssetSortDirection,
    invalidate,
    refresh: refreshAssets,
  } = useAdminAssetLibrary({ assetKind: legacy ? "legacy" : assetKind,
    filter: usageFilter === "hidden" || usageFilter === "missing" || (usageIndex && !usageError &&
      (usageFilter !== "unlinked" || (usageIndex.complete && !usageIndex.unknownReferences))) ? usageFilter : "all",
    usageVersion, editingId: editingAsset?.id, onError: notifyLibraryError, initialData });
  // 등록 화면에서는 슬롯을 선택하지 않는다. 기존 저장 계약(slot_role)과 말풍선 편집기의
  // 기준 크기를 위해 kind별 첫 슬롯만 내부 대표값으로 사용한다.
  /**
   * 말풍선 편집기의 미리보기 기준 슬롯.
   *
   * **저장 값의 근거가 아니다.** 어느 슬롯에 적용될지는 target이 정하고(`selectedSaveTargets`),
   * `slot_role`은 아래 `saveSlotRole` 하나로 고정한다. 여기 남은 쓰임은 "나의 첫 말풍선"처럼
   * 편집기가 무엇을 그려 보일지 정하는 것뿐이다.
   */
  const bubbleAnchorSlot = activeKindSlots[0];
  /**
   * 저장할 `admin_assets.slot_role`.
   *
   * 슬롯 목록의 첫 항목을 쓰면 manifest에 슬롯이 추가·재정렬될 때 같은 kind의 저장값이 조용히
   * 바뀐다. kind마다 고정된 sentinel을 쓴다.
   */
  const saveSlotRole = legacyRoleFromKind(assetKind);
  // 말풍선 편집은 Android 9-patch 원본을 우선 기준으로 삼고, iOS 전용 원본만 있을 때만 iOS를 사용한다.
  // 저장 데이터에는 두 플랫폼의 geometry를 계속 보관하되, 화면에서 플랫폼을 번갈아 선택하게 하지 않는다.
  const bubbleEditorPlatform: ThemePlatform = bubbleVariantFiles.android ? "android" : bubbleVariantFiles.ios ? "ios" : "android";
  const adminBubbleSourceFile = bubbleVariantFiles[bubbleEditorPlatform] ?? file;
  const selectedBubbleSlot = bubbleAnchorSlot ? (bubbleSlotFromRole(bubbleAnchorSlot.role) ?? "me") : "me";
  const selectedBubbleEditorSlot = useMemo(
    () => bubbleAnchorSlot ? getThemeSlots(bubbleEditorPlatform).find((slot) => slot.role === bubbleAnchorSlot.role) ?? bubbleAnchorSlot : undefined,
    [bubbleEditorPlatform, bubbleAnchorSlot],
  );
  const selectedSaveTargets = useMemo(
    () => createAdminAssetSaveTargets(),
    [],
  );
  const effectiveBubbleAdjustment = useMemo<AdminBubbleAdjustment>(() => ({
    markers: bubblePreviewEdits.android?.markers ?? bubbleAdjustment.markers,
    insets: bubblePreviewEdits.ios?.insets ?? bubbleAdjustment.insets,
    stretch: bubblePreviewEdits.ios?.stretch ?? bubbleAdjustment.stretch,
  }), [bubbleAdjustment.insets, bubbleAdjustment.markers, bubbleAdjustment.stretch, bubblePreviewEdits]);
  const effectiveBubbleGeometry = useMemo(
    () => ({
      ...bubbleGeometry,
      ...(bubblePreviewEdits.android ? { android: bubblePreviewEdits.android.geometry } : {}),
      ...(bubblePreviewEdits.ios ? { ios: bubblePreviewEdits.ios.geometry } : {}),
    }),
    [bubbleGeometry, bubblePreviewEdits],
  );
  const bubbleSpec = useMemo(
    () => assetKind === "bubble" ? bubbleAdjustmentToSpec(effectiveBubbleAdjustment, effectiveBubbleGeometry) ?? bubbleBuilderDraft?.bubbleSpec : undefined,
    [assetKind, bubbleBuilderDraft, effectiveBubbleAdjustment, effectiveBubbleGeometry],
  );
  const editSignature = JSON.stringify({ enabled, title: title.trim(), bubbleAdjustment: assetKind === "bubble" ? bubbleAdjustment : undefined, bubbleSpec, recipe: bubbleBuilderDraft?.recipe });
  const [hasUnsavedEdit, setHasUnsavedEdit] = useState(false);
  useEffect(() => {
    if (editingAsset && !isLoadingEditAsset && editBaselineRef.current?.asset !== editingAsset) {
      editBaselineRef.current = { asset: editingAsset, signature: editSignature, bubbleNormalized: false };
    }
    dirtyRef.current = editingAsset
      ? Boolean(editBaselineRef.current?.asset === editingAsset && editBaselineRef.current.signature !== editSignature)
      : Boolean(title.trim() || pendingFiles.some((pending) => pending.status !== "success") || bubbleBuilderDraft);
    setHasUnsavedEdit(Boolean(editingAsset && dirtyRef.current));
  }, [editingAsset, isLoadingEditAsset, editSignature, title, pendingFiles, bubbleBuilderDraft]);
  useEffect(() => {
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirtyRef.current && !builderEditorRef.current?.hasUnsavedChanges()) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, []);
  const bubblePreviewEdit = useMemo(() => ({
    geometry: effectiveBubbleGeometry[bubbleEditorPlatform],
    markers: effectiveBubbleAdjustment.markers,
    insets: effectiveBubbleAdjustment.insets,
    stretch: effectiveBubbleAdjustment.stretch,
  }), [bubbleEditorPlatform, effectiveBubbleAdjustment, effectiveBubbleGeometry]);
  const uploadableFiles = useMemo(() => pendingFiles.filter((pending) => pending.status !== "success"), [pendingFiles]);
  const uploadTotal = uploadProgress?.total ?? pendingFiles.length;
  const uploadCompleted = uploadProgress?.completed ?? 0;
  const uploadPercent = uploadTotal > 0 ? Math.min(100, Math.round((uploadCompleted / uploadTotal) * 100)) : 0;
  const showUploadProgress = pendingFiles.length > 1 || Boolean(uploadProgress);
  const canSaveAsset = Boolean(
    title.length <= 100 && uploadableFiles.every(item => item.title.length <= 100) &&
    activeKindSlots.length > 0 &&
      !isSavingAsset &&
      !isLoadingEditAsset &&
      (editingAsset ? title.trim() && hasUnsavedEdit : bubbleBuilderDraft ? file : uploadableFiles.length > 0) &&
      (editingAsset || selectedSaveTargets.length > 0) &&
      (assetKind !== "bubble" || bubbleSpec) &&
      !bubbleDecorationReadPending,
  );
  const workspaceRequestId = editRequestRef.current;

  const filteredAssets = visibleAssets;
  const guidanceItems = useMemo(() => getAdminAssetGuidanceForSlots(activeKindSlots, assetKind, analysis), [activeKindSlots, analysis, assetKind]);

  useEffect(() => {
    if (assetKind !== "bubble" || !analysis) return;
    setBubbleAdjustment((current) => current.markers || current.insets || current.stretch ? current : createDefaultBubbleAdjustment(analysis));
  }, [analysis, assetKind]);

  useEffect(() => {
    let active = true;
    if (!file) {
      setAnalysis(null);
      setFilePreviewUrl("");
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    setFilePreviewUrl(previewUrl);
    analyzeImageFile(file)
      .then((next) => {
        if (active) setAnalysis(next);
      })
      .catch((error) => {
        console.error(error);
        if (active) setAnalysis({});
      });
    return () => {
      active = false;
      URL.revokeObjectURL(previewUrl);
    };
  }, [file]);

  useEffect(() => {
    editRequestRef.current += 1;
    setBubbleBuilderDraft(null);
    setBubbleBuilderInitial(null);
    setPendingItem(undefined);
    setFailedItem(undefined);
    setEditingAsset(null);
    setIsLoadingEditAsset(false);
    setBubbleGeometry({});
    setBubblePreviewEdits({});
    setBubbleVariantFiles({});
    setBubbleGeometryMode("manual");
    setBubbleWorkspaceMode("library");
  }, [assetKind, bubbleAnchorSlot?.role, legacy]);

  useEffect(() => {
    if (!notice || /파일 제외|저장 성공|실패|못했|없습니다|확인해|준비 중/.test(notice)) return;
    const timer = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      if (event.defaultPrevented || bubbleWorkspaceModeRef.current === "builder") return;
      const hasImage = Array.from(event.clipboardData?.files ?? []).some((item) => item.type.startsWith("image/"));
      if (!hasImage) return;
      event.preventDefault();
      if (bubbleDecorationReadPendingRef.current) {
        setNotice("말풍선 장식 이미지를 준비 중입니다. 완료된 뒤 다시 추가해 주세요.");
        return;
      }
      imageInputHandlerRef.current?.(Array.from(event.clipboardData?.files ?? []), { queueMode: "replace", firstOnly: true });
    };

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, []);

  /** 저장 직후에는 R2 축소본이 아직 없다. 그 한 장만 signed 원본으로 그리고 다음 조회에서 축소본으로 바뀐다. */
  const toListItem = (asset: AdminAssetCandidate) =>
    toAdminAssetListItem(asset, asset.previewUrl ? { previewUrl: asset.previewUrl } : {});

  /**
   * 저장 결과를 목록에 반영하는 **유일한 경로**.
   *
   * 저장 갈래가 넷이다(빌더 신규·빌더 재생성·정보 수정·다중 업로드). 갈래마다 목록 갱신을 손으로
   * 쓰면 하나만 빠져도 조용히 어긋난다 — 실제로 catalog 등록 표시가 그렇게 빠졌다. 갱신 규칙을
   * 여기 한 곳에 모아 갈래가 늘어도 같은 처리를 받게 한다.
   *
   * 하는 일은 둘이다.
   *   - 이미 있던 항목은 자리를 지키며 교체하고, 새 항목은 앞에 붙인다.
   *   - 저장 응답에 없는 catalog 등록 여부는 직전 값을 남기고, 병행 기록이 끝나면 목록을 다시
   *     읽어 서버 판정으로 덮는다. 기다리지 않고 읽으면 진행 중인 게시가 미등록으로 보였다가
   *     바뀐다.
   */
  const applySavedAssets = (savedAssets: readonly AdminAssetCandidate[], saveKind: AdminAssetKind, refreshReferences = true) => {
    if (savedAssets.length === 0) return;
    for (const asset of savedAssets) detailCacheRef.current.delete(asset.id);
    clearUsageDetails();
    const kind = legacy ? "legacy" : saveKind;
    invalidate(kind);
    setAssets((current) => {
      const previousById = new Map(current.map((item) => [item.id, item]));
      const nextById = new Map(savedAssets.map((asset) => [asset.id, withPreviousCatalogRegistration(toListItem(asset), previousById.get(asset.id))]));
      const replaced = current.map((item) => nextById.get(item.id) ?? item);
      const added = savedAssets.filter((asset) => !previousById.has(asset.id)).map((asset) => nextById.get(asset.id)!);
      return [...added.slice().reverse(), ...replaced];
    });
    if (refreshReferences) refreshUsage();
    void whenShadowPublishesSettle().then(() => {
      invalidate(kind);
      if (assetKindRef.current === saveKind) void refreshAssets();
    });
  };

  const onlyMetadataChanged = () => {
    const baseline = editBaselineRef.current;
    return editingAsset && baseline?.asset === editingAsset && !bubbleBuilderDraft &&
      JSON.stringify({ ...JSON.parse(baseline.signature), enabled, title: title.trim() }) === editSignature;
  };

  const requestSave = () => {
    if (builderEditorRef.current?.isBusy()) { blockBubbleWorkspaceChange(); return; }
    if (builderEditorRef.current?.hasUnsavedChanges()) {
      setNotice("빌더의 변경을 먼저 적용한 뒤 후보를 저장해 주세요.");
      return;
    }
    if (bubbleDecorationReadPendingRef.current) {
      setNotice("말풍선 장식 이미지를 준비 중입니다. 완료된 뒤 다시 저장해 주세요.");
      return;
    }
    if (!canSaveAsset) return;
    if (onlyMetadataChanged()) {
      void submit();
    } else setIsSaveConfirmOpen(true);
  };

  const submit = async () => {
    if (builderEditorRef.current?.isBusy() || builderEditorRef.current?.hasUnsavedChanges()) {
      setNotice("빌더의 변경을 먼저 적용한 뒤 후보를 저장해 주세요.");
      return;
    }
    if (bubbleDecorationReadPendingRef.current) {
      setNotice("말풍선 장식 이미지를 준비 중입니다. 완료된 뒤 다시 저장해 주세요.");
      return;
    }
    if (activeKindSlots.length === 0 || isSavingAsset || isLoadingEditAsset || (!editingAsset && !bubbleBuilderDraft && uploadableFiles.length === 0 && !file)) return;
    // A pending clone belongs to the pre-save snapshot and must not replace it mid-mutation.
    editRequestRef.current += 1;
    const saveKind = assetKindRef.current;
    // An update can commit before the follow-up detail read rejects.
    const invalidateUnconfirmedSave = (id: string) => {
      detailCacheRef.current.delete(id);
      invalidate(legacy ? "legacy" : saveKind);
    };
    const isCurrentSave = () => assetKindRef.current === saveKind;
    if (editingAsset && bubbleBuilderDraft) {
      try {
        setIsSavingAsset(true);
        const updatedAsset = await saveAdminBubbleBuilderCandidate({
          id: editingAsset.id,
          title: title.trim() || editingAsset.title,
          slotRole: editingAsset.slotRole,
          targets: editingAsset.targets?.length ? editingAsset.targets : [{
            platform: editingAsset.platform, slotRole: editingAsset.slotRole, targetKind: "exact_role", priority: 0, enabled: true,
          }],
          variants: bubbleBuilderDraft.variants.map((result) => ({ platform: result.asset.platform, file: result.asset.file, analysis: analysis ?? undefined })),
          bubbleSpec: bubbleSpec ?? bubbleBuilderDraft.bubbleSpec,
          recipe: bubbleBuilderDraft.recipe,
          decorations: bubbleBuilderDraft.decorations,
          geometryMode: bubbleGeometryMode,
          enabled,
        });
        if (!isCurrentSave()) return;
        applySavedAssets([updatedAsset], saveKind);
        setEditingAsset(updatedAsset);
        setBubbleBuilderDraft(null);
        for (const pending of pendingFiles) URL.revokeObjectURL(pending.previewUrl);
        setPendingFiles([]);
        setUploadProgress(null);
        setBubbleBuilderInitial({ recipe: updatedAsset.bubbleDesign?.recipe ?? bubbleBuilderDraft.recipe, decorations: bubbleBuilderDraft.decorations });
        setBubbleWorkspaceMode("library");
        setNotice("빌더 말풍선을 다시 생성했습니다.");
        return true;
      } catch (error) {
        console.error(error);
        invalidateUnconfirmedSave(editingAsset.id);
        setNotice("빌더 말풍선을 저장하지 못했습니다.");
      } finally {
        setIsSavingAsset(false);
      }
      return;
    }
    if (editingAsset) {
      try {
        setIsSavingAsset(true);
        const updatedAsset = await updateAdminAssetCandidate(editingAsset.id, {
          ...(enabled !== editingAsset.enabled ? { enabled } : {}),
          title: title.trim() || editingAsset.title,
          ...(assetKind === "bubble" && !onlyMetadataChanged() ? { bubbleAdjustment, bubbleSpec } : {}),
        });
        if (!isCurrentSave()) return;
        applySavedAssets([updatedAsset], saveKind, false);
        setEditingAsset(updatedAsset);
        setBubbleWorkspaceMode("library");
        setNotice("에셋 정보를 저장했습니다.");
        return true;
      } catch (error) {
        console.error(error);
        invalidateUnconfirmedSave(editingAsset.id);
        setNotice("에셋 정보를 저장하지 못했습니다.");
      } finally {
        setIsSavingAsset(false);
      }
      return;
    }
    const saveTargets = selectedSaveTargets;
    if (saveTargets.length === 0) {
      setNotice("적용되는 슬롯을 찾지 못했습니다.");
      return;
    }

    let committedId = bubbleBuilderDraft?.committedId;
    try {
      setIsSavingAsset(true);
      const representativeTarget = saveTargets[0];
      if (!representativeTarget) throw new Error("INVALID_ASSET_TARGET");
      if (bubbleBuilderDraft) {
        const savedAsset = await saveAdminBubbleBuilderCandidate({
          id: committedId,
          title: title.trim() || "말풍선 빌더 후보",
          slotRole: saveSlotRole,
          targets: saveTargets,
          variants: bubbleBuilderDraft.variants.map((result) => ({ platform: result.asset.platform, file: result.asset.file, analysis: analysis ?? undefined })),
          bubbleSpec: bubbleSpec ?? bubbleBuilderDraft.bubbleSpec,
          recipe: bubbleBuilderDraft.recipe,
          decorations: bubbleBuilderDraft.decorations,
          geometryMode: bubbleGeometryMode,
        }, (id) => {
          committedId = id;
          setBubbleBuilderDraft(current => current && { ...current, committedId: id });
        });
        if (!isCurrentSave()) return;
        setTitle("");
        setFile(null);
        setBubbleGeometry({});
        setBubblePreviewEdits({});
        setBubbleVariantFiles({});
        setBubbleGeometryMode("manual");
        setAnalysis(null);
        setBubbleBuilderDraft(null);
        for (const pending of pendingFiles) URL.revokeObjectURL(pending.previewUrl);
        setPendingFiles([]);
        setUploadProgress(null);
        setBubbleWorkspaceMode("library");
        setNotice("관리 후보를 추가했습니다.");
        applySavedAssets([savedAsset], saveKind);
        return true;
      }

      const filesToSave = uploadableFiles;
      if (filesToSave.length === 0) return;
      setUploadProgress({ total: filesToSave.length, completed: 0, succeeded: 0, failed: 0 });
      setPendingFiles((current) => current.map((pending) => filesToSave.some((item) => item.id === pending.id) ? { ...pending, status: "queued", error: undefined } : pending));

      const savedAssets: AdminAssetCandidate[] = [];
      const failedItems: PendingAdminAssetFile[] = [];
      let publicationCount = 0;
      const outcomes: Awaited<ReturnType<typeof shadowPublishThemeAsset>>[] = [];
      for (const pending of filesToSave) {
        setPendingFiles((current) => current.map((item) => item.id === pending.id ? { ...item, status: "uploading", error: undefined } : item));
        setUploadProgress((current) => current ? { ...current, activeFileName: pending.file.name } : current);
        let savedId = pending.savedId;
        try {
          const itemAnalysis = pending.file === file && analysis
            ? analysis
            : await analyzeImageFile(pending.file).catch(() => ({}));
          const savedAsset = savedId ? await getAdminAssetCandidate(savedId) : await saveAdminAssetCandidate({
            slotRole: representativeTarget.slotRole ?? saveSlotRole,
            platform: representativeTarget.platform,
            assetKind,
            analysis: itemAnalysis,
            bubbleAdjustment: assetKind === "bubble" ? bubbleAdjustment : undefined,
            bubbleSpec: assetKind === "bubble" ? bubbleSpec : undefined,
            title: pending.title.trim() || pending.file.name.slice(0, 100),
            note: getAdminAssetKindLabel(assetKind),
            tags: [],
            fileName: pending.file.name,
            mimeType: pending.file.type || "application/octet-stream",
            blob: pending.file,
            targets: saveTargets,
          }, (id, publication) => {
            savedId = id;
            publicationCount++;
            void publication.then(outcome => outcomes.push(outcome));
          });
          savedAssets.push(savedAsset);
          if (isCurrentSave()) {
            setPendingFiles((current) => current.map((item) => item.id === pending.id ? { ...item, status: "success", error: undefined } : item));
            setUploadProgress((current) => current ? { ...current, completed: current.completed + 1, succeeded: current.succeeded + 1, activeFileName: undefined } : current);
          }
        } catch (error) {
          console.error(error);
          const message = error instanceof Error && error.message ? error.message : "저장하지 못했습니다.";
          if (savedId) invalidateUnconfirmedSave(savedId);
          failedItems.push({ ...pending, savedId, status: "error", error: message });
          if (isCurrentSave()) {
            setPendingFiles((current) => current.map((item) => item.id === pending.id ? { ...item, status: "error", error: message } : item));
            setUploadProgress((current) => current ? { ...current, completed: current.completed + 1, failed: current.failed + 1, activeFileName: undefined } : current);
          }
        }
      }

      await whenShadowPublishesSettle();
      const publishing = publicationCount - outcomes.length;
      const published = outcomes.filter(item => (item.status === "published" || item.status === "already-active") && !item.previewsSkipped).length;
      const uncertain = failedItems.filter(item => item.savedId).length;
      const disabled = outcomes.filter(item => item.status === "disabled").length;
      const result = "저장 성공 " + savedAssets.length + " · 저장됨·확인 필요 " + uncertain + " · 실패 " + (failedItems.length - uncertain)
        + (outcomes.length || publishing ? " / 미리보기 게시 " + published + " · 비활성 " + disabled + " · 미게시 " + (outcomes.length - published - disabled) + " · 확인 중 " + publishing : "");
      if (!isCurrentSave()) return;
      if (savedAssets.length > 0) {
        applySavedAssets(savedAssets, saveKind);
      }

      if (failedItems.length === 0) {
        for (const pending of pendingFiles) URL.revokeObjectURL(pending.previewUrl);
        setTitle("");
        setPendingFiles([]);
        setFile(null);
        setBubbleGeometry({});
        setBubblePreviewEdits({});
        setBubbleVariantFiles({});
        setBubbleGeometryMode("manual");
        setAnalysis(null);
        setBubbleBuilderDraft(null);
        setUploadProgress(null);
        setBubbleWorkspaceMode("library");
        setNotice(result);
      } else {
        const failedIds = new Set(failedItems.map((item) => item.id));
        for (const pending of filesToSave) {
          if (!failedIds.has(pending.id)) URL.revokeObjectURL(pending.previewUrl);
        }
        const retryFile = failedItems[0]?.file ?? null;
        setPendingFiles(failedItems);
        if (uncertain && saveKind === "bubble") setBubbleWorkspaceMode("library");
        setUploadProgress(null);
        setFile(retryFile);
        setBubbleVariantFiles(retryFile ? { android: retryFile, ios: retryFile } : {});
        setAnalysis(null);
        if (uncertain && !savedAssets.length) { refreshUsage(); void refreshAssets(); }
        setNotice(result);
      }
      return failedItems.length === 0;
    } catch (error) {
      console.error(error);
      if (committedId) {
        invalidateUnconfirmedSave(committedId);
        setBubbleWorkspaceMode("library");
        setNotice("말풍선은 저장됐지만 후속 처리에 실패했습니다. 재시도하면 같은 후보를 갱신합니다.");
      } else {
        setNotice("관리 후보를 저장하지 못했습니다.");
      }
    } finally {
      setIsSavingAsset(false);
    }
  };

  const missing = currentItem?.missingPlatforms ?? [];
  const republishCatalog = async (asset: AdminAssetCandidate) => {
    if (republishingAssetId || deletingAssetId) return;
    setRepublishingAssetId(asset.id);
    try {
      const keys = new Set(missing.map(platform => asset.variants?.some(v => v.platform === platform) ? platform : "canonical" as const));
      if (!keys.size) keys.add("canonical");
      const results = await Promise.all(Array.from(keys, async variantKey => {
        const variant = asset.variants?.find(item => item.platform === variantKey);
        // A missing variant URL must fall back to its own storage path, never the parent bytes.
        const source = variant ? { ...asset, storagePath: variant.storagePath, fileName: variant.fileName, mimeType: variant.mimeType, previewUrl: variant.previewUrl, file: undefined, blob: undefined } : asset;
        if (source.mimeType !== "image/png") return "PNG만 지원";
        try {
          const canonical = await adminAssetToFile(source);
          const outcome = await shadowPublishThemeAsset({ kind: "admin", sourceId: asset.id, variantKey, canonical });
          if (outcome.status === "disabled") return "게시 비활성";
          if (outcome.status === "skipped") return "게시 실패 · " + outcome.reason;
          return outcome.previewsSkipped ? "미리보기 생성 생략" : "게시 완료";
        } catch { return "원본 조회 실패"; }
      }));
      setNotice(Array.from(keys, (key, index) => (key === "canonical" ? "원본" : key) + " " + results[index]).join(" · "));
      detailCacheRef.current.delete(asset.id);
      invalidate(legacy ? "legacy" : assetKind);
      await refreshAssets();
    } finally {
      setRepublishingAssetId(null);
    }
  };

  const remove = async (asset: AdminAssetListItem) => {
    if (deletingAssetId || !detailUsage?.complete || detailError) return;
    if (detailUsage.byAssetId[asset.id]?.length) return;
    if (blockBubbleWorkspaceChange()) return;
    try {
      setDeletingAssetId(asset.id);
      await deleteAdminAssetCandidate(asset.id);
      detailCacheRef.current.delete(asset.id);
      invalidate(legacy ? "legacy" : assetKind);
      setAssets((current) => current.filter((item) => item.id !== asset.id));
      void refreshAssets();
      if (editingAsset?.id === asset.id) {
        setEditingAsset(null);
        setDrawerOpen(false);
        setBubbleWorkspaceMode("library");
        setBubbleBuilderDraft(null);
        setBubbleBuilderInitial(null);
        setTitle("");
        setFile(null);
        setBubbleGeometry({});
        setBubblePreviewEdits({});
        setBubbleVariantFiles({});
      }
      setAssetPendingDelete(null);
      setNotice("관리 후보를 삭제했습니다.");
      refreshUsage();
    } catch (error) {
      console.error(error);
      setNotice(error instanceof Error ? error.message : "관리 후보를 삭제하지 못했습니다.");
      refreshUsage();
    } finally {
      setDeletingAssetId(null);
    }
  };

  const applyDroppedFiles = (files: FileList | File[] | null, options?: { queueMode?: "replace"; firstOnly?: boolean }) => {
    if (legacy) { setNotice("등록할 에셋 분류를 먼저 선택하세요."); return; }
    if (isSavingAsset) return;
    if (blockBubbleWorkspaceChange()) return;
    const selection = Array.from(files ?? []);
    const result = pickValidImageFiles(selection);
    if (result.files.length === 0) {
      setNotice("파일 제외 · " + (result.rejected.join(" · ") || "이미지 파일만 추가할 수 있습니다."));
      return;
    }
    const append = options?.queueMode !== "replace" && !editingAsset && assetKind !== "bubble";
    if (!append && confirmWorkspaceChange(() => applyDroppedFiles(selection, options))) return;
    const selectedFiles = assetKind === "bubble" || options?.firstOnly ? result.files.slice(0, 1) : result.files;
    setDrawerOpen(true);
    // A new image ends the old detail/source request as well as its editing state.
    editRequestRef.current += 1;
    setIsLoadingEditAsset(false);
    setBubbleBuilderInitial(null);
    const existingFiles = append ? pendingFiles.filter((pending) => pending.status !== "success") : [];
    const existingKeys = new Set(existingFiles.map((pending) => getAdminAssetFileKey(pending.file)));
    const nextFiles = selectedFiles.filter(item => {
      const key = getAdminAssetFileKey(item);
      if (existingKeys.has(key)) return false;
      existingKeys.add(key);
      return true;
    });
    const nextPendingFiles = append
      ? [...existingFiles, ...nextFiles.map(createPendingAdminAssetFile)]
      : nextFiles.map(createPendingAdminAssetFile);

    if (!append) {
      for (const pending of pendingFiles) URL.revokeObjectURL(pending.previewUrl);
    }
    setPendingItem(undefined);
    setFailedItem(undefined);
    setEditingAsset(null);
    setBubbleBuilderDraft(null);
    setTitle("");
    setAnalysis(null);
    setBubbleAdjustment({});
    setBubbleGeometry({});
    setBubblePreviewEdits({});
    setBubbleVariantFiles(nextPendingFiles[0] ? { android: nextPendingFiles[0].file, ios: nextPendingFiles[0].file } : {});
    setPendingFiles(nextPendingFiles);
    setUploadProgress(null);
    setFile(nextPendingFiles[0]?.file ?? null);

    const notices: string[] = [];
    if (nextFiles.length !== selectedFiles.length) notices.push("이미 대기열에 있는 파일은 제외했습니다.");
    if (result.rejected.length > 0) notices.push(result.rejected.join(" · "));
    if (assetKind === "bubble" && result.files.length > 1) notices.push("말풍선은 한 번에 한 장만 등록할 수 있습니다.");
    setNotice(notices.length ? "파일 제외 · " + notices.join(" ") : `${nextPendingFiles.length}개 이미지를 등록 대기열에 추가했습니다.`);
  };

  useEffect(() => {
    imageInputHandlerRef.current = applyDroppedFiles;
  });

  const removePendingFile = (id: string) => {
    if (isSavingAsset) return;
    if (blockBubbleWorkspaceChange()) return;
    const removed = pendingFiles.find((pending) => pending.id === id);
    if (!removed) return;
    URL.revokeObjectURL(removed.previewUrl);
    const nextPendingFiles = pendingFiles.filter((pending) => pending.id !== id);
    const nextFile = nextPendingFiles[0]?.file ?? null;
    setPendingFiles(nextPendingFiles);
    setUploadProgress(null);
    setFile(nextFile);
    setBubbleVariantFiles(nextFile ? { android: nextFile, ios: nextFile } : {});
    setAnalysis(null);
    if (!nextFile) {
      setBubbleBuilderDraft(null);
      setBubbleGeometry({});
      setBubblePreviewEdits({});
    }
  };

  const applyRecommendedBubbleAdjustment = () => {
    setBubbleAdjustment(createDefaultBubbleAdjustment(analysis));
    setBubbleGeometry({});
    setBubblePreviewEdits({});
    setBubbleGeometryMode("manual");
    setNotice("이미지 크기 기준으로 말풍선 조정값을 다시 맞췄습니다.");
  };
  useEffect(() => {
    recommendedAdjustmentRef.current = applyRecommendedBubbleAdjustment;
  });

  const clearFile = () => {
    if (filePreviewUrl) {
      URL.revokeObjectURL(filePreviewUrl);
    }
    for (const pending of pendingFiles) URL.revokeObjectURL(pending.previewUrl);

    setFile(null);
    setPendingFiles([]);
    setUploadProgress(null);
    setBubbleBuilderDraft(null);
    setBubbleGeometry({});
    setBubblePreviewEdits({});
    setBubbleVariantFiles({});

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  /**
   * 목록 항목으로 편집을 시작한다.
   *
   * 목록 DTO에는 말풍선 spec/design, variant 원본, target 원문이 없다 — 카드 수십 장에 실어
   * 보내지 않으려고 뺀 값들이다. 편집은 한 건이므로 그때 그 하나만 온전히 받는다.
   */
  const beginInPlaceEdit = async (item: AdminAssetListItem, opener: HTMLElement) => {
    if (isSavingAsset) return;
    if (blockBubbleWorkspaceChange()) return;
    if (confirmWorkspaceChange(() => { void beginInPlaceEdit(item, opener); })) return;
    drawerOpenerRef.current = opener;
    setEditingAsset(null);
    setFailedItem(undefined);
    setPendingItem(item);
    setTitle("");
    clearFile();
    setDrawerOpen(true);
    const requestId = ++editRequestRef.current;
    const requestedKind = assetKindRef.current;
    const isCurrentRequest = () => editRequestRef.current === requestId && assetKindRef.current === requestedKind;
    let asset: AdminAssetCandidate;
    try {
      setIsLoadingEditAsset(true);
      const cache = detailCacheRef.current;
      const cached = cache.get(item.id);
      cache.delete(item.id);
      if (cached && Date.now() - cached.fetchedAt < 300_000 && cached.asset.updatedAt === item.updatedAt) {
        cache.set(item.id, cached);
        asset = { ...cached.asset };
      } else {
        asset = await getAdminAssetCandidate(item.id);
        if (!isCurrentRequest()) return;
        rememberDetail(asset);
      }
    } catch (error) {
      if (!isCurrentRequest()) return;
      console.error(error);
      setPendingItem(undefined);
      setFailedItem(item);
      return;
    } finally {
      if (isCurrentRequest()) setIsLoadingEditAsset(false);
    }
    if (!isCurrentRequest()) return;
    setPendingItem(undefined);
    setEditingAsset(asset);
    setBubbleBuilderDraft(null);
    setBubbleBuilderInitial(null);
    setTitle(asset.title);
    setEnabled(asset.enabled);
    setFile(null);
    setBubbleVariantFiles({});
    setBubbleGeometry(asset.bubbleSpec?.geometry ?? {});
    setBubblePreviewEdits({});
    setBubbleGeometryMode(asset.bubbleDesign?.geometryMode ?? "manual");
    setAnalysis(asset.analysis ?? null);
    setBubbleAdjustment(asset.bubbleAdjustment ?? createDefaultBubbleAdjustment(asset.analysis));
    setNotice(null);
    if (legacy || !(asset.assetKind === "bubble" || asset.slotRole.startsWith("bubble_"))) return;
    setBubbleWorkspaceMode("adjust");
    try {
      setIsLoadingEditAsset(true);
      // 플랫폼별로 따로 받는다. 한 번에 묶으면 iOS 원본 하나가 없거나 서명이 만료됐을 때
      // 배치 전체가 실패해, 멀쩡한 Android 원본으로도 geometry를 못 고친다.
      const loadedFiles = await Promise.all((['android', 'ios'] as const).map(async (platform) => {
        try {
          return [platform, await adminAssetToFile(withAdminAssetPlatformVariant(asset, platform))] as const;
        } catch (error) {
          console.error(error);
          return [platform, undefined] as const;
        }
      }));
      if (!isCurrentRequest()) return;
      const platformFiles = Object.fromEntries(loadedFiles.filter(([, loaded]) => loaded)) as Partial<Record<ThemePlatform, File>>;
      const source = platformFiles.android ?? platformFiles.ios;
      if (!source) throw new Error("말풍선 원본을 어느 플랫폼에서도 받지 못했습니다.");
      if (!platformFiles.android || !platformFiles.ios) {
        setNotice("한쪽 플랫폼 원본을 받지 못했습니다. 받은 원본으로 편집을 이어갈 수 있습니다.");
      }
      setBubbleVariantFiles(platformFiles);
      setFile(source);
      if (asset.bubbleDesign) {
        const decorations = Object.fromEntries(await Promise.all(asset.bubbleDesign.decorations.map(async (decoration) => [decoration.layerId, await adminAssetBubbleDecorationToFile(decoration)] as const)));
        if (!isCurrentRequest()) return;
        setBubbleBuilderInitial({ recipe: asset.bubbleDesign.recipe, decorations });
      }
    } catch (error) {
      if (!isCurrentRequest()) return;
      console.error(error);
      setNotice("말풍선 원본을 불러오지 못했습니다. geometry 저장은 다시 시도할 수 있습니다.");
    } finally {
      if (isCurrentRequest()) setIsLoadingEditAsset(false);
    }
  };

  const exitInPlaceEdit = () => {
    if (isSavingAsset || blockBubbleWorkspaceChange() || confirmWorkspaceChange(exitInPlaceEdit)) return;
    setIsLoadingEditAsset(false);
    editRequestRef.current += 1;
    setPendingItem(undefined);
    setFailedItem(undefined);
    setEditingAsset(null);
    setBubbleBuilderDraft(null);
    setBubbleBuilderInitial(null);
    setTitle("");
    clearFile();
    requestBubbleWorkspaceMode("library");
    setNotice("새 후보 등록으로 돌아왔습니다.");
  };

  const applyBubbleBuilder = async (result: GeneratedBubbleDesign, decorations: Partial<Record<string, File>>) => {
    if (!bubbleAnchorSlot || bubbleEditLocked) return false;
    const variant = bubbleVariantFromRole(editingAsset?.slotRole ?? bubbleAnchorSlot.role);
    if (!variant) return false;
    try {
      // 저장된 geometryMode가 generated여도 현재 편집 세션에서 수동 조정했다면
      // 재생성 결과가 그 값을 덮어쓴다. 새 후보에서 아직 빌더 결과가 없는 첫 적용은 묻지 않는다.
      const hasManualGeometryToReplace = bubbleGeometryMode === "manual" && Boolean(editingAsset || bubbleBuilderDraft);
      if (hasManualGeometryToReplace && typeof window !== "undefined" && !window.confirm("빌더를 다시 적용하면 수동 geometry 조정값이 자동 계산값으로 바뀝니다. 계속할까요?")) return false;
      const results = await Promise.all((['android', 'ios'] as const).map((platform) => generateBubbleAsset({ spec: result.spec, platform, variant, decorationFiles: decorations })));
      const android = results.find((item) => item.asset.platform === "android")?.asset;
      const ios = results.find((item) => item.asset.platform === "ios")?.asset;
      if (!android?.markers || !ios?.insets || !ios.stretch) throw new Error("INVALID_BUBBLE_BUILDER_RESULT");
      const nextGeometry: Partial<Record<ThemePlatform, BubbleGeometry>> = {};
      for (const generated of results) {
        if (generated.asset.geometry) nextGeometry[generated.asset.platform] = generated.asset.geometry;
      }
      const nextSpec = { androidMarkers: android.markers, iosInsets: ios.insets, iosStretch: ios.stretch };
      setBubbleBuilderDraft({ recipe: result.spec, decorations, variants: results, bubbleSpec: { ...nextSpec, geometry: nextGeometry } });
      dirtyRef.current = true;
      setBubbleBuilderInitial({ recipe: result.spec, decorations });
      setBubbleAdjustment({ markers: android.markers, insets: ios.insets, stretch: ios.stretch });
      setBubbleGeometry(nextGeometry);
      setBubblePreviewEdits({});
      setBubbleVariantFiles({ android: android.file, ios: ios.file });
      setBubbleGeometryMode("generated");
      for (const pending of pendingFiles) URL.revokeObjectURL(pending.previewUrl);
      setPendingFiles([]);
      setUploadProgress(null);
      setFile(android.file);
      setTitle((current) => current || "말풍선 빌더 후보");
      setBubbleWorkspaceMode("adjust");
      setNotice("Android/iOS 말풍선 결과를 만들었습니다. 저장하면 하나의 관리 후보로 등록됩니다.");
      return true;
    } catch (error) {
      console.error(error);
      setNotice("말풍선 빌더 결과를 준비하지 못했습니다.");
      return false;
    }
  };

  const usageCount = (id: string) => usageIndex?.counts?.[id] ?? usageIndex?.byAssetId[id]?.length ?? (usageIndex?.complete && !usageIndex.unknownReferences && !usageError ? 0 : undefined);

  const closeDrawer = () => {
    if (isSavingAsset || blockBubbleWorkspaceChange() || confirmWorkspaceChange(closeDrawer)) return;
    exitInPlaceEdit();
    setIsLoadingEditAsset(false);
    setDrawerOpen(false);
    setNotice(null);
  };
  useEffect(() => {
    if (!drawerOpen) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector('[role="dialog"]')) closeDrawer();
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  });
  const workbench = assetKind === "bubble" && !bubbleEditLocked && bubbleWorkspaceMode !== "library";

  return (
    <main className="grid h-[100dvh] grid-rows-[auto_minmax(0,1fr)] overflow-hidden bg-tt-surface-faint text-tt-ink [--color-error-container:#fff1f2]">
      <header className="flex min-h-12 items-center justify-between gap-4 border-b border-tt-line bg-white px-4 lg:h-14">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/admin" onClick={(event) => {
            if (isSavingAsset || blockBubbleWorkspaceChange()) { event.preventDefault(); return; }
            if (confirmWorkspaceChange(() => { dirtyRef.current = false; window.location.assign("/admin"); })) event.preventDefault();
          }} className="rounded-full px-2 py-1 text-xs font-black text-[var(--color-on-surface-variant)] transition hover:bg-[var(--color-surface-low)] hover:text-[var(--color-on-surface)]">← 관리자</Link>
          <span className="h-4 w-px bg-[var(--color-outline-variant)]" aria-hidden="true" />
          <h1 className="truncate font-[var(--font-display)] text-base font-semibold text-[var(--color-on-surface)]">에셋 워크스페이스</h1>

        </div>
        <div className="flex items-center gap-2">
          {isSavingAsset ? <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-info-container)] px-3 py-1.5 text-xs font-black text-[var(--color-info-strong)]"><LoaderCircle size={13} className="animate-spin" /> 저장 중</span> : null}
          {notice ? <span role="status" aria-live="polite" className="max-h-24 max-w-[42vw] overflow-auto break-all rounded-xl border border-[var(--color-outline-variant)] bg-white px-3 py-1.5 text-xs font-bold text-[var(--color-on-surface-variant)] lg:max-h-12">{notice}<button type="button" aria-label="알림 닫기" className="ml-2" onClick={() => setNotice(null)}>×</button></span> : null}
        </div>
      </header>

      <div className="relative flex min-h-0">
          {drawerOpen && <aside aria-label={detailItem ? "에셋 상세 및 수정" : "에셋 등록 패널"} className="absolute inset-y-0 right-0 z-20 w-[400px] max-w-full shrink-0 overflow-y-auto border-l border-tt-line bg-white shadow-lg lg:relative lg:order-last">
              <div className="flex items-center justify-between gap-2 border-b border-[var(--color-outline-variant)] px-4 py-4">
                  <span className="min-w-0">
                    <span className="block text-sm font-black text-[var(--color-on-surface)]">{detailItem ? "에셋 수정" : "에셋 등록"}</span>
                    <span className="mt-1 block truncate text-xs font-semibold text-[var(--color-on-surface-variant)]">
                    {detailItem?.title ?? getAdminAssetKindLabel(assetKind)}
                  </span>
                </span>
                <button ref={drawerCloseRef} type="button" aria-label="패널 닫기" onClick={closeDrawer} className="rounded-lg p-2 hover:bg-tt-surface-faint"><X size={18} /></button>
              </div>
              {isLoadingEditAsset ? <div className="inline-flex items-center gap-2 border-t border-[var(--color-outline-variant)] px-4 py-2.5 text-xs font-bold text-[var(--color-on-surface-variant)]"><LoaderCircle size={14} className="animate-spin" /> 원본 불러오는 중</div> : null}
              {failedItem ? <div role="alert" className="grid gap-3 p-4 text-sm">
                후보 정보를 불러오지 못했습니다.
                <button type="button" onClick={event => void beginInPlaceEdit(failedItem, drawerOpenerRef.current ?? event.currentTarget)}>다시 시도</button>
              </div> : pendingItem ? <fieldset disabled aria-label="에셋 수정" aria-busy="true" className="grid min-w-0 gap-4 p-4 text-sm">
                {adminAssetListTileUrl(pendingItem) &&
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="h-64 w-full rounded-lg bg-tt-surface-faint object-contain" src={adminAssetListTileUrl(pendingItem)} alt={pendingItem.title} />}
                <label>후보 이름<input className="mt-2 w-full rounded-lg border border-tt-line p-2" value={pendingItem.title} readOnly /></label>
                <label><input type="checkbox" checked={pendingItem.enabled} readOnly /> {pendingItem.enabled ? "공개" : "비공개"}</label>
                <p>{usageCount(pendingItem.id) === undefined ? "연결 확인 필요" : "템플릿 " + usageCount(pendingItem.id) + "개"}</p>
                <button type="button" className="rounded-lg bg-tt-line p-3">변경 저장</button>
                <button type="button">삭제</button>
              </fieldset> :
                <fieldset id="admin-asset-add-panel" disabled={isSavingAsset || isLoadingEditAsset} className="relative grid min-w-0 gap-3 border-0 p-4" role="region" aria-busy={isSavingAsset || isLoadingEditAsset} aria-label={editingAsset ? "에셋 수정" : "에셋 등록"}>
                  {editingAsset ? <AdminAssetInspector key={editingAsset.id} asset={editingAsset} enabled={enabled} onChange={setEnabled} disabled={isSavingAsset} onRefreshed={rememberDetail} /> : null}
                  {editingAsset ? <div className="grid gap-1 text-xs text-tt-ink-muted">
                    <p>추천 범위 · {formatAdminAssetTargets(editingAsset, slots)}</p>
                    <p>미리보기 {currentItem?.catalogRegistered === undefined ? "게시 여부 미확인" : currentItem.catalogRegistered ? "게시됨" : missing.length ? "미게시 · " + missing.map(platform => platform === "ios" ? "iOS" : "Android").join(", ") : "미게시"}</p>
                    {currentItem?.catalogRegistered === false && (editingAsset.mimeType !== "image/png" && !editingAsset.variants?.length
                      ? <p>미리보기 게시는 PNG만 지원합니다.</p>
                      : <button type="button" className="justify-self-start py-2 font-bold text-blue-700" disabled={Boolean(republishingAssetId)} onClick={() => void republishCatalog(editingAsset)}>누락 미리보기 재게시</button>)}
                  </div> : <p className="text-xs font-semibold text-tt-ink-muted">저장 시 즉시 추천 후보로 노출됩니다.</p>}
                  {editingAsset?.assetKind === "bubble" ? <p className="text-xs text-[var(--color-on-surface-variant)]">조정값은 현재 후보에 저장합니다. 이미지 변형을 적용하면 편집한 이미지로 새 후보를 만듭니다.</p> : null}
                  {isSavingAsset ? (
                    <div className="absolute inset-0 z-10 grid place-items-center bg-white/72 backdrop-blur-[1px]" role="status" aria-live="polite">
                      <div className="inline-flex items-center gap-2 rounded-full border border-[var(--color-info-outline)] bg-[var(--color-info-container)] px-4 py-2 text-sm font-black text-[var(--color-info-strong)] shadow-sm">
                        <LoaderCircle size={17} className="animate-spin" aria-hidden="true" />
                        {uploadTotal > 1 ? `${uploadCompleted}/${uploadTotal}개 완료` : selectedSaveTargets.length > 1 ? `${selectedSaveTargets.length}개 슬롯 저장 중` : "관리 후보 저장 중"}
                      </div>
                    </div>
                  ) : null}
              {(editingAsset || bubbleBuilderDraft) && <label className="grid gap-1 text-sm font-semibold">
                <span className="flex justify-between">후보 이름 <small>{title.length}/100</small></span>
                <input aria-label="후보 이름" maxLength={100} className="h-10 rounded-lg border border-tt-line px-3" value={title} onChange={event => setTitle(event.currentTarget.value)} />
              </label>}

              {!editingAsset ? <div className="grid gap-2">
                <span className="text-sm font-black text-[var(--color-on-surface)]">
                  이미지 파일
                </span>

                <div
                  role="button"
                  tabIndex={0}
                  aria-label="이미지 파일 여러 개 선택 또는 끌어놓기"
                  onKeyDown={(event) => {
                    if (event.target !== event.currentTarget) return;
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  className={`grid gap-2 rounded-2xl border-2 border-dashed px-4 py-5 transition ${dragActive
                    ? "border-[var(--color-info)] bg-[var(--color-info-container)] shadow-[inset_0_0_0_1px_rgba(0,0,0,0.12)]"
                    : "border-[var(--color-outline-variant)] bg-[var(--color-surface-low)]"
                    }`}
                  onDragEnter={(event) => {
                    event.preventDefault();
                    setDragActive(true);
                  }}
                  onDragOver={(event) => {
                    event.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={(event) => {
                    event.preventDefault();
                    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
                    setDragActive(false);
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    setDragActive(false);
                    applyDroppedFiles(event.dataTransfer.files);
                  }}
                >
                  <strong className="text-sm font-black text-[var(--color-on-surface)]">
                    {dragActive
                      ? "여기에 놓으면 추가됩니다."
                      : pendingFiles.length > 1
                        ? `${pendingFiles.length}개 이미지 선택됨`
                        : file
                        ? file.name
                        : "이미지를 끌어오거나 선택하세요."}
                  </strong>

                  <span className="text-xs font-semibold text-[var(--color-on-surface-variant)]">
                    PNG, JPEG, WebP · 여러 장 선택 · Ctrl+V 붙여넣기 지원
                  </span>

                  {pendingFiles.length > 0 ? (
                    <div className="mt-2 grid max-h-72 gap-2 overflow-y-auto overscroll-y-contain [overflow-anchor:none] pr-1">
                      {pendingFiles.map((pending) => (
                        <div key={pending.id} className="flex items-center gap-2 rounded-xl border border-[var(--color-outline-variant)] bg-white p-2">
                          <div className="size-12 shrink-0 overflow-hidden rounded-lg border border-[var(--color-outline-variant)]" style={assetKind === "background" ? undefined : TRANSPARENCY_CHECKER_STYLE}>
                            <div className="size-full bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${pending.previewUrl})` }} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-black text-[var(--color-on-surface)]">{pending.file.name}</p>
                            <label className="flex items-center gap-1 text-xs">
                              <input aria-label={pending.file.name + " 후보 이름"} disabled={Boolean(pending.savedId)} className="my-1 h-8 min-w-0 flex-1 rounded border px-2" maxLength={100} value={pending.title} onChange={event => {
                                const value = event.currentTarget.value;
                                setPendingFiles(items => items.map(item => item.id === pending.id ? { ...item, title: value } : item));
                              }} />
                              {pending.title.length}/100
                            </label>
                            <p className={`mt-0.5 inline-flex items-center gap-1 text-[11px] font-bold ${pending.status === "error" ? "text-red-600" : pending.status === "success" ? "text-emerald-700" : "text-[var(--color-on-surface-variant)]"}`}>
                              {pending.status === "uploading" ? <LoaderCircle size={11} className="animate-spin" aria-hidden="true" /> : pending.status === "success" ? <Check size={11} aria-hidden="true" /> : pending.status === "error" ? <AlertTriangle size={11} aria-hidden="true" /> : null}
                              {pending.status === "uploading" ? "저장 중" : pending.status === "success" ? "저장 완료" : pending.status === "error" ? pending.savedId ? "저장됨·확인 필요" : "저장 실패" : "저장 대기"}
                            </p>
                            {pending.error && <p className="break-all text-xs text-red-700">{pending.error}</p>}
                          </div>
                          <button type="button" aria-label={`${pending.file.name} 제거`} disabled={isSavingAsset} onClick={() => removePendingFile(pending.id)} className="grid size-8 shrink-0 place-items-center rounded-lg text-[var(--color-on-surface-variant)] transition hover:bg-red-50 hover:text-red-600 disabled:pointer-events-none disabled:opacity-40">
                            <X size={15} aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : filePreviewUrl ? (
                    <div
                      className="mt-2 aspect-[4/3] max-h-64 overflow-hidden rounded-2xl border border-[var(--color-outline-variant)]"
                      style={TRANSPARENCY_CHECKER_STYLE}
                    >
                      <div
                        className="size-full bg-contain bg-center bg-no-repeat"
                        style={{ backgroundImage: `url(${filePreviewUrl})` }}
                      />
                    </div>
                  ) : null}

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    multiple={assetKind !== "bubble"}
                    className="hidden"
                    onChange={(event) => {
                      const files = Array.from(event.currentTarget.files ?? []);
                      event.currentTarget.value = "";
                      applyDroppedFiles(files);
                    }}
                  />

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className="group inline-flex min-h-10 items-center gap-2 rounded-full border border-[var(--color-info-outline)] bg-[var(--color-info-container)] px-4 text-xs font-black text-[var(--color-info-strong)] shadow-sm transition duration-200 ease-out hover:-translate-y-0.5 hover:border-[var(--color-info-outline-strong)] hover:bg-[var(--color-info-container-high)] hover:shadow-md active:translate-y-0 active:scale-[0.98]"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <ImagePlus
                        size={15}
                        aria-hidden="true"
                        className="transition duration-200 group-hover:scale-110 group-hover:rotate-3"
                      />
                      이미지 선택
                    </button>

                    <button
                      type="button"
                      className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[var(--color-outline-variant)] bg-white px-4 text-xs font-black text-[var(--color-on-surface-variant)] transition duration-200 ease-out hover:-translate-y-0.5 hover:border-[var(--color-info-outline)] hover:bg-[var(--color-info-container)] hover:text-[var(--color-info-strong)] active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-45"
                      disabled={!file || pendingFiles.length > 1 || bubbleEditLocked}
                      onClick={() => setImageEditOpen(true)}
                    >
                      <Edit3 size={15} aria-hidden="true" />
                      이미지 편집
                    </button>

                    <button
                      type="button"
                      disabled={!file && pendingFiles.length === 0}
                      onClick={clearFile}
                      className="inline-flex min-h-10 items-center gap-2 rounded-full border border-red-200 bg-red-50 px-4 text-xs font-black text-red-600 transition duration-200 hover:-translate-y-0.5 hover:border-red-300 hover:bg-red-100 hover:text-red-700 active:translate-y-0 disabled:pointer-events-none disabled:opacity-40"
                    >
                      <Trash2 size={15} />
                      이미지 제거
                    </button>
                  </div>
                </div>
              </div> : null}
              {showUploadProgress ? (
                <section className="grid gap-2 rounded-2xl border border-[var(--color-info-outline)] bg-[var(--color-info-container)] px-4 py-3" role="status" aria-live="polite">
                  <div className="flex items-center justify-between gap-3 text-xs font-black text-[var(--color-info-strong)]">
                    <span>{uploadProgress ? `${uploadCompleted}/${uploadTotal}개 처리됨` : `${pendingFiles.length}개 선택됨`}</span>
                    {uploadProgress ? <span>성공 {uploadProgress.succeeded} · 실패 {uploadProgress.failed}</span> : <span>저장하면 파일별 후보로 등록됩니다.</span>}
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-white/80" role="progressbar" aria-label="에셋 업로드 진행률" aria-valuemin={0} aria-valuemax={uploadTotal || 1} aria-valuenow={uploadCompleted}>
                    <div className="h-full rounded-full bg-[var(--color-info)] transition-[width] duration-300" style={{ width: `${uploadPercent}%` }} />
                  </div>
                  {isSavingAsset && uploadProgress?.activeFileName ? <p className="truncate text-[11px] font-semibold text-[var(--color-on-info-container)]">현재 저장 중: {uploadProgress.activeFileName}</p> : null}
                </section>
              ) : null}
              {file ? (
                <div className="rounded-2xl bg-[var(--color-surface-low)] px-4 py-3 text-xs font-bold text-[var(--color-on-surface-variant)]">
                  자동 분석: {describeAdminAssetAnalysis(analysis ?? undefined)}
                </div>
              ) : null}
              {guidanceItems.length > 0 ? (
                <div className="grid gap-2 px-4 py-3 border rounded-2xl border-amber-200 bg-amber-50">
                  <div className="flex items-center gap-2 text-sm font-black text-amber-950">
                    <AlertTriangle size={17} aria-hidden="true" />
                    저장 전 확인
                  </div>
                  <ul className="grid gap-1.5">
                    {guidanceItems.map((item) => (
                      <li key={item} className="text-xs font-semibold leading-5 text-amber-900">{item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {assetKind === "bubble" ? (
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className="rounded-lg bg-[var(--color-inverse-surface)] px-3 py-2 text-xs font-black text-[var(--color-inverse-on-surface)] transition hover:bg-[var(--color-on-surface)] disabled:cursor-not-allowed disabled:opacity-50" disabled={bubbleEditLocked} onClick={() => requestBubbleWorkspaceMode("builder")}>말풍선 빌더 열기</button>
                  <button type="button" className="rounded-lg border border-[var(--color-outline-variant)] px-3 py-2 text-xs font-black text-[var(--color-on-surface-variant)] transition hover:bg-[var(--color-surface-low)] disabled:cursor-not-allowed disabled:opacity-50" disabled={bubbleEditLocked} onClick={() => requestBubbleWorkspaceMode("adjust", !editingAsset)}>중앙에서 조정</button>
                </div>
              ) : null}

              {editingAsset ? <AdminAssetConnections assetId={editingAsset.id} usage={detailUsage} error={detailError} onRetry={refreshUsage} /> : null}
              {editingAsset ? <div className="flex justify-end"><button type="button" disabled={isSavingAsset || isLoadingEditAsset || Boolean(deletingAssetId)} onClick={() => {
                setAssetPendingDelete(toAdminAssetListItem(editingAsset)); refreshUsage();
              }} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 disabled:opacity-40"><Trash2 size={14} aria-hidden="true" />에셋 삭제</button></div> : null}
              <button className="sticky bottom-0 z-10 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[var(--color-inverse-surface)] px-4 py-2 text-sm font-black text-[var(--color-inverse-on-surface)] shadow-md transition hover:bg-[var(--color-on-surface)] disabled:cursor-not-allowed disabled:bg-[var(--color-surface-low)] disabled:text-[var(--color-on-surface-variant)] disabled:shadow-none" type="button" disabled={!canSaveAsset} onClick={requestSave}>
                {isSavingAsset ? <LoaderCircle size={17} className="animate-spin" aria-hidden="true" /> : null}
                {isSavingAsset ? "저장 중" : editingAsset ? "변경 저장" : pendingFiles.some(item => item.status === "error") ? "남은 항목 재시도" : bubbleBuilderDraft?.committedId ? "빌더 후보 재시도" : bubbleBuilderDraft ? "빌더 후보 저장" : pendingFiles.length > 1 ? `${pendingFiles.length}개 후보 저장` : "관리 후보 저장"}
              </button>
                </fieldset>}
            </aside>}
            <section className="relative min-w-0 flex-1">
              {workbench ? <div className="h-full overflow-auto p-4" inert={isSavingAsset || isLoadingEditAsset}>
                <div className="absolute left-1/2 top-3 z-30 -translate-x-1/2">
                  <div className="pointer-events-auto inline-flex rounded-full border border-tt-line-strong bg-white/95 p-1 shadow-[0_8px_24px_rgba(0,0,0,0.16)] backdrop-blur">
                    <button type="button" onClick={() => requestBubbleWorkspaceMode("library")} aria-label="말풍선 후보 라이브러리 보기" aria-pressed={false} title="후보 라이브러리" className="grid size-8 place-items-center rounded-full text-tt-ink-muted hover:bg-tt-surface-faint"><Library size={15} aria-hidden="true" /></button>
                    <button type="button" onClick={() => requestBubbleWorkspaceMode("adjust")} aria-label="말풍선 편집 화면 보기" aria-pressed={bubbleWorkspaceMode === "adjust"} title="말풍선 편집" className={`grid size-8 place-items-center rounded-full transition ${bubbleWorkspaceMode === "adjust" ? "bg-tt-ink text-white shadow-sm" : "text-tt-ink-muted hover:bg-tt-surface-faint hover:text-tt-ink-soft"}`}><SlidersHorizontal size={15} aria-hidden="true" /></button>
                  </div>
                </div>

                <div className="grid min-h-full content-start gap-4">
                  <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-outline-variant)] pb-3">
                    <div>
                      <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[var(--color-info-strong)]">Bubble workbench</span>
                      <h2 className="mt-1 text-lg font-black text-[var(--color-on-surface)]">{bubbleWorkspaceMode === "builder" ? "나만의 말풍선 만들기" : "말풍선 편집"}</h2>
                    </div>
                  </header>
                  {bubbleWorkspaceMode === "builder" ? (
                    <BubbleBuilderEditor
                      ref={builderEditorRef}
                      onCloseCancelled={() => { pendingBuilderTransitionRef.current = null; }}
                      side={selectedBubbleSlot}
                      variant={bubbleVariantFromRole(bubbleAnchorSlot?.role ?? "") ?? "first"}
                      slotLabel="말풍선"
                      platform={bubblePreviewPlatform}
                      initialSpec={bubbleBuilderDraft?.recipe ?? bubbleBuilderInitial?.recipe}
                      initialDecorationFiles={bubbleBuilderDraft?.decorations ?? bubbleBuilderInitial?.decorations}
                      closeOnApply={false}
                      onClose={() => {
                        const action = pendingBuilderTransitionRef.current;
                        pendingBuilderTransitionRef.current = null;
                        setBubbleWorkspaceMode("library");
                        if (!action) return;
                        builderTransitionBypassRef.current = true;
                        try { if (!confirmWorkspaceChange(action)) action(); } finally { builderTransitionBypassRef.current = false; }
                      }}
                      onApply={applyBubbleBuilder}
                      onDecorationReadPendingChange={handleBubbleDecorationReadPendingChange}
                    />
                  ) : (
                    <div className="grid gap-4">
                      {editingAsset ? <div className="flex flex-wrap items-center justify-between gap-3 border border-[var(--color-info-container-high)] bg-[var(--color-info-container)] px-4 py-3 text-xs font-bold text-[var(--color-info-strong)]"><span>편집 중 · {editingAsset.title}</span><button type="button" className="rounded-md bg-white px-2.5 py-1.5 font-black text-[var(--color-on-surface-variant)]" onClick={exitInPlaceEdit}>새 후보</button></div> : null}
                      {bubbleBuilderDraft ? <div className="border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold leading-5 text-emerald-800">빌더 결과가 준비되었습니다. 우측 패널에서 저장하면 Android/iOS 후보가 함께 등록됩니다.</div> : null}
                      {selectedBubbleEditorSlot ? (
                        <MobileBubbleEditor
                          slot={selectedBubbleEditorSlot}
                          bubbleSlot={selectedBubbleSlot}
                          platform={bubbleEditorPlatform}
                          sourceFile={adminBubbleSourceFile ?? null}
                          geometry={bubbleGeometry[bubbleEditorPlatform]}
                          markers={bubbleAdjustment.markers}
                          insets={bubbleAdjustment.insets}
                          stretch={bubbleAdjustment.stretch}
                          showFlip={false}
                          resetGeometryOnSourceChange={!editingAsset && !bubbleBuilderDraft}
                          onApply={({ editedFile, geometry, markers, insets, stretch }) => {
                            if (workspaceRequestId !== editRequestRef.current) return;
                            if (editingAsset && editedFile) {
                              const createEditedCandidate = () => {
                                applyDroppedFiles([editedFile], { queueMode: "replace", firstOnly: true });
                                setBubbleGeometry({ android: geometry, ios: geometry });
                                setBubbleAdjustment({ markers, insets, stretch });
                                setBubblePreviewEdits({});
                                setNotice("편집한 이미지로 새 후보를 준비했습니다. 저장하면 별도 에셋으로 등록됩니다.");
                              };
                              if (!confirmWorkspaceChange(createEditedCandidate)) createEditedCandidate();
                              return;
                            }
                            if (editBaselineRef.current) editBaselineRef.current.bubbleNormalized = true;
                            const editorPlatform = bubbleEditorPlatform;
                            if (editedFile) {
                              setBubbleVariantFiles((current) => ({ ...current, [editorPlatform]: editedFile }));
                              if (editorPlatform === "android") {
                                setFile(editedFile);
                                setPendingFiles(items => items.map(item => ({ ...item, file: editedFile })));
                              }
                            }
                            // 공통 편집기에서 확정한 geometry는 두 플랫폼에 동일한 기준으로 저장한다.
                            setBubbleGeometry((current) => ({ ...current, android: geometry, ios: geometry }));
                            setBubblePreviewEdits((current) => {
                              const next = { ...current };
                              delete next.android;
                              delete next.ios;
                              return next;
                            });
                            setBubbleAdjustment((current) => ({ ...current, markers, insets, stretch }));
                            setBubbleGeometryMode("manual");
                          }}
                          onPreviewChange={({ geometry, markers, insets, stretch, isInitial }) => {
                            if (workspaceRequestId !== editRequestRef.current) return;
                            const baseline = editBaselineRef.current;
                            if (editingAsset && baseline?.asset === editingAsset && !baseline.bubbleNormalized && isInitial) {
                              // Normalize the first passive preview only. Preserve the saved title baseline,
                              // and never rebase unsaved geometry when the editor remounts.
                              const saved = JSON.parse(baseline.signature) as Record<string, unknown>;
                              baseline.signature = JSON.stringify({ ...saved,
                                bubbleAdjustment: { ...bubbleAdjustment, markers: bubbleAdjustment.markers ?? markers, insets: bubbleAdjustment.insets ?? insets, stretch: bubbleAdjustment.stretch ?? stretch },
                                bubbleSpec: bubbleAdjustmentToSpec({ markers, insets, stretch }, { ...bubbleGeometry, android: geometry, ios: geometry }),
                              });
                              baseline.bubbleNormalized = true;
                            } else if (baseline && isInitial === false) baseline.bubbleNormalized = true;
                            setBubbleAdjustment((current) => current.markers && current.insets && current.stretch
                              ? current
                              : { ...current, markers: current.markers ?? markers, insets: current.insets ?? insets, stretch: current.stretch ?? stretch });
                            // onApply와 같은 규칙 — 공통 편집기가 만든 값은 두 플랫폼에 함께 반영한다.
                            // 편집기 플랫폼(사실상 android)에만 쓰면 `bubblePreviewEdits.ios`가
                            // 영영 비어, insets/stretch가 저장 시 옛 DB 값으로 되돌아간다.
                            const previewEdit = { geometry, markers, insets, stretch };
                            setBubblePreviewEdits((current) => ({ ...current, android: previewEdit, ios: previewEdit }));
                          }}
                        />
                      ) : (
                        <div className="rounded-2xl border border-dashed border-[var(--color-outline-variant)] bg-white px-4 py-6 text-center text-sm font-bold text-[var(--color-on-surface-variant)]">편집할 말풍선 원본을 선택하세요.</div>
                      )}
                      <AdminBubbleTextPreview
                        sourceFile={adminBubbleSourceFile}
                        platform={bubbleEditorPlatform}
                        slot={selectedBubbleSlot}
                        edit={bubblePreviewEdit}
                        text={bubblePreviewText}
                        onTextChange={setBubblePreviewText}
                      />
                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => requestBubbleWorkspaceMode("builder")} className="rounded-lg bg-[var(--color-inverse-surface)] px-3 py-2 text-xs font-black text-[var(--color-inverse-on-surface)] transition hover:bg-[var(--color-on-surface)]">빌더로 다시 만들기</button>
                      </div>
                    </div>
                  )}
                </div>
              </div> : null}
              <div hidden={workbench} className="h-full overflow-y-auto px-5 pb-6" onDragOver={event => event.preventDefault()} onDrop={event => {
                event.preventDefault();
                applyDroppedFiles(event.dataTransfer.files);
              }}>
              <nav aria-label="에셋 분류" className="flex gap-6 overflow-x-auto border-b border-tt-line">
                {slotGroups.map(({kind}) => <button key={kind} type="button" disabled={isSavingAsset} aria-pressed={!legacy && kind === assetKind} onClick={() => selectAssetKind(kind)} className="shrink-0 border-b-2 border-transparent px-1 py-4 text-sm font-bold text-tt-ink-muted aria-pressed:border-tt-ink aria-pressed:text-tt-ink">{getAdminAssetKindLabel(kind)}</button>)}
                <button type="button" disabled={isSavingAsset} aria-pressed={legacy} onClick={() => selectAssetKind("legacy")} className="shrink-0 border-b-2 border-transparent px-1 py-4 text-sm font-bold text-tt-ink-muted aria-pressed:border-tt-ink aria-pressed:text-tt-ink">미분류</button>
              </nav>
              <div className="my-4 flex flex-wrap items-baseline gap-3">
                <h2 className="text-lg font-bold">{legacy ? "미분류" : getAdminAssetKindLabel(assetKind)} {total}개{!legacy && ` · ${activeKindSlots.length}개 역할에 추천`}</h2>
                <details hidden={legacy} className="text-xs text-tt-ink-muted"><summary className="cursor-pointer">적용 역할 보기</summary>{activeKindSlots.map(slot => slot.label).join(" · ")}</details>

              </div>
              <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
                <label className="flex h-10 min-w-40 flex-1 items-center gap-2 rounded-lg border border-tt-line bg-white px-3">
                  <Search size={16} /><input className="min-w-0 flex-1" aria-label="에셋 검색" maxLength={100} placeholder="이름, 파일명 또는 역할 검색" value={assetSearch} onChange={event => setAssetSearch(event.target.value)} />
                </label>
                <select aria-label="정렬" className="h-10 rounded-lg border border-tt-line bg-white px-3" value={assetSort + "-" + assetSortDirection} onChange={event => {
                  const [key, direction] = event.target.value.split("-");
                  if (isAdminAssetListSortKey(key)) setAssetSort(key);
                  setAssetSortDirection(direction === "asc" ? "asc" : "desc");
                }}>
                  <option value="created-desc">최근 등록순</option><option value="created-asc">오래된 등록순</option>
                  <option value="updated-desc">최근 수정순</option><option value="updated-asc">오래된 수정순</option>
                  <option value="title-asc">이름순</option><option value="title-desc">이름 역순</option>
                </select>
                <select aria-label="시스템 템플릿 연결 필터" value={usageFilter} onChange={(event) => setUsageFilter(event.currentTarget.value as typeof usageFilter)} className="h-10 rounded-lg border border-tt-line bg-white px-3">
                  <option value="all">전체</option><option value="linked" disabled={!usageIndex || Boolean(usageError)}>템플릿 연결</option>
                  <option value="unlinked" disabled={!usageIndex?.complete || Boolean(usageError) || Boolean(usageIndex?.unknownReferences)}>미연결</option><option value="unknown" disabled={!usageIndex || Boolean(usageError)}>확인 필요</option>
                  <option value="hidden">비공개</option>
                  <option value="missing">미리보기 미게시</option>
                </select>
                <span className="text-xs">표시 {filteredAssets.length} / 전체 {total}</span>
                <button type="button" disabled={isSavingAsset || legacy} className="h-10 rounded-lg bg-tt-ink px-4 font-bold text-white" onClick={event => {
                  drawerOpenerRef.current = event.currentTarget;
                  if (detailItem || isLoadingEditAsset) exitInPlaceEdit();
                  setDrawerOpen(true);
                }}>+ 에셋 등록</button>
                {usageFilter === "unlinked" && usageIndex && (!usageIndex.complete || usageIndex.unknownReferences > 0) ? <span role="status">미연결 판정 불가 · 전체 후보 표시 중</span> : null}
                {!usageIndex ? <span role="status">{usageError ? "연결 조회 실패 · 전체 후보 표시 중" : "연결 조회 중 · 전체 후보 표시 중"}</span> : null}
                {usageError ? <button type="button" onClick={refreshUsage} className="underline">연결 조회 재시도</button> : null}
              </div>
              {usageIndex?.unknownReferences ? <details className="mb-3 text-xs text-[var(--color-on-surface-variant)]"><summary className="cursor-pointer">연결 조회 안내</summary><p className="mt-1 leading-5">전체 시스템 템플릿 중 출처를 확인할 수 없는 참조 {usageIndex.unknownReferences}개가 있습니다. 선택한 에셋의 연결 수가 아니며, 연결이 없다고 확정할 수 없는 에셋은 확인 필요로 표시합니다.</p></details> : null}
              {isLoadingAssets && filteredAssets.length === 0 ? (
                <AdminAssetSkeletonGrid shape={shape} />
              ) : filteredAssets.length > 0 ? (
                <div className={libraryGridClass(shape)}>
                  {filteredAssets.map(asset => (
                    <AdminAssetCard shape={shape} key={asset.id} asset={asset} selected={detailItem?.id === asset.id} count={usageCount(asset.id)} disabled={Boolean(deletingAssetId) || isSavingAsset} onEdit={opener => void beginInPlaceEdit(asset, opener)} />
                  ))}
                </div>
              ) : (
                <div className="grid min-h-40 place-items-center rounded-[22px] border border-dashed border-[var(--color-outline-variant)] bg-[var(--color-surface-low)] px-5 py-8 text-center">
                  <div>
                    <strong className="text-sm font-black text-[var(--color-on-surface)]">표시할 관리 후보가 없습니다.</strong>
                    <p className="mt-2 text-xs font-semibold leading-5 text-[var(--color-on-surface-variant)]">
                      검색어 또는 필터를 지우거나, 현재 분류에 맞는 후보를 새로 추가하세요.
                    </p>
                  </div>
                </div>
              )}
              {loadMore && <button type="button" disabled={isLoadingAssets} onClick={() => void loadMore()} className="mx-auto my-4 block rounded-lg border border-tt-line bg-white px-6 py-2 text-sm font-bold">
                {isLoadingAssets ? "불러오는 중…" : "더 보기"}
              </button>}
              </div>
            </section>
      </div>

      <ImageEditDialog
        open={imageEditOpen}
        sourceFile={adminBubbleSourceFile}
        slotLabel={`${getAdminAssetKindLabel(assetKind)} 에셋`}
        onOpenChange={setImageEditOpen}
        onApply={(editedFile) => {
          // 작업대가 보는 원본은 `bubbleVariantFiles`가 먼저다. `file`만 갈면 편집기와 텍스트
          // 미리보기가 편집 전 비트맵을 계속 그리는데, 업로드되는 건 편집된 파일이라
          // 저장된 geometry가 저장된 이미지와 어긋난다. 편집기 자체의 onApply와 같은 규칙을 쓴다.
          setBubbleVariantFiles((current) => (current[bubbleEditorPlatform] ? { ...current, [bubbleEditorPlatform]: editedFile } : current));
          if (bubbleEditorPlatform === "android") {
            setFile(editedFile);
            if (pendingFiles.length === 1) {
              const current = pendingFiles[0];
              if (current) {
                URL.revokeObjectURL(current.previewUrl);
                setPendingFiles([{ ...current, file: editedFile, previewUrl: URL.createObjectURL(editedFile), status: "queued", error: undefined }]);
              }
            }
          }
          setNotice("편집된 이미지를 적용했습니다.");
        }}
      />

      <Dialog.Root open={unsavedDialogOpen} onOpenChange={(open) => { if (!isSavingAsset) { setUnsavedDialogOpen(open); if (!open) pendingTransitionRef.current = null; } }}>
        <Dialog.Portal><Dialog.Overlay className="radix-dialog-overlay fixed inset-0 z-[70] bg-black/45" /><Dialog.Content className="radix-dialog-content fixed left-1/2 top-1/2 z-[70] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-white p-5">
          <Dialog.Title className="text-lg font-bold">저장하지 않은 변경이 있습니다</Dialog.Title>
          <Dialog.Description className="mt-2 text-sm">변경을 저장하거나 폐기한 뒤 이동할 수 있습니다. 저장에 실패하면 현재 작업을 유지합니다.</Dialog.Description>
          {notice ? <p role="status" className="mt-2 text-xs">{notice}</p> : null}
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" disabled={isSavingAsset} onClick={() => { pendingTransitionRef.current = null; setUnsavedDialogOpen(false); }} className="rounded-lg border px-3 py-2">계속 편집</button>
            <button type="button" disabled={isSavingAsset} onClick={() => {
              const action = pendingTransitionRef.current; pendingTransitionRef.current = null; setUnsavedDialogOpen(false);
              transitionBypassRef.current = true;
              try { action?.(); } finally { transitionBypassRef.current = false; }
            }} className="rounded-lg border px-3 py-2">변경 폐기</button>
            <button type="button" disabled={!canSaveAsset} onClick={() => {
              void submit().then((saved) => {
                if (!saved) return;
                const action = pendingTransitionRef.current; pendingTransitionRef.current = null; setUnsavedDialogOpen(false);
                transitionBypassRef.current = true;
                try { action?.(); } finally { transitionBypassRef.current = false; }
              });
            }} className="rounded-lg bg-[var(--color-info-container)] px-3 py-2">{isSavingAsset ? "저장 중…" : "저장 후 이동"}</button>
          </div>
        </Dialog.Content></Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root open={isSaveConfirmOpen} onOpenChange={(open) => { if (!isSavingAsset) setIsSaveConfirmOpen(open); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="radix-dialog-overlay fixed inset-0 z-[60] bg-tt-ink/35 backdrop-blur-[2px]" />
          <Dialog.Content className="radix-dialog-content fixed left-1/2 top-1/2 z-[61] w-[calc(100%-40px)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-tt-line bg-white p-5 shadow-[0_24px_72px_rgba(0,0,0,0.22)] outline-none">
            <span className="mb-4 grid size-10 place-items-center rounded-xl bg-tt-surface-faint text-tt-ink-soft"><Save size={20} aria-hidden="true" /></span>
            <Dialog.Title className="text-xl font-extrabold text-tt-ink">{editingAsset ? "에셋 변경을 저장할까요?" : "관리 후보를 저장할까요?"}</Dialog.Title>
            <Dialog.Description className="mt-2 text-sm font-semibold leading-6 text-tt-ink-soft">{editingAsset ? "이름과 조정값을 저장합니다. 연결된 시스템 템플릿은 자동으로 재발행되지 않습니다." : "저장 시 즉시 추천 후보로 노출됩니다. 여러 파일을 선택하면 파일마다 하나의 관리 후보로 등록됩니다."}</Dialog.Description>
            <dl className="mt-4 grid gap-2 rounded-xl border border-tt-line bg-tt-surface-faint p-3 text-xs">
              <div className="flex items-start justify-between gap-4"><dt className="font-bold text-tt-ink-muted">후보 이름</dt><dd className="max-w-[65%] text-right font-black text-tt-ink">{title.trim() || (pendingFiles.length === 1 ? pendingFiles[0].title : undefined) || (pendingFiles.length > 1 ? `${pendingFiles.length}개 이미지` : file?.name) || getAdminAssetKindLabel(assetKind)}</dd></div>
              {pendingFiles.length > 1 ? <div className="flex items-start justify-between gap-4"><dt className="font-bold text-tt-ink-muted">등록 파일</dt><dd className="text-right font-black text-tt-ink">{pendingFiles.length}개</dd></div> : null}
              <div className="flex items-start justify-between gap-4"><dt className="font-bold text-tt-ink-muted">에셋 분류</dt><dd className="text-right font-black text-tt-ink">{getAdminAssetKindLabel(assetKind)}</dd></div>

              {bubbleBuilderDraft ? <div className="flex items-start justify-between gap-4"><dt className="font-bold text-tt-ink-muted">생성 방식</dt><dd className="text-right font-black text-tt-ink-soft">Android/iOS 빌더 결과</dd></div> : null}
            </dl>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <Dialog.Close asChild>
                <button type="button" className="min-h-11 rounded-xl border border-tt-line px-4 py-2.5 text-sm font-extrabold text-tt-ink-soft disabled:opacity-55" disabled={isSavingAsset}>취소</button>
              </Dialog.Close>
              <button type="button" className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-tt-ink px-4 py-2.5 text-sm font-extrabold text-white transition hover:bg-tt-ink-soft disabled:opacity-55" disabled={isSavingAsset} onClick={() => { setIsSaveConfirmOpen(false); void submit(); }}>
                {isSavingAsset ? <LoaderCircle className="animate-spin" size={17} aria-hidden="true" /> : <Save size={17} aria-hidden="true" />}
                {isSavingAsset ? "저장 중" : pendingFiles.length > 1 ? `${pendingFiles.length}개 저장하기` : "저장하기"}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root open={Boolean(assetPendingDelete)} onOpenChange={(open) => { if (!open && !deletingAssetId) setAssetPendingDelete(null); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="radix-dialog-overlay fixed inset-0 z-[60] bg-black/45 backdrop-blur-[2px]" />
          <Dialog.Content
            className="radix-dialog-content fixed left-1/2 top-1/2 z-[61] w-[calc(100%-40px)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-[20px] border border-[var(--color-outline-variant)] bg-white p-5 shadow-[0_24px_72px_rgba(0,0,0,0.24)] outline-none"
            onEscapeKeyDown={(event) => { if (deletingAssetId) event.preventDefault(); }}
            onPointerDownOutside={(event) => { if (deletingAssetId) event.preventDefault(); }}
          >
            <span className="mb-4 grid size-10 place-items-center rounded-xl bg-red-50 text-red-600"><Trash2 size={20} aria-hidden="true" /></span>
            <Dialog.Title className="text-xl font-extrabold text-[var(--color-on-surface)]">이 후보를 삭제할까요?</Dialog.Title>
            <Dialog.Description className="mt-2 text-sm font-semibold leading-6 text-[var(--color-on-surface-variant)]">
              &ldquo;{assetPendingDelete?.title}&rdquo; 후보와 저장된 이미지가 영구히 삭제됩니다. 되돌릴 수 없습니다.
            </Dialog.Description>
            {templatesUsingPendingDelete && templatesUsingPendingDelete.length > 0 ? (
              <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2.5 text-xs font-semibold leading-5 text-amber-900">
                시스템 템플릿 {templatesUsingPendingDelete.length}개가 이 에셋을 쓰고 있습니다 ({templatesUsingPendingDelete.slice(0, 3).join(", ")}
                {templatesUsingPendingDelete.length > 3 ? ` 외 ${templatesUsingPendingDelete.length - 3}개` : ""}).
                {" "}미리보기와 내보내기에 필요한 원본을 보호하기 위해 삭제를 보류합니다. 템플릿에서 저장 참조를 모두 해제한 뒤 다시 조회해 주세요.
              </p>
            ) : null}
            {!detailUsage && !detailError ? <p role="status" className="mt-3 text-xs">시스템 템플릿 연결 확인 중…</p> : null}
            {detailError || (detailUsage && !detailUsage.complete) ? <div role="alert" className="mt-3 text-xs text-red-700">{detailError ?? "연결 조회가 일부만 완료되었습니다. 삭제할 수 없습니다."}<button type="button" onClick={refreshUsage} className="ml-2 underline">다시 조회</button></div> : null}
            {detailUsage?.unknownReferences ? <p className="mt-3 text-xs text-amber-800">출처를 확인할 수 없는 기존 참조가 있어 모든 연결을 보장할 수 없습니다.</p> : null}
            <div className="mt-5 grid grid-cols-2 gap-2">
              <Dialog.Close asChild>
                <button type="button" className="min-h-11 rounded-xl border border-[var(--color-outline-variant)] px-4 py-2.5 text-sm font-extrabold text-[var(--color-on-surface-variant)] focus-visible:outline-2 focus-visible:outline-[var(--color-secondary)] disabled:opacity-55" disabled={Boolean(deletingAssetId)}>취소</button>
              </Dialog.Close>
              <button
                type="button"
                className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-extrabold text-white transition hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-red-600 disabled:opacity-55"
                disabled={Boolean(deletingAssetId) || !detailUsage?.complete || Boolean(detailError) || Boolean(templatesUsingPendingDelete?.length)}
                onClick={() => { if (assetPendingDelete) void remove(assetPendingDelete); }}
              >
                {deletingAssetId ? <><LoaderCircle className="animate-spin" size={17} aria-hidden="true" />삭제 중</> : "삭제"}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </main>
  );
}

function groupSlotsByAssetKind(slots: ThemeAssetSlot[]) {
  return assetKindOrder
    .map((kind) => ({
      kind,
      slots: slots.filter((slot) => inferAdminAssetKind(slot) === kind),
    }))
    .filter((group) => group.slots.length > 0);
}

function getUnifiedAdminAssetSlots(): ThemeAssetSlot[] {
  const seenRoles = new Set<string>();
  return (["android", "ios"] as const)
    .flatMap((platform) => getThemeSlots(platform))
    .filter((slot) => slot.kind === "image" || slot.kind === "ninepatch")
    .filter((slot) => {
      if (seenRoles.has(slot.role)) return false;
      seenRoles.add(slot.role);
      return true;
    });
}

function bubbleVariantFromRole(role: string): "first" | "group" | null {
  if (!role.startsWith("bubble_")) return null;
  return role.endsWith("_2") ? "group" : "first";
}

/** 정사각으로 볼 비율 폭. 예전 `shapes`의 "square" 판정과 같은 경계다. */
const squareAspectRatioRange = { min: 0.85, max: 1.18 } as const;


/**
 * 업로드 이미지에 대한 경고.
 *
 * 크기와 비율만 본다. 예전에는 캔버스 픽셀 스캔에서 얻은 형태·투명도도 함께 봤지만, 그
 * 비용을 업로드마다 치를 만한 경고가 아니었다. 말풍선의 9-patch/stretch는 저장된 조정값과
 * 전용 편집기에서 확인하므로 목록 카드마다 반복해서 경고하지 않는다.
 *
 * **사라진 것은 투명 배경 경고 하나다.** 알파 채널 비율은 픽셀을 읽지 않으면 알 수 없다.
 */
function getAdminAssetGuidance(
  slot: ThemeAssetSlot | undefined,
  assetKind: AdminAssetKind,
  analysis: AdminAssetAnalysis | null,
) {
  if (!slot || !analysis) return [];
  const items: string[] = [];
  const width = analysis.width ?? 0;
  const height = analysis.height ?? 0;

  if (!width || !height) {
    items.push("이미지 크기를 확인하지 못했습니다. 저장 후 실제 프리뷰에서 깨짐 여부를 확인하세요.");
    return items;
  }

  const aspectRatio = width / height;
  const isSquarish = aspectRatio > squareAspectRatioRange.min && aspectRatio < squareAspectRatioRange.max;

  if ((assetKind === "icon" || assetKind === "profile" || assetKind === "launcher") && !isSquarish) {
    items.push("아이콘·프로필·암호 표시 이미지는 정사각형에 가까울수록 잘리지 않고 안정적으로 보입니다.");
  }
  if ((assetKind === "background" || assetKind === "passcode" || slot.role.includes("background")) && aspectRatio > 1.2) {
    items.push("배경 이미지는 세로 화면에서 사용됩니다. 가로형 이미지는 상하 영역이 비거나 잘릴 수 있습니다.");
  }
  if (Math.min(width, height) < 48) {
    items.push("이미지 한쪽 변이 48px 미만입니다. 고해상도 기기에서 흐릿하게 보일 수 있습니다.");
  }
  if (assetKind === "background" && Math.max(width, height) < 720) {
    items.push("배경 이미지는 최소 720px 이상의 긴 변을 권장합니다.");
  }
  return Array.from(new Set(items));
}

function getAdminAssetGuidanceForSlots(
  slots: readonly ThemeAssetSlot[],
  assetKind: AdminAssetKind,
  analysis: AdminAssetAnalysis | null,
) {
  return Array.from(new Set(slots.flatMap((slot) => getAdminAssetGuidance(slot, assetKind, analysis))));
}

/**
 * 업로드 이미지의 크기를 잰다.
 *
 * 브라우저 전용이다 — `Image`와 `URL.createObjectURL`을 쓰므로 서버 공용 `lib/theme`으로
 * 옮기지 않는다. 예전에는 캔버스에 그려 전 픽셀 알파까지 훑었지만, 그 결과(투명도·형태)를
 * 쓰는 곳이 화면 문구밖에 없어 업로드마다 치를 비용이 아니었다.
 */
async function analyzeImageFile(file: File): Promise<AdminAssetAnalysis> {
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("이미지를 분석하지 못했습니다."));
      element.src = url;
    });
    return {
      width: image.naturalWidth || undefined,
      height: image.naturalHeight || undefined,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
