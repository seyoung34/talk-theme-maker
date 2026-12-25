import { planSystemTemplatePreview } from "@/components/project/initialPreviewSlots";
import { startPreviewSlotHydration } from "@/components/project/previewSlotHydration";
import type { PreparedSystemTemplate, TemplateStartResources } from "@/components/project/templateStartHandoff";
import { acquireSharedImageUrl, releaseSharedImageUrl } from "@/lib/theme/preview/sharedImageCache";
import { systemTemplateRepository } from "@/lib/theme/systemTemplates";
import type { UserTemplateRecord } from "@/lib/theme/userTemplates";

/** 편집기가 열 때 받을 것과 같은 메타데이터·첫 슬롯만 먼저 받는다. 반대 플랫폼은 받지 않는다. */
export function loadSystemTemplateStart(systemTemplateId: string, isWanted: () => boolean): TemplateStartResources {
  const load = async (): Promise<PreparedSystemTemplate | null> => {
    const record = await systemTemplateRepository.getMetadata(systemTemplateId);
    if (!record || !isWanted()) return null;
    return { record, slots: startPreviewSlotHydration(record.overrides.uploadRefs, planSystemTemplatePreview(record).previewSlotIds, isWanted) };
  };
  return {
    system: load().catch((error) => {
      // 실패 안내는 편집기가 기존 경로로 다시 시도한 뒤에 한다.
      console.warn("System template preparation failed; the editor will load it again.", error);
      return null;
    }),
  };
}

/** 갤러리가 사라진 뒤에도 편집기가 같은 blob URL을 이어 쓰도록 인계 항목이 자기 몫의 참조를 잡는다. */
export function loadUserTemplateStart(record: UserTemplateRecord): TemplateStartResources {
  const urls = Object.values(record.uploads).flatMap((entries) => entries ?? []).flatMap((entry) => (entry.file ? [acquireSharedImageUrl(entry.file)] : []));
  return { userRecord: record, release: () => urls.forEach(releaseSharedImageUrl) };
}

type NetworkInformationLike = { saveData?: boolean; effectiveType?: string };

/** 데이터 절약 환경에서는 시작을 누르기 전에 원본을 받지 않는다. */
export function prefersReducedData(): boolean {
  if (typeof navigator === "undefined") return false;
  const connection = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
  return Boolean(connection?.saveData) || connection?.effectiveType === "slow-2g" || connection?.effectiveType === "2g";
}
