import type { MutableRefObject } from "react";
import type { AutoColorLinkSummary, BubbleEditState, SlotCandidateSelections, SlotColors, SlotUploads } from "@/components/project/projectModel";
import type { SlotContrastWarning } from "@/components/project/slotContrast";
import type { PaletteContext, TonePick } from "@/components/project/slotPalette";
import type { AdminAssetCandidate } from "@/lib/theme/adminAssets";
import type { ImageColorPalette } from "@/lib/theme/colorPalette";
import type { ImageEditState, ImageEditTarget } from "@/lib/theme/imageEdit";
import type { ThemeProjectFile } from "@/lib/theme/project/types";
import type { ThemeAssetSlot, ThemeTemplate, ThemeTemplateId } from "@/lib/theme/templates";
import type { BubbleGeometry, BubbleSlot, Insets, Markers, StretchPoint, ThemePlatform } from "@/lib/theme/types";

/** 색상 슬롯 하나의 자동 맞춤·대비 상태. 배경 짝의 색상 모드는 이미지 슬롯이 아닌 색상 슬롯의 값을 써야 한다. */
export type SlotColorState = {
  recommendedColor?: string;
  contrastWarning?: SlotContrastWarning;
  imageColorPaletteError?: string | null;
  isAutoColor: boolean;
  /** 테마 톤을 맞출 때 함께 바뀐 색이다. 직접 고른 색이 아니라 다음 톤도 따라간다. */
  isToneColor?: boolean;
  canApplyAutoColor: boolean;
  onApplyAutoColor: () => void;
};

/**
 * 데스크톱·모바일 슬롯 편집 패널이 함께 받는 props.
 *
 * 두 패널의 prop 목록이 각자 복제돼 있어 한쪽에만 핸들러가 바뀌는 일이 있었다.
 * `ProjectImporterClient`는 이 객체 하나를 만들어 뷰포트에 맞는 패널에 넘긴다.
 */
export type SlotEditorSharedProps = {
  slot?: ThemeAssetSlot;
  slots: ThemeAssetSlot[];
  file?: ThemeProjectFile;
  uploads: SlotUploads;
  colors: SlotColors;
  selections: SlotCandidateSelections;
  adminAssets: Array<AdminAssetCandidate & { previewUrl?: string }>;
  /** 추천 에셋 다음 페이지 커서가 남아 있는지. 없으면 "더 보기" 타일을 그리지 않는다. */
  hasMoreAdminAssets: boolean;
  isLoadingAdminAssets: boolean;
  onLoadMoreAdminAssets: () => void;
  allowTemplateAssetRemoval: boolean;
  templateId: ThemeTemplateId;
  template: ThemeTemplate;
  platform: ThemePlatform;
  selectedBubbleSlot: BubbleSlot | null;
  pairedBubbleSlot?: ThemeAssetSlot;
  geometry?: BubbleGeometry;
  markers?: Markers;
  insets?: Insets;
  stretch?: StretchPoint;
  flipX?: boolean;
  onFlipXChange: (next: boolean) => void;
  imageColorPalette?: ImageColorPalette | null;
  imageColorPaletteError?: string | null;
  recommendedColor?: string;
  contrastWarning?: SlotContrastWarning;
  isAutoColor: boolean;
  isToneColor?: boolean;
  canApplyAutoColor: boolean;
  canApplyAutoColorToAll: boolean;
  autoColorSummary: AutoColorLinkSummary;
  /** 배경 짝의 색상 모드가 쓰는 색상 슬롯 기준 상태. 없으면 위 평면 props(선택 슬롯 기준)를 쓴다. */
  pairColorState?: SlotColorState;
  fileInputRefs: MutableRefObject<Record<string, HTMLInputElement | null>>;
  onUpload: (slot: ThemeAssetSlot, files: FileList | readonly File[] | null) => void;
  onEditedUpload: (slot: ThemeAssetSlot, file: File, editState: ImageEditState, sourceFile: File, target?: ImageEditTarget) => void;
  onRemoveUpload: (slot: ThemeAssetSlot, uploadId: string) => void;
  onColorChange: (slot: ThemeAssetSlot, value: string) => void;
  /** 추천 색을 계산할 때 읽는 테마 상태. */
  paletteContext: PaletteContext;
  /** 추천 색을 골랐다. 이 슬롯과 함께 자동 색도 같은 톤으로 맞춘다. */
  onApplyTone: (slot: ThemeAssetSlot, pick: TonePick) => void;
  /** 직접 지정을 해제해 기준 색 연동으로 되돌린다. */
  onUnlinkColor: (slot: ThemeAssetSlot) => void;
  onSelectCandidate: (slot: ThemeAssetSlot, candidateId: string) => void;
  onSelectAdminAsset: (slot: ThemeAssetSlot, asset: AdminAssetCandidate) => void;
  onApplyAutoColor: () => void;
  onApplyAutoColorToAll: () => void;
  onGeometryChange: (geometry: BubbleGeometry) => void;
  onOpenBubbleColor?: () => void;
  onOpenBubbleBuilder: () => void;
  onCopyBubbleToPair: (slot: ThemeAssetSlot) => void;
  onBubblePreviewChange?: (edit: BubbleEditState) => void;
};
