"use client";

import { getCatalogAssetId } from "@/lib/theme/project/uploadEntrySource";
import { useCallback, useEffect, useRef } from "react";
import type { ThemeDraft } from "@/lib/theme/project/draft";
import type { SlotUploads } from "@/lib/theme/project/state";
import type { ThemePlatform } from "@/lib/theme/types";

export type DeniedSelection = { slotId: string; assetId: string };

type CatalogSelectionItem = { slotId: string; assetId: string };

/** Collect both catalog shapes through the shared reader. */
function collectCatalogSelections(uploads: SlotUploads): CatalogSelectionItem[] {
  return Object.entries(uploads).flatMap(([slotId, entries]) => (entries ?? []).flatMap((entry) => {
    const assetId = getCatalogAssetId(entry);
    return assetId === undefined ? [] : [{ slotId, assetId }];
  }));
}

/** 거부된 catalog 선택을 최신 초안에서 걷어낸 결과. 후보 선택은 걷어내기 전 업로드를 기준으로 판정한다. */
export function removeDeniedSelections(draft: ThemeDraft, denied: readonly DeniedSelection[]): Pick<ThemeDraft, "remoteUploadRefs" | "uploads" | "candidateSelections"> {
  const isDenied = (slotId: string, assetId: string | undefined) => denied.some((item) => item.slotId === slotId && item.assetId === assetId);
  return {
    remoteUploadRefs: Object.fromEntries(Object.entries(draft.remoteUploadRefs).map(([slotId, entries]) => [slotId, entries?.filter((entry) => !isDenied(slotId, getCatalogAssetId(entry)))])),
    uploads: Object.fromEntries(Object.entries(draft.uploads).map(([slotId, entries]) => [slotId, entries?.filter((entry) => !isDenied(slotId, getCatalogAssetId(entry)))])),
    candidateSelections: Object.fromEntries(Object.entries(draft.candidateSelections).filter(([slotId, id]) => !draft.uploads[slotId]?.some((entry) => entry.id === id && isDenied(slotId, getCatalogAssetId(entry))))),
  };
}

type UseCatalogSelectionValidationOptions = {
  enabled: boolean;
  platform: ThemePlatform;
  uploads: SlotUploads;
  /** 응답이 도착한 시점의 최신 초안. 요청 시점 클로저 값 대신 이것을 기준으로 적용한다. */
  getDraft: () => ThemeDraft;
  apply: (denied: DeniedSelection[], latest: ThemeDraft) => void;
  onDenied: () => void;
};

/** 로드 완료 시 한 번 검증한다. 편집 중에는 export 권한 오류가 난 경우에만 재확인한다. */
export function useCatalogSelectionValidation(options: UseCatalogSelectionValidationOptions): () => Promise<void> {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const generation = useRef(0);
  const validate = useCallback(async () => {
    const current = optionsRef.current;
    if (!current.enabled) return;
    const items = collectCatalogSelections(current.getDraft().uploads);
    if (!items.length) return;
    const requestedGeneration = generation.current;
    try {
      const response = await fetch("/api/theme-assets/validate-selections", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ platform: current.platform, items }) });
      if (!response.ok) return;
      const { denied } = await response.json() as { denied: DeniedSelection[] };
      const latest = optionsRef.current;
      // 이전 로드나 플랫폼의 응답이 새 편집 상태를 정리하지 않게 한다.
      if (requestedGeneration !== generation.current || latest.platform !== current.platform || !latest.enabled || !denied.length) return;
      latest.apply(denied, latest.getDraft());
      latest.onDenied();
    } catch { /* 일시적 통신 실패는 저장된 선택을 지우지 않는다. */ }
  }, []);

  useEffect(() => {
    if (options.enabled) void validate();
    return () => { generation.current += 1; };
  }, [options.enabled, validate]);
  return validate;
}
