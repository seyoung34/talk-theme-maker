import type { ThemePlatform } from "@/lib/theme/types";
import type { ThemeDraft } from "@/lib/theme/project/draft";
import type { RemoteSlotUploads, SystemTemplateMetadataRecord, SystemTemplatePage, SystemRoleSaveOutput, SystemTemplateRecord, SystemTemplateSaveInput, SystemTemplateStatus, SystemTemplateSummary, SystemTemplateVisibility, ThemeEditOverrides } from "@/lib/theme/systemTemplates/types";

export type SystemTemplateDeleteResult = {
  deleted: boolean;
  storageCleanupFailed: boolean;
  bundleCleanupFailed: boolean;
};

export type SystemTemplateRepository = {
  list(): Promise<SystemTemplateSummary[]>;
  listPage(options?: { cursor?: string; limit?: number; publicOnly?: boolean }): Promise<SystemTemplatePage>;
  reorder(bundleIds: string[]): Promise<void>;
  getMetadata(id: string): Promise<SystemTemplateMetadataRecord | null>;
  getFreshRoleViews(bundleId: string): Promise<Partial<Record<ThemePlatform, ThemeDraft>> | null>;
  /**
   * 같은 bundle의 한 플랫폼 variant 메타데이터. 편집기가 시스템 템플릿을 열 때 반대 플랫폼 variant를 함께 읽는 데 쓴다
   * (role 모델 단계 3a). 읽기 전용이고 스키마(`unique(bundle_id, platform)`)를 그대로 쓴다. 없으면 `null`.
   */
  getVariantMetadataByBundle(bundleId: string, platform: ThemePlatform): Promise<SystemTemplateMetadataRecord | null>;
  get(id: string): Promise<SystemTemplateRecord | null>;
  hydrateUploads(uploadRefs: RemoteSlotUploads, slotIds?: string[]): Promise<ThemeEditOverrides["uploads"]>;
  // 여러 슬롯의 원격 에셋 서명 URL을 한 번에 미리 받아 둔다. 슬롯을 하나씩 넘기는 호출부가
  // 파일 수만큼 요청을 내보내지 않도록, 루프 앞에서 한 번 부른다.
  // 최적화이므로 실패해도 던지지 않는다. hydrateUploads가 그대로 동작해야 한다.
  prewarmUploads(uploadRefs: RemoteSlotUploads, slotIds?: string[]): Promise<void>;
  save(input: SystemTemplateSaveInput): Promise<SystemTemplateRecord>;
  /**
   * 관리자 양쪽 저장(E2 PR-3a). `NEXT_PUBLIC_SYSTEM_ROLE_AUTHORITY_WRITE_ENABLED=1`일 때 `save()`가 부르며, 편집기 연결은 PR-4.
   * 선택 메서드: 로컬 저장소는 구현하지 않는다.
   */
  saveWithRoleAuthority?(input: SystemTemplateSaveInput): Promise<SystemRoleSaveOutput>;
  updatePublication(bundleId: string, input: { status: SystemTemplateStatus; visibility: SystemTemplateVisibility }): Promise<void>;
  updateTags(bundleId: string, tags: string[]): Promise<void>;
  // 저장된 row 데이터로 previewMetadata(색상/refs/말풍선 stretch·insets)를 다시 계산해 갱신한다.
  // 렌더/저장 로직 개선을 기존 템플릿에 소급 반영할 때 사용.
  //
  // 이미지 로드/canvas 렌더 실패는 그 템플릿만의 문제라 기존 카드 썸네일 webp를 보존하고
  // 메타 갱신은 계속한다. 반면 서명 URL 생성·Storage 요청·업로드 같은 인프라 실패는 던진다.
  // 다음 템플릿에서도 똑같이 실패할 것이므로 호출자가 일괄 처리를 즉시 멈춰야 한다.
  regeneratePreviewMetadata(id: string, options?: { retainPreviousStorage?: boolean }): Promise<void>;
  /** 한 플랫폼 variant와 그 variant가 소유한 Storage 파일을 삭제한다. */
  delete(id: string): Promise<SystemTemplateDeleteResult>;
  /** bundle과 모든 플랫폼 variant, 각 variant가 소유한 Storage 파일을 삭제한다. */
  deleteBundle(bundleId: string): Promise<SystemTemplateDeleteResult>;
};
