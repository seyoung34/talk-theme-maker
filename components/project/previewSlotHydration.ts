import { mergeSlotUploads } from "@/components/project/projectImporterHelpers";
import type { SlotUploads } from "@/components/project/projectModel";
import { mapWithConcurrency } from "@/lib/shared/concurrency";
import { systemTemplateRepository, type RemoteSlotUploads } from "@/lib/theme/systemTemplates";

/**
 * 첫 화면 에셋을 동시에 몇 개까지 받을지.
 *
 * 이 단계는 편집기가 열리기 전을 막고 있으므로 왕복을 겹치는 이득이 크다. 다만 무제한으로 풀면
 * 저사양 모바일에서 연결 한도와 메모리를 함께 밀어붙이므로, 내보내기 경로(`exportSlotConcurrency`)와
 * 같은 수준으로 묶는다.
 */
const previewHydrationConcurrency = 6;

/** 갤러리가 먼저 시작한 슬롯 다운로드. 편집기가 같은 `uploadRefs`를 열 때만 이어서 기다린다. */
export type PreparedPreviewSlots = { uploadRefs: RemoteSlotUploads; bySlot: ReadonlyMap<string, Promise<SlotUploads>> };

export function startPreviewSlotHydration(uploadRefs: RemoteSlotUploads, slotIds: string[], isWanted: () => boolean): PreparedPreviewSlots {
  const bySlot = new Map<string, Promise<SlotUploads>>();
  const settle = new Map<string, { resolve: (uploads: SlotUploads) => void; reject: (error: unknown) => void }>();
  for (const slotId of slotIds) {
    const pending = new Promise<SlotUploads>((resolve, reject) => settle.set(slotId, { resolve, reject }));
    // 아무도 기다리지 않는 동안 실패해도 unhandled rejection으로 새지 않게 한다. 기다리는 쪽은 그대로 실패를 받는다.
    pending.catch(() => undefined);
    bySlot.set(slotId, pending);
  }
  if (slotIds.length) {
    void (async () => {
      await systemTemplateRepository.prewarmUploads(uploadRefs, slotIds).catch(() => undefined);
      await mapWithConcurrency(slotIds, previewHydrationConcurrency, async (slotId) => {
        const { resolve, reject } = settle.get(slotId)!;
        if (!isWanted()) return reject(new Error("Template preparation was discarded."));
        await systemTemplateRepository.hydrateUploads(uploadRefs, [slotId]).then(resolve, reject);
      });
    })();
  }
  return { uploadRefs, bySlot };
}

export async function hydratePreviewSlots(
  uploadRefs: RemoteSlotUploads,
  slotIds: string[],
  onProgress: (completed: number, total: number) => void,
  prepared?: PreparedPreviewSlots,
): Promise<SlotUploads> {
  if (slotIds.length === 0) return {};

  let completed = 0;
  onProgress(completed, slotIds.length);

  const shared = prepared?.uploadRefs === uploadRefs ? prepared.bySlot : undefined;
  const missing = shared ? slotIds.filter((slotId) => !shared.has(slotId)) : slotIds;
  // 슬롯을 하나씩 넘기므로 저장소 쪽 예열은 슬롯마다 따로 걸린다. 여기서 대상 전체를 한 번에
  // 서명해 두면 아래 루프는 캐시만 읽는다. 진행률(total)은 슬롯 수 그대로이므로 영향이 없다.
  if (missing.length) await systemTemplateRepository.prewarmUploads(uploadRefs, missing);

  // 슬롯마다 파일 다운로드가 붙는다. 순차로 돌리면 그 지연이 슬롯 수만큼 그대로 쌓여
  // "준비하는 중" 화면이 길어진다. 대부분 작은 파일이라 비용은 바이트가 아니라 왕복 횟수다.
  const hydratedBySlot = await mapWithConcurrency(slotIds, previewHydrationConcurrency, async (slotId) => {
    const load = () => systemTemplateRepository.hydrateUploads(uploadRefs, [slotId]);
    const hydrated = await (shared?.get(slotId)?.catch(load) ?? load());
    completed += 1;
    onProgress(completed, slotIds.length);
    return hydrated;
  });

  // 병합은 완료 순서가 아니라 요청 순서로 한다. 같은 입력이면 항상 같은 결과가 나와야 한다.
  return hydratedBySlot.reduce<SlotUploads>((merged, hydrated) => mergeSlotUploads(merged, hydrated), {});
}
