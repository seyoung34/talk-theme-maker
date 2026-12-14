import type { MutableRefObject } from "react";
import type { useAutoColorActions } from "@/components/project/hooks/useAutoColorActions";
import type { useProjectAutoColors } from "@/components/project/hooks/useProjectAutoColors";
import type { useProjectAssetUploads } from "@/components/project/hooks/useProjectAssetUploads";
import type { useSlotMutations } from "@/components/project/hooks/useSlotMutations";
import { getBackgroundSourcePair } from "@/components/project/projectImporterHelpers";
import { getSlotFile, type BubbleEditState } from "@/components/project/projectModel";
import type { SlotEditorSharedProps } from "@/components/project/slot-editor/types";
import type { createThemeProjectAnalysis } from "@/lib/theme/project/diagnostics";
import type { ThemeDraft } from "@/lib/theme/project/draft";
import { getBubblePairRole } from "@/lib/theme/project/state";
import type { ThemeAssetSlot, ThemeTemplate, ThemeTemplateId } from "@/lib/theme/templates";
import type { BubbleSlot, ThemePlatform } from "@/lib/theme/types";

type Context = {
  selectedSlot: ThemeAssetSlot | undefined;
  selectedBubbleSlot: BubbleSlot | null;
  slots: ThemeAssetSlot[];
  draft: ThemeDraft;
  analysis: ReturnType<typeof createThemeProjectAnalysis>;
  templateId: ThemeTemplateId;
  activeTemplate: ThemeTemplate;
  platform: ThemePlatform;
  isAdminMode: boolean;
  adminAssets: ReturnType<typeof useProjectAssetUploads>;
  autoColors: ReturnType<typeof useProjectAutoColors>;
  autoColorActions: ReturnType<typeof useAutoColorActions>;
  mutations: ReturnType<typeof useSlotMutations>;
  fileInputRefs: MutableRefObject<Record<string, HTMLInputElement | null>>;
  openBubbleBuilder: () => void;
  setLiveBubblePreview: (preview: { role: ThemeAssetSlot["role"]; edit: BubbleEditState }) => void;
};

/** 데스크톱·모바일 편집 패널이 함께 받는 props. 값은 모두 이미 있는 훅 결과에서 읽고 여기서 새 상태를 만들지 않는다. */
export function buildSlotEditorProps({ selectedSlot, selectedBubbleSlot, slots, draft, analysis, templateId, activeTemplate, platform, isAdminMode, adminAssets, autoColors, autoColorActions, mutations, fileInputRefs, openBubbleBuilder, setLiveBubblePreview }: Context): SlotEditorSharedProps {
  const selectedBackgroundPair = selectedSlot ? getBackgroundSourcePair(selectedSlot, slots) : null;
  const id = selectedSlot?.id;
  return {
    slot: selectedSlot,
    slots,
    file: getSlotFile(selectedSlot, analysis.files),
    uploads: draft.uploads,
    colors: draft.colors,
    selections: draft.candidateSelections,
    adminAssets: adminAssets.adminAssetsWithPreview,
    hasMoreAdminAssets: Boolean(adminAssets.adminAssetCursor),
    isLoadingAdminAssets: adminAssets.isLoadingAdminAssets,
    onLoadMoreAdminAssets: () => void adminAssets.loadMoreAdminAssets(),
    allowTemplateAssetRemoval: isAdminMode,
    templateId,
    template: activeTemplate,
    platform,
    selectedBubbleSlot,
    pairedBubbleSlot: selectedSlot ? slots.find((slot) => slot.role === getBubblePairRole(selectedSlot.role)) : undefined,
    geometry: id ? draft.bubbleGeometry[id] : undefined,
    markers: id ? draft.bubbleMarkers[id] : undefined,
    insets: id ? draft.bubbleInsets[id] : undefined,
    stretch: id ? draft.bubbleStretch[id] : undefined,
    flipX: id ? draft.bubbleFlipX[id] : undefined,
    onFlipXChange: mutations.changeBubbleFlipX,
    imageColorPalette: autoColors.activeImageColorPalette,
    ...autoColorActions.selectedColorState,
    pairColorState: selectedBackgroundPair ? autoColorActions.getColorState(selectedBackgroundPair.colorSlot) : undefined,
    canApplyAutoColorToAll: autoColorActions.canApplyAutoColorToAll,
    autoColorSummary: autoColorActions.autoColorSummary,
    fileInputRefs,
    onUpload: mutations.uploadSlot,
    onRemoveUpload: mutations.removeUploadedSlotCandidate,
    onEditedUpload: mutations.uploadEditedSlot,
    onColorChange: autoColorActions.changeColor,
    onUnlinkColor: (slot) => {
      autoColorActions.showAutoColorUndo([slot.id], `‘${slot.label}’ 색을 기준 색에 맞췄어요`);
      autoColorActions.unlinkColor(slot, true);
    },
    onApplyAutoColor: () => selectedSlot && autoColorActions.applyAutoColor(selectedSlot),
    onApplyAutoColorToAll: autoColorActions.applyAutoColorToAll,
    onSelectCandidate: mutations.selectCandidate,
    onSelectAdminAsset: (slot, asset) => void mutations.selectAdminAsset(slot, asset),
    onGeometryChange: mutations.changeBubbleGeometry,
    onMarkersChange: (markers) => mutations.commitLegacyBubbleEdit("markers", { kind: "markers", markers }),
    onInsetsChange: (insets) => mutations.commitLegacyBubbleEdit("insets", { kind: "insets", insets }),
    onStretchChange: (stretch) => mutations.commitLegacyBubbleEdit("stretch", { kind: "stretch", stretch }),
    onOpenBubbleBuilder: openBubbleBuilder,
    onCopyBubbleToPair: mutations.requestBubbleCopyToPair,
    onBubblePreviewChange: (edit) => { if (selectedSlot) setLiveBubblePreview({ role: selectedSlot.role, edit }); },
  };
}
