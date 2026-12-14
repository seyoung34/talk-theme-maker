"use client";

import { useCallback, useMemo } from "react";
import { getSlotCapabilities } from "@/components/project/slotCapabilities";
import { useSharedUploadPreviewUrls } from "@/components/project/slot-editor/UploadPreviewUrlsContext";
import { getImageEditTarget } from "@/components/project/projectImporterHelpers";
import {
  buildSlotCandidates,
  disabledImageCandidateId,
  getDefaultColor,
  getResolvedColor,
  getSelectedCandidate,
  getSelectedUpload,
  getSharedSlotUploadEntries,
  type SlotCandidate,
} from "@/components/project/projectModel";
import { setThemeColorRgb } from "@/lib/theme/color";
import { resolveActiveEditableSource } from "@/lib/theme/project/assetSource";
import type { ImageEditState, ImageEditTarget } from "@/lib/theme/imageEdit";
import type { BubbleGeometry, Insets, Markers, StretchPoint } from "@/lib/theme/types";
import type { SlotEditorSharedProps } from "@/components/project/slot-editor/types";

export type BubbleEditApplyResult = {
  editedFile?: File;
  sourceFile: File;
  imageState: ImageEditState;
  target?: ImageEditTarget;
  geometry: BubbleGeometry;
  markers: Markers;
  insets: Insets;
  stretch: StretchPoint;
};

/**
 * 데스크톱·모바일 슬롯 편집 패널이 따로 계산하던 후보·선택·편집 소스를 한 번만 계산한다.
 *
 * 두 패널은 `candidates`, 삭제 가능 업로드, 선택 업로드, 편집 소스, 후보 적용을 각자 구현해
 * 규칙이 어긋났다(삭제 가능 집합, 비활성 이미지 후보 필터). 레이아웃만 패널이 맡는다.
 */
export type SlotCandidateInputs = Pick<SlotEditorSharedProps, "slots" | "uploads" | "colors" | "selections" | "adminAssets" | "templateId" | "template">;

export function useSlotCandidates(slot: SlotEditorSharedProps["slot"], props: SlotCandidateInputs): SlotCandidate[] {
  return useSlotCandidateData(slot, props).candidates;
}

function useSlotCandidateData(slot: SlotEditorSharedProps["slot"], props: SlotCandidateInputs) {
  const { slots, uploads, colors, selections, adminAssets, templateId, template } = props;
  const uploadPreviewUrls = useSharedUploadPreviewUrls(uploads);
  const hasBackgroundPair = Boolean(slot && getSlotCapabilities(slot, slots).backgroundPair);
  const candidates = useMemo(
    () => {
      if (!slot) return [] as SlotCandidate[];
      const built = buildSlotCandidates(slot, uploads, colors, selections, templateId, template, slots, adminAssets, uploadPreviewUrls);
      // 배경 짝의 "사용 안 함"은 이미지|색상 전환이 맡는다. 후보 카드로 두면 같은 동작이 두 군데가 된다.
      return hasBackgroundPair ? built.filter((candidate) => candidate.id !== disabledImageCandidateId) : built;
    },
    [slot, uploads, colors, selections, templateId, template, slots, adminAssets, uploadPreviewUrls, hasBackgroundPair],
  );

  return { candidates, uploadPreviewUrls };
}

export function useSlotEditorController(
  slot: SlotEditorSharedProps["slot"],
  props: Pick<
    SlotEditorSharedProps,
    | "slots" | "uploads" | "colors" | "selections" | "adminAssets" | "templateId" | "template"
    | "onColorChange" | "onSelectCandidate" | "onSelectAdminAsset"
    | "onEditedUpload" | "onGeometryChange" | "onMarkersChange" | "onInsetsChange" | "onStretchChange"
  >,
  { onCandidateApplied }: { onCandidateApplied?: () => void } = {},
) {
  const { slots, uploads, colors, selections, templateId, template } = props;
  const { onColorChange, onSelectCandidate, onSelectAdminAsset, onEditedUpload, onGeometryChange, onMarkersChange, onInsetsChange, onStretchChange } = props;
  const capabilities = useMemo(() => (slot ? getSlotCapabilities(slot, slots) : undefined), [slot, slots]);

  const { candidates, uploadPreviewUrls } = useSlotCandidateData(slot, props);

  /**
   * 이 슬롯에서 실제로 지울 수 있는 업로드 id.
   *
   * 후보 목록에는 이 슬롯이 소유하지 않은 항목도 섞인다. 말풍선 공유 풀(peer 소유)은 지울 수
   * 있지만, 파생 슬롯이 기본 슬롯의 선택을 읽어 오는 경우(탭 선택 아이콘 등)는 그 슬롯의
   * bucket에 entry가 없어 삭제가 아무 동작도 하지 않는다. 삭제 핸들러가 owner를 찾는 기준과
   * 같은 집합을 써서 "눌러도 안 되는 버튼"이 생기지 않게 한다.
   */
  const removableUploadIds = useMemo(
    () => new Set(slot ? getSharedSlotUploadEntries(slot, uploads, slots).map(({ entry }) => entry.id) : []),
    [slot, uploads, slots],
  );

  const selectedCandidate = useMemo(() => (slot ? getSelectedCandidate(slot, selections, templateId, template) : undefined), [slot, selections, templateId, template]);
  const selectedUploadEntry = useMemo(() => (slot ? getSelectedUpload(slot, uploads, selections, slots) : undefined), [slot, uploads, selections, slots]);
  const selectedPickerCandidate = useMemo(() => candidates.find((candidate) => candidate.selected), [candidates]);
  const imageEditTarget = selectedUploadEntry?.imageEdit?.target ?? getImageEditTarget(selectedCandidate);
  // 편집창이 읽는 원본은 프리뷰·내보내기와 같은 해석으로 정한 "활성 에셋 1개"뿐이다.
  const activeSource = useMemo(
    () => (slot
      ? resolveActiveEditableSource(slot, uploads, selections, templateId, template, slots, {
        selectedId: selectedPickerCandidate?.id,
        previewUrl: selectedPickerCandidate?.previewUrl,
      })
      : undefined),
    [slot, uploads, selections, templateId, template, slots, selectedPickerCandidate],
  );
  const directEditableSourceFile = activeSource?.file ?? null;
  const editableSourceUrl = directEditableSourceFile ? undefined : activeSource?.url;

  const applyCandidate = useCallback((candidate: SlotCandidate) => {
    if (!slot) return;
    // 색상 팔레트 후보는 색을 정하는 동작이고, "기준 색 따라가기"는 직접 지정을 해제하는 일반 후보 선택이다.
    if (slot.kind === "color" && candidate.source === "palette" && candidate.colorValue) {
      const current = getResolvedColor(slot, colors, selections, templateId, template, slots) ?? getDefaultColor(slot, templateId, template);
      onColorChange(slot, setThemeColorRgb(current, candidate.colorValue));
      return;
    }
    onCandidateApplied?.();
    if (candidate.source === "admin" && candidate.adminAsset) {
      onSelectAdminAsset(slot, candidate.adminAsset);
      return;
    }
    onSelectCandidate(slot, candidate.id);
  }, [slot, colors, selections, templateId, template, slots, onColorChange, onSelectAdminAsset, onSelectCandidate, onCandidateApplied]);

  /**
   * 말풍선 편집기 적용 결과를 초안에 반영한다.
   *
   * 마커·인셋·스트레치 핸들러는 레거시 `bubbleGeometry`를 지우므로 geometry를 **마지막에** 쓴다.
   * 순서가 패널마다 달라 모바일에서는 방금 적용한 geometry가 지워졌다.
   */
  const applyBubbleEdit = useCallback((result: BubbleEditApplyResult) => {
    if (!slot) return;
    if (result.editedFile) onEditedUpload(slot, result.editedFile, result.imageState, result.sourceFile, result.target);
    onMarkersChange(result.markers);
    onInsetsChange(result.insets);
    onStretchChange(result.stretch);
    onGeometryChange(result.geometry);
  }, [slot, onEditedUpload, onMarkersChange, onInsetsChange, onStretchChange, onGeometryChange]);

  return {
    capabilities,
    uploadPreviewUrls,
    candidates,
    removableUploadIds,
    selectedCandidate,
    selectedUploadEntry,
    selectedPickerCandidate,
    imageEditTarget,
    directEditableSourceFile,
    editableSourceUrl,
    applyCandidate,
    applyBubbleEdit,
  };
}
