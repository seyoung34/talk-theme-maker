"use client";

import { getCatalogAssetId } from "@/lib/theme/project/uploadEntrySource";
import { useEffect, useRef } from "react";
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

/**
 * catalog 선택 목록의 안정된 키. 업로드 객체 참조가 아니라 "어떤 슬롯이 어떤 catalog 에셋을 고르는가"만 반영하므로
 * 무관한 업로드 추가·hydrate·geometry 보관으로는 바뀌지 않는다.
 */
export function catalogSelectionKey(uploads: SlotUploads): string {
  return collectCatalogSelections(uploads).map(({ slotId, assetId }) => `${slotId}:${assetId}`).sort().join("\n");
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

/**
 * 현재 플랫폼에서 쓸 수 없는 catalog 에셋 선택을 서버에 확인하고 해제한다.
 * catalog 선택 키나 플랫폼이 바뀔 때만 요청한다.
 */
export function useCatalogSelectionValidation({ enabled, platform, uploads, getDraft, apply, onDenied }: UseCatalogSelectionValidationOptions): void {
  const uploadsRef = useRef(uploads);
  uploadsRef.current = uploads;
  const getDraftRef = useRef(getDraft);
  getDraftRef.current = getDraft;
  const applyRef = useRef(apply);
  applyRef.current = apply;
  const onDeniedRef = useRef(onDenied);
  onDeniedRef.current = onDenied;
  const selectionKey = catalogSelectionKey(uploads);

  useEffect(() => {
    if (!enabled) return;
    const items = collectCatalogSelections(uploadsRef.current);
    if (!items.length) return;
    let cancelled = false;
    void fetch("/api/theme-assets/validate-selections", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ platform, items }) }).then(async (response) => {
      if (!response.ok) return;
      const { denied } = await response.json() as { denied: DeniedSelection[] };
      if (cancelled || !denied.length) return;
      applyRef.current(denied, getDraftRef.current());
      onDeniedRef.current();
    }).catch(() => { /* 일시적 통신 실패는 저장된 선택을 지우지 않는다. */ });
    return () => { cancelled = true; };
  }, [enabled, platform, selectionKey]);
}
