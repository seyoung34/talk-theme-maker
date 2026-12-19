import type { CatalogAssetSelection } from "@/lib/theme/assetCatalog/registry";
import type { ImageEditMetadata } from "@/lib/theme/imageEdit";
import { type ThemeTemplateId } from "@/lib/theme/templates";
import type { BubbleGeometry, BubbleSlot, Insets, Markers, StretchPoint, ThemeSection, ThemeSlotGroup } from "@/lib/theme/types";

export type SlotUploadSource = "user" | "template" | "admin";

/**
 * 바이트를 브라우저로 내려받지 않은 업로드 항목의 출처 (계획 §9.1).
 *
 * catalog(GCS)에 원본이 있고 화면은 R2 파생물로 그린다. 실제 바이트가 필요한 순간
 * (이미지 편집·썸네일 굽기 등)에만 `hydrate`로 받는다.
 *
 * `File`이 없어도 하류가 알아야 하는 값 — 이름·MIME·크기 — 을 함께 들고 다닌다. 이게 없으면
 * 소비처마다 "파일이 없으니 건너뛴다"로 갈라져 슬롯이 조용히 비는 버그가 된다.
 */
export type CatalogUploadRef = {
  readonly selection: CatalogAssetSelection;
  readonly fileName: string;
  readonly mimeType: string;
  readonly size: number;
  /** publish 시 registry에서 확정한 원본 배율·크기·PNG attestation. fast path 판정에 쓴다. */
  readonly sourceScale: 1 | 2 | 3;
  readonly width: number;
  readonly height: number;
  readonly pngSignatureVerified: boolean;
  /** fast path를 탈 수 없는 편집/변환 순간에만 기존 Storage 원본을 지연 수화한다. */
  readonly legacyStoragePath?: string;
  /** R2 파생물 URL. File 없이 화면을 그릴 때 쓴다. */
  readonly previewUrl?: string;
};

/**
 * `file`과 `catalog` 중 **적어도 하나**는 있어야 한다.
 *
 * 타입으로 union을 강제하지 않은 이유는 두 값이 동시에 존재하는 상태가 정상이기 때문이다 —
 * catalog 참조를 가진 항목을 편집기에서 hydrate하면 둘 다 갖는다. 대신 읽을 때는
 * `uploadEntryFileName` 같은 helper를 거쳐 분기를 한곳에 모은다.
 */
export type SlotUploadEntry = {
  id: string;
  /** Geometry belongs to the artwork and the role using it, not the active slot. */
  bubbleGeometryByRole?: Partial<Record<string, BubbleGeometry>>;
  file?: File;
  catalog?: CatalogUploadRef;
  source?: SlotUploadSource;
  imageEdit?: ImageEditMetadata;
};

export type SlotUploads = Record<string, SlotUploadEntry[] | undefined>;

export type SlotColors = Record<string, string | undefined>;

export type SlotCandidateSelections = Record<string, string | undefined>;

export type BubbleEditState = {
  geometry?: BubbleGeometry;
  markers?: Markers;
  insets?: Insets;
  stretch?: StretchPoint;
  /**
   * 이 슬롯에서만 적용하는 좌우반전.
   *
   * 선택한 파일(effective file)에 **추가로** 적용하는 delta다. `SlotUploadEntry.imageEdit.state.flipX`와
   * 다르다 — 그쪽은 파일 바이트에 이미 구워진 upload 단위 metadata이고 하류는 다시 적용하지 않는다.
   * 이 값은 프리뷰·썸네일·내보내기가 결과물을 만드는 마지막 경계에서 한 번만 적용한다.
   * 파일이 아니라 슬롯에 붙기 때문에 같은 업로드를 슬롯마다 다른 방향으로 쓸 수 있다.
   */
  flipX?: boolean;
};

export type ThemeProjectState = {
  version: 1;
  templateId: ThemeTemplateId;
  platform: "android" | "ios";
  selectedSection: ThemeSection;
  selectedGroup?: ThemeSlotGroup;
  selectedSlotId?: string;
  candidateSelections: SlotCandidateSelections;
  colorOverrides: SlotColors;
  bubbleEdits: Partial<Record<BubbleSlot, BubbleEditState>>;
  uploads: SlotUploads;
};
