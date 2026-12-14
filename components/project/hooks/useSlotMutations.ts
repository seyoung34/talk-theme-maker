"use client";

import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import type { ProjectNotice as Notice } from "@/components/project/editorTypes";
import type { PendingBubbleCopy } from "@/components/project/dialogs/BubbleCopyConfirmDialog";
import {
  bubbleSlotFromRole,
  getSelectedCandidate,
  getSharedSlotUploadEntries,
  planSharedUploadCopy,
  planUploadRemoval,
  type SlotCandidateSelections,
  type SlotUploads,
} from "@/components/project/projectModel";
import { buildCandidateSelectedParams } from "@/lib/analytics/assetKey";
import { trackAnalyticsEvent } from "@/lib/analytics/ga4";
import { adminAssetToFile, type AdminAssetCandidate } from "@/lib/theme/adminAssets";
import { getAdminCatalogUploadRef } from "@/lib/theme/assetCatalog/clientRef";
import type { BubbleGeometry, Insets, Markers, StretchPoint, ThemePlatform } from "@/lib/theme/types";
import type { GeneratedBubbleDesign } from "@/lib/theme/bubbleBuilder";
import type { ImageEditState, ImageEditTarget } from "@/lib/theme/imageEdit";
import type { ThemeDraft } from "@/lib/theme/project/draft";
import type { BubbleCopyPlan, BubbleEditPatch, DraftCommand, DraftCommandContext, DraftCommandEffect, DraftCommandResult } from "@/lib/theme/project/draftCommands";
import { materializeFile, type createLatestRequestTracker } from "@/lib/theme/project/materializeFile";
import { getBubblePairRole, getSlotCandidates } from "@/lib/theme/project/state";
import { isOwnCandidate, ownedId } from "@/lib/theme/role/ownedId";
import type { ThemeAssetSlot, ThemeTemplate, ThemeTemplateId } from "@/lib/theme/templates";

export type SlotMutationsOptions = {
  slots: ThemeAssetSlot[];
  templateId: ThemeTemplateId;
  activeTemplate: ThemeTemplate;
  platform: ThemePlatform;
  uploads: SlotUploads;
  candidateSelections: SlotCandidateSelections;
  bubbleGeometry: Partial<Record<string, BubbleGeometry>>;
  bubbleMarkers: Partial<Record<string, Markers>>;
  bubbleInsets: Partial<Record<string, Insets>>;
  bubbleStretch: Partial<Record<string, StretchPoint>>;
  bubbleFlipX: Partial<Record<string, boolean>>;
  selectedSlot: ThemeAssetSlot | undefined;
  selectedBubbleSlot: ReturnType<typeof bubbleSlotFromRole>;
  adminAssets: AdminAssetCandidate[];
  getDraft: () => ThemeDraft;
  runCommand: (command: DraftCommand, ctx: DraftCommandContext) => DraftCommandResult;
  commandContext: () => DraftCommandContext;
  setNotice: Dispatch<SetStateAction<Notice | null>>;
  clearAutoColorUndo: (slotId?: string) => void;
  /** 파일 읽기·변환 추적. 같은 슬롯의 새 요청이 이전 요청을 대체한다. */
  materialization: {
    uploadRequestTrackerRef: MutableRefObject<ReturnType<typeof createLatestRequestTracker>>;
    invalidatePendingSlotUpload: (slotId: string) => void;
    trackPendingSlotRead: (slotId: string, task: Promise<void>) => void;
    runPlatformBound: <T>(task: () => Promise<T>) => Promise<T>;
  };
  navigation: {
    focusSlot: (slotId: string | undefined) => void;
    revealSlot: (slot: ThemeAssetSlot) => void;
  };
  analytics: {
    scheduleInteractionEvent: (name: "bubble_edit_completed", slot: ThemeAssetSlot, extra?: Record<string, string>) => void;
    trackFirstValueReached: (action: "upload" | "candidate") => void;
  };
  effects: {
    onBackgroundSourceChanged: () => void;
    onLiveBubblePreviewReset: () => void;
    showManualColorNotice: (slot: ThemeAssetSlot) => void;
  };
  setPendingBubbleCopy: Dispatch<SetStateAction<PendingBubbleCopy | null>>;
};

/**
 * 슬롯을 바꾸는 사용자 핸들러. 초안 규칙은 `draftCommands`가 가지고, 여기서는 비동기 준비·요청 토큰·알림·GA·포커스만 조립한다.
 *
 * 비동기 준비(`materializeFile`, `adminAssetToFile`, 원본 fetch) 뒤에는 슬롯별 최신 요청 토큰을 확인한다.
 * 먼저 시작한 요청이 나중에 끝나도 더 늦게 시작한 선택을 덮어쓰지 않는다.
 */
export function useSlotMutations(options: SlotMutationsOptions) {
  const {
    slots, templateId, activeTemplate, platform, uploads, candidateSelections,
    bubbleGeometry, bubbleMarkers, bubbleInsets, bubbleStretch, bubbleFlipX,
    selectedSlot, selectedBubbleSlot, adminAssets,
    getDraft, runCommand, commandContext, setNotice, clearAutoColorUndo,
    materialization: { uploadRequestTrackerRef, invalidatePendingSlotUpload, trackPendingSlotRead, runPlatformBound },
    navigation: { focusSlot, revealSlot },
    analytics: { scheduleInteractionEvent, trackFirstValueReached },
    effects, setPendingBubbleCopy,
  } = options;

  const reactToDraftEffects = (slot: ThemeAssetSlot, draftEffects: DraftCommandEffect[]) => {
    if (draftEffects.includes("background-source-changed")) effects.onBackgroundSourceChanged();
    if (draftEffects.includes("bubble-source-changed")) effects.onLiveBubblePreviewReset();
    if (draftEffects.includes("color-unlinked-from-auto")) effects.showManualColorNotice(slot);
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

      const entry = { id: ownedId(slot, "upload", Date.now()), file, source: "user" as const };
      const result = runCommand({ type: "add-upload", slotId: slot.id, entry, clearStaleBubbleEdits: true }, commandContext());
      reactToDraftEffects(slot, result.effects);
      focusSlot(slot.id);
      revealSlot(slot);
      trackAnalyticsEvent("slot_upload_completed", { slot_role: slot.role, section: slot.section, asset_source: "user" });
      trackFirstValueReached("upload");
    })();
    trackPendingSlotRead(slot.id, task);
  };

  const uploadEditedSlot = (slot: ThemeAssetSlot, file: File, editState: ImageEditState, sourceFile: File, target?: ImageEditTarget) => {
    clearAutoColorUndo();
    invalidatePendingSlotUpload(slot.id);
    const entry = {
      id: ownedId(slot, "edited", Date.now()),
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
    };
    // 편집한 그림도 같은 슬롯에 새 그림으로 들어오지만 비말풍선 슬롯의 이전 편집값은 건드리지 않는다(예전 동작 그대로).
    const result = runCommand({ type: "add-upload", slotId: slot.id, entry, clearStaleBubbleEdits: false }, commandContext());
    reactToDraftEffects(slot, result.effects);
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
    const result = runCommand({ type: "remove-upload", slotId: slot.id, ownerSlotId: plan.ownerSlotId, uploadId }, commandContext());
    reactToDraftEffects(slot, result.effects);
    focusSlot(slot.id);
  };

  const selectCandidate = (slot: ThemeAssetSlot, candidateId: string) => {
    if (slot.kind === "color") clearAutoColorUndo(slot.id); else clearAutoColorUndo();
    invalidatePendingSlotUpload(slot.id);
    const result = runCommand({ type: "select-candidate", slotId: slot.id, candidateId }, commandContext());
    reactToDraftEffects(slot, result.effects);
    focusSlot(slot.id);
    trackFirstValueReached("candidate");
    const assetSource = isOwnCandidate(slot, candidateId) ? "user" : adminAssets.some((asset) => asset.id === candidateId) ? "admin" : "template";
    // 일반 후보 경로에는 asset_key를 붙이지 않는다. 템플릿 사본이 추천 에셋과 같은 UUID를 가질 수 있어
    // 목록 일치만으로는 추천 선택이 아니다. 추천 카드는 selectAdminAsset 경로에서만 키를 보낸다.
    trackAnalyticsEvent("candidate_selected", buildCandidateSelectedParams({ slotRole: slot.role, section: slot.section, assetSource }));
  };

  const copyBubbleToPair = (sourceSlot: ThemeAssetSlot, targetSlot: ThemeAssetSlot) => runPlatformBound(() => copyBubbleToPairInner(sourceSlot, targetSlot));
  // 비동기 준비(원본 이미지 fetch)를 끝낸 뒤 명령을 한 번만 실행한다. 준비 중에는 `runPlatformBound`가 플랫폼 전환을 막고,
  // 같은 슬롯에서 더 늦게 시작한 요청이 있으면 이 요청의 결과는 버린다. 명령은 렌더 시점이 아니라 호출 시점의 최신 초안(`getDraft`)에 적용된다.
  // 실패하면 초안은 아무것도 바뀌지 않는다.
  const copyBubbleToPairInner = async (sourceSlot: ThemeAssetSlot, targetSlot: ThemeAssetSlot) => {
    clearAutoColorUndo();
    invalidatePendingSlotUpload(targetSlot.id);
    const request = uploadRequestTrackerRef.current.begin(targetSlot.id);
    const current = getDraft();
    const uploadPlan = planSharedUploadCopy(sourceSlot, targetSlot, current.uploads, current.candidateSelections, slots);
    const sourceCandidate = getSelectedCandidate(sourceSlot, current.candidateSelections, templateId, activeTemplate);
    const copiedAt = Date.now();

    try {
      let plan: BubbleCopyPlan;
      if (uploadPlan) {
        // 말풍선 슬롯은 업로드를 공유하므로 target bucket에 사본을 만들지 않는다(reference). 추천(admin) 에셋만 예외다(duplicate).
        plan = uploadPlan;
      } else if (sourceCandidate?.assetUrl) {
        const matchingTargetCandidate = getSlotCandidates(targetSlot, templateId, activeTemplate).find((candidate) => candidate.assetUrl === sourceCandidate.assetUrl);
        if (matchingTargetCandidate) {
          plan = { kind: "existing-candidate", candidateId: matchingTargetCandidate.id };
        } else {
          const response = await fetch(sourceCandidate.assetUrl);
          if (!response.ok) throw new Error("선택한 말풍선 이미지를 복사하지 못했습니다.");
          const blob = await response.blob();
          const copiedId = ownedId(targetSlot, "bubble-copy", copiedAt);
          const file = new File([blob], targetSlot.fileName ?? `${targetSlot.id}.png`, { type: blob.type || "image/png" });
          plan = { kind: "fetched-upload", entry: { id: copiedId, file, source: "user" } };
        }
      } else {
        throw new Error("복사할 말풍선 후보를 찾지 못했습니다.");
      }

      if (!uploadRequestTrackerRef.current.isCurrent(targetSlot.id, request)) return;
      runCommand({ type: "copy-bubble-to-pair", sourceSlotId: sourceSlot.id, targetSlotId: targetSlot.id, plan }, commandContext());
      setNotice({ tone: "success", message: `${targetSlot.label}에 같은 말풍선과 편집값을 적용했습니다.` });
      scheduleInteractionEvent("bubble_edit_completed", sourceSlot, { edit_type: "copy_to_pair" });
    } catch (error) {
      if (!uploadRequestTrackerRef.current.isCurrent(targetSlot.id, request)) return;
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
    // 파일 변환(await) 동안 같은 슬롯에서 다른 에셋을 고르면 이 요청은 낡은 것이다. A→B를 빠르게 눌러 A가 늦게 끝나도 B 선택이 남아야 한다.
    const request = uploadRequestTrackerRef.current.begin(slot.id);
    // canary 계정 여부는 export dialog에서 인증 상태를 확인한 뒤 확정된다. 선택 시에는
    // metadata와 File을 함께 보존해 비-canary 사용자가 catalog ref를 보내지 않고 기존
    // multipart 경로로 안전하게 fallback할 수 있게 한다.
    const catalog = getAdminCatalogUploadRef(slot, asset);
    const file = await adminAssetToFile(asset);
    if (!uploadRequestTrackerRef.current.isCurrent(slot.id, request)) return;
    const entry = {
      id: asset.id,
      ...(file ? { file } : {}),
      ...(catalog ? { catalog } : {}),
      source: "admin" as const,
    };
    const bubbleAdjustment = asset.bubbleAdjustment;
    // 관리자 에셋은 말풍선 조정값을 들고 올 수 있다. 플랫폼별 geometry는 지금 플랫폼 것만 쓴다.
    const bubble = bubbleAdjustment || asset.bubbleSpec
      ? {
        geometry: asset.bubbleSpec?.geometry?.[platform],
        markers: bubbleAdjustment?.markers,
        insets: bubbleAdjustment?.insets,
        stretch: bubbleAdjustment?.stretch,
      }
      : undefined;
    const result = runCommand({ type: "apply-admin-asset", slotId: slot.id, entry, ...(bubble ? { bubble } : {}) }, commandContext());
    reactToDraftEffects(slot, result.effects);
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
    runCommand({ type: "apply-bubble-design", slotId: selectedSlot.id, result, decorationFiles }, commandContext());
    const warningSuffix = result.warnings.length ? ` ${result.warnings[0].message}` : "";
    setNotice({ tone: result.warnings.length ? "warning" : "success", message: `${selectedSlot.label} 슬롯에 말풍선을 적용했습니다.${warningSuffix}` });
    scheduleInteractionEvent("bubble_edit_completed", selectedSlot, { edit_type: "builder" });
    return true;
  };

  /** 마커·인셋·스트레치는 레거시 좌표라 쓰면 `bubbleGeometry`를 지운다. 데스크톱·모바일이 같은 규칙을 쓴다. */
  const commitLegacyBubbleEdit = (editType: string, edit: BubbleEditPatch) => {
    if (!selectedSlot) return;
    runCommand({ type: "set-bubble-edit", slotId: selectedSlot.id, edit }, commandContext());
    scheduleInteractionEvent("bubble_edit_completed", selectedSlot, { edit_type: editType });
  };

  const changeBubbleFlipX = (next: boolean) => {
    if (!selectedSlot) return;
    runCommand({ type: "set-bubble-edit", slotId: selectedSlot.id, edit: { kind: "flip-x", value: next } }, commandContext());
    scheduleInteractionEvent("bubble_edit_completed", selectedSlot, { edit_type: "flip" });
  };

  const changeBubbleGeometry = (geometry: BubbleGeometry) => {
    if (!selectedSlot) return;
    const result = runCommand({ type: "set-bubble-edit", slotId: selectedSlot.id, edit: { kind: "geometry", geometry } }, commandContext());
    reactToDraftEffects(selectedSlot, result.effects);
  };

  return {
    reactToDraftEffects,
    uploadSlot,
    uploadEditedSlot,
    removeUploadedSlotCandidate,
    selectCandidate,
    copyBubbleToPair,
    requestBubbleCopyToPair,
    selectAdminAsset,
    applyBubbleDesign,
    commitLegacyBubbleEdit,
    changeBubbleFlipX,
    changeBubbleGeometry,
  };
}
