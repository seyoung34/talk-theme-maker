"use client";

import { useEffect } from "react";
import { getSharedUploadPeers } from "@/components/project/projectModel";
import type { ThemeAssetSlot } from "@/lib/theme/templates";

/**
 * 선택한 슬롯의 시스템 템플릿 업로드를 내려받는다.
 *
 * 공유 풀이라 선택한 업로드의 owner가 다른 슬롯일 수 있다. 같은 공유 그룹의 peer를 함께 받는다.
 * 후보 썸네일이 hydrate된 File의 object URL이라, 받지 않으면 목록에 나타나지 않는다.
 * 실제로 내려받는 것은 remoteUploadRefs에 항목이 있는 bucket뿐이라 슬롯 수가 아니라 업로드 수에 비례한다.
 */
export function useSelectedSlotHydration<Refs>({ loadReady, selectedSlot, slots, remoteUploadRefs, hydrateSystemTemplateUploads }: {
  loadReady: boolean;
  selectedSlot: ThemeAssetSlot | undefined;
  slots: ThemeAssetSlot[];
  remoteUploadRefs: Refs;
  hydrateSystemTemplateUploads: (refs: Refs, slotIds: string[]) => Promise<unknown>;
}) {
  useEffect(() => {
    if (!loadReady || !selectedSlot) return;
    const hydrationSlotIds = [selectedSlot, ...getSharedUploadPeers(selectedSlot, slots)].map((slot) => slot.id);
    void hydrateSystemTemplateUploads(remoteUploadRefs, hydrationSlotIds).catch((error) => console.error(error));
  }, [hydrateSystemTemplateUploads, loadReady, remoteUploadRefs, selectedSlot, slots]);
}
