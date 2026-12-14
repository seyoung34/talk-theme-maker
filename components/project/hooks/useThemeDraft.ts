"use client";

import { useCallback, useReducer, useRef, type Dispatch, type SetStateAction } from "react";
import { getMissingRemoteUploadSlotIds, keepCurrentRemoteUploads, mergeSlotUploads } from "@/components/project/projectImporterHelpers";
import type { SlotCandidateSelections, SlotColors, SlotUploads } from "@/components/project/projectModel";
import { mapWithConcurrency } from "@/lib/shared/concurrency";
import { systemTemplateRepository, type RemoteSlotUploads } from "@/lib/theme/systemTemplates";
// 초안의 형태 자체는 지속·내보내기 계약이라 lib/theme/project가 소유한다.
// 이 파일은 그 형태를 다루는 React 상태 기계만 담당한다.
import { isCanonicalRole } from "@/lib/theme/role/registry";
import { resolveRoleAlias } from "@/lib/theme/role/aliases";
import { createEmptyThemeDraft, type ThemeDraft } from "@/lib/theme/project/draft";

type DraftUpdater<T> = SetStateAction<T>;

/**
 * 첫 화면 에셋을 동시에 몇 개까지 받을지.
 *
 * 이 단계는 편집기가 열리기 전을 막고 있으므로 왕복을 겹치는 이득이 크다. 다만 무제한으로 풀면
 * 저사양 모바일에서 연결 한도와 메모리를 함께 밀어붙이므로, 내보내기 경로(`exportSlotConcurrency`)와
 * 같은 수준으로 묶는다.
 */
const previewHydrationConcurrency = 6;

function omitSlotValue<T>(values: Partial<Record<string, T>>, slotId: string) {
  if (!(slotId in values)) return values;
  const next = { ...values };
  delete next[slotId];
  return next;
}

/**
 * 원격 ref 하나만 끊는다.
 *
 * 슬롯 단위로 통째 비우는 경로(`dropRemoteUploadRef`)는 새 이미지를 올려 기존 것을 대체할 때
 * 쓴다. 여러 후보 중 하나만 지울 때는 나머지 ref가 남아 있어야 하므로 entry 단위로 끊는다.
 */
function omitRemoteUploadRef(refs: RemoteSlotUploads, slotId: string, uploadId: string): RemoteSlotUploads {
  const entries = refs[slotId];
  if (!entries?.some((entry) => entry.id === uploadId)) return refs;

  const remaining = entries.filter((entry) => entry.id !== uploadId);
  const next = { ...refs };
  if (remaining.length > 0) next[slotId] = remaining;
  else delete next[slotId];
  return next;
}

export type ThemeDraftAction =
  | { type: "mark-user-role"; role: string }
  | { type: "replace"; draft: ThemeDraft }
  | { type: "set-uploads"; updater: DraftUpdater<SlotUploads> }
  | { type: "remove-upload-candidate"; slotId: string; ownerSlotId: string; uploadId: string; fallbackCandidateId: string | undefined }
  | { type: "set-remote-upload-refs"; updater: DraftUpdater<RemoteSlotUploads> }
  | { type: "set-colors"; updater: DraftUpdater<SlotColors> }
  | { type: "set-candidate-selections"; updater: DraftUpdater<SlotCandidateSelections> }
  | { type: "select-bubble-candidate"; slotId: string; role: string; candidateId: string }
  | { type: "set-bubble-geometry"; updater: DraftUpdater<ThemeDraft["bubbleGeometry"]> }
  | { type: "set-bubble-markers"; updater: DraftUpdater<ThemeDraft["bubbleMarkers"]> }
  | { type: "set-bubble-insets"; updater: DraftUpdater<ThemeDraft["bubbleInsets"]> }
  | { type: "set-bubble-stretch"; updater: DraftUpdater<ThemeDraft["bubbleStretch"]> }
  | { type: "set-bubble-flip-x"; updater: DraftUpdater<ThemeDraft["bubbleFlipX"]> }
  | { type: "set-bubble-designs"; updater: DraftUpdater<ThemeDraft["bubbleDesigns"]> }
  | { type: "set-bubble-decoration-sources"; updater: DraftUpdater<ThemeDraft["bubbleDecorationSources"]> };

export function themeDraftReducer(state: ThemeDraft, action: ThemeDraftAction): ThemeDraft {
  switch (action.type) {
    case "mark-user-role": {
      if (!isCanonicalRole(action.role)) return state;
      const role = resolveRoleAlias(action.role).canonical;
      return { ...state, setBy: { ...state.setBy, [role]: "operator" } };
    }
    case "replace":
      return action.draft;
    case "set-uploads":
      return { ...state, uploads: resolveUpdate(state.uploads, action.updater) };
    case "remove-upload-candidate": {
      // 업로드는 owner bucket에만 들어 있다. 말풍선 공유 풀에서는 지금 보고 있는 슬롯과
      // owner가 다를 수 있으므로 bucket은 owner, 선택 해제는 요청한 슬롯 기준으로 처리한다.
      const nextEntries = (state.uploads[action.ownerSlotId] ?? []).filter((entry) => entry.id !== action.uploadId);
      const uploads = { ...state.uploads };
      if (nextEntries.length > 0) uploads[action.ownerSlotId] = nextEntries;
      else delete uploads[action.ownerSlotId];

      // 원격 ref도 같은 transition에서 끊는다. `uploads`에서만 지우면 다음 hydration이
      // ref를 기준으로 파일을 다시 채워 넣어 삭제가 되돌아간다. 저장 직전에도 hydration이
      // 돌기 때문에(`ensureSystemTemplateUploadsHydrated`) 화면에서 지운 에셋이 그대로 저장된다.
      // 두 번의 dispatch로 나누면 그 사이에 hydration이 끼어들 수 있어 한 번에 처리한다.
      const remoteUploadRefs = omitRemoteUploadRef(state.remoteUploadRefs, action.ownerSlotId, action.uploadId);

      const sourceChanged = state.candidateSelections[action.slotId] === action.uploadId;
      if (!sourceChanged) return { ...state, uploads, remoteUploadRefs };

      return {
        ...state,
        uploads,
        remoteUploadRefs,
        candidateSelections: {
          ...state.candidateSelections,
          [action.slotId]: action.fallbackCandidateId,
        },
        // geometry/legacy edit 값은 삭제한 source의 픽셀 좌표다. fallback 이미지에
        // 재사용하지 않고 한 reducer transition에서 함께 비운다. flip도 "지금 선택한 그림을
        // 뒤집는다"는 뜻이므로 그림이 바뀌면 함께 사라져야 한다.
        bubbleGeometry: omitSlotValue(state.bubbleGeometry, action.slotId),
        bubbleMarkers: omitSlotValue(state.bubbleMarkers, action.slotId),
        bubbleInsets: omitSlotValue(state.bubbleInsets, action.slotId),
        bubbleStretch: omitSlotValue(state.bubbleStretch, action.slotId),
        bubbleFlipX: omitSlotValue(state.bubbleFlipX, action.slotId),
      };
    }
    case "set-remote-upload-refs":
      return { ...state, remoteUploadRefs: resolveUpdate(state.remoteUploadRefs, action.updater) };
    case "set-colors":
      return { ...state, colors: resolveUpdate(state.colors, action.updater) };
    case "set-candidate-selections":
      return { ...state, candidateSelections: resolveUpdate(state.candidateSelections, action.updater) };
    case "select-bubble-candidate": {
      const { slotId, role, candidateId } = action;
      const previousId = state.candidateSelections[slotId];
      if (previousId === candidateId) return state;
      const geometry = state.bubbleGeometry[slotId];
      let restored: typeof geometry;
      // entry가 실제로 바뀐 owner bucket만 새 배열로 만든다. 바뀐 게 없으면 `uploads` 참조를 그대로
      // 유지해 validate-selections·미리보기 URL 훅이 말풍선을 누를 때마다 다시 돌지 않게 한다.
      let uploadsChanged = false;
      const nextUploads: typeof state.uploads = {};
      for (const [owner, entries] of Object.entries(state.uploads)) {
        if (!entries) { nextUploads[owner] = entries; continue; }
        let bucketChanged = false;
        const nextEntries = entries.map((entry) => {
          if (entry.source === "admin" || entry.source === "template") return entry;
          if (entry.id === candidateId) restored = entry.bubbleGeometryByRole?.[role];
          if (entry.id !== previousId) return entry;
          const byRole = { ...entry.bubbleGeometryByRole };
          if (geometry) byRole[role] = geometry;
          else delete byRole[role];
          if (sameGeometryByRole(entry.bubbleGeometryByRole, byRole)) return entry;
          bucketChanged = true;
          return { ...entry, bubbleGeometryByRole: byRole };
        });
        if (bucketChanged) uploadsChanged = true;
        nextUploads[owner] = bucketChanged ? nextEntries : entries;
      }
      const uploads = uploadsChanged ? nextUploads : state.uploads;
      return {
        ...state, uploads,
        candidateSelections: { ...state.candidateSelections, [slotId]: candidateId },
        bubbleGeometry: restored ? { ...state.bubbleGeometry, [slotId]: restored } : omitSlotValue(state.bubbleGeometry, slotId),
        bubbleMarkers: omitSlotValue(state.bubbleMarkers, slotId),
        bubbleInsets: omitSlotValue(state.bubbleInsets, slotId),
        bubbleStretch: omitSlotValue(state.bubbleStretch, slotId),
        bubbleFlipX: omitSlotValue(state.bubbleFlipX, slotId),
      };
    }
    case "set-bubble-geometry":
      return { ...state, bubbleGeometry: resolveUpdate(state.bubbleGeometry, action.updater) };
    case "set-bubble-markers":
      return { ...state, bubbleMarkers: resolveUpdate(state.bubbleMarkers, action.updater) };
    case "set-bubble-insets":
      return { ...state, bubbleInsets: resolveUpdate(state.bubbleInsets, action.updater) };
    case "set-bubble-stretch":
      return { ...state, bubbleStretch: resolveUpdate(state.bubbleStretch, action.updater) };
    case "set-bubble-flip-x":
      return { ...state, bubbleFlipX: resolveUpdate(state.bubbleFlipX, action.updater) };
    case "set-bubble-designs":
      return { ...state, bubbleDesigns: resolveUpdate(state.bubbleDesigns, action.updater) };
    case "set-bubble-decoration-sources":
      return { ...state, bubbleDecorationSources: resolveUpdate(state.bubbleDecorationSources, action.updater) };
  }
}

function sameGeometryByRole(
  previous: Record<string, unknown> | undefined,
  next: Record<string, unknown>,
) {
  const previousKeys = Object.keys(previous ?? {});
  const nextKeys = Object.keys(next);
  if (previousKeys.length !== nextKeys.length) return false;
  return nextKeys.every((key) => previous?.[key] === next[key]);
}

function resolveUpdate<T>(current: T, updater: DraftUpdater<T>) {
  return typeof updater === "function" ? (updater as (value: T) => T)(current) : updater;
}

export function useThemeDraft(initialDraft: ThemeDraft = createEmptyThemeDraft()) {
  const [draft, dispatch] = useReducer(themeDraftReducer, initialDraft);
  const draftRef = useRef(draft);
  const dispatchDraft = useCallback((action: ThemeDraftAction) => {
    draftRef.current = themeDraftReducer(draftRef.current, action);
    dispatch(action);
  }, []);

  /** 렌더를 기다리지 않는 최신 초안. 플랫폼 전환처럼 방금 한 편집까지 반영해야 하는 곳에서 쓴다. */
  const getDraft = useCallback(() => draftRef.current, []);

  const replaceDraft = useCallback((nextDraft: ThemeDraft) => {
    dispatchDraft({ type: "replace", draft: nextDraft });
  }, [dispatchDraft]);

  const setUploads = useCallback<Dispatch<SetStateAction<SlotUploads>>>((updater) => {
    dispatchDraft({ type: "set-uploads", updater });
  }, [dispatchDraft]);
  const removeUploadCandidate = useCallback((slotId: string, ownerSlotId: string, uploadId: string, fallbackCandidateId: string | undefined) => {
    const sourceChanged = draftRef.current.candidateSelections[slotId] === uploadId;
    dispatchDraft({ type: "remove-upload-candidate", slotId, ownerSlotId, uploadId, fallbackCandidateId });
    return sourceChanged;
  }, [dispatchDraft]);
  const setRemoteUploadRefs = useCallback<Dispatch<SetStateAction<RemoteSlotUploads>>>((updater) => {
    dispatchDraft({ type: "set-remote-upload-refs", updater });
  }, [dispatchDraft]);
  const setColors = useCallback<Dispatch<SetStateAction<SlotColors>>>((updater) => {
    dispatchDraft({ type: "set-colors", updater });
  }, [dispatchDraft]);
  const setCandidateSelections = useCallback<Dispatch<SetStateAction<SlotCandidateSelections>>>((updater) => {
    dispatchDraft({ type: "set-candidate-selections", updater });
  }, [dispatchDraft]);
  const selectBubbleCandidate = useCallback((slotId: string, role: string, candidateId: string) => {
    dispatchDraft({ type: "select-bubble-candidate", slotId, role, candidateId });
  }, [dispatchDraft]);
  const setBubbleGeometry = useCallback<Dispatch<SetStateAction<ThemeDraft["bubbleGeometry"]>>>((updater) => {
    dispatchDraft({ type: "set-bubble-geometry", updater });
  }, [dispatchDraft]);
  const setBubbleMarkers = useCallback<Dispatch<SetStateAction<ThemeDraft["bubbleMarkers"]>>>((updater) => {
    dispatchDraft({ type: "set-bubble-markers", updater });
  }, [dispatchDraft]);
  const setBubbleInsets = useCallback<Dispatch<SetStateAction<ThemeDraft["bubbleInsets"]>>>((updater) => {
    dispatchDraft({ type: "set-bubble-insets", updater });
  }, [dispatchDraft]);
  const setBubbleStretch = useCallback<Dispatch<SetStateAction<ThemeDraft["bubbleStretch"]>>>((updater) => {
    dispatchDraft({ type: "set-bubble-stretch", updater });
  }, [dispatchDraft]);
  const setBubbleFlipX = useCallback<Dispatch<SetStateAction<ThemeDraft["bubbleFlipX"]>>>((updater) => {
    dispatchDraft({ type: "set-bubble-flip-x", updater });
  }, [dispatchDraft]);
  const setBubbleDesigns = useCallback<Dispatch<SetStateAction<ThemeDraft["bubbleDesigns"]>>>((updater) => {
    dispatchDraft({ type: "set-bubble-designs", updater });
  }, [dispatchDraft]);
  /**
   * 슬롯의 말풍선 편집값을 모두 버린다.
   *
   * geometry/markers/insets/stretch는 그 슬롯에 있던 그림의 픽셀 좌표다. 새 이미지를
   * 올리면 좌표가 가리키던 대상이 사라지므로, 남겨두면 편집창이 엉뚱한 위치를 복원한다.
   * 값을 비워야 이미지 크기에 맞춘 가운데 기본값이 다시 계산된다.
   *
   * flip도 같은 이유로 함께 비운다. "이 그림을 뒤집는다"는 뜻이므로 그림이 바뀌면
   * 남겨 둘 근거가 없다. 남기면 새로 올린 이미지가 이유 없이 뒤집혀 보인다.
   */
  const clearBubbleEdits = useCallback((slotId: string) => {
    setBubbleGeometry((current) => omitSlotValue(current, slotId));
    setBubbleMarkers((current) => omitSlotValue(current, slotId));
    setBubbleInsets((current) => omitSlotValue(current, slotId));
    setBubbleStretch((current) => omitSlotValue(current, slotId));
    setBubbleFlipX((current) => omitSlotValue(current, slotId));
  }, [setBubbleFlipX, setBubbleGeometry, setBubbleInsets, setBubbleMarkers, setBubbleStretch]);
  const setBubbleDecorationSources = useCallback<Dispatch<SetStateAction<ThemeDraft["bubbleDecorationSources"]>>>((updater) => {
    dispatchDraft({ type: "set-bubble-decoration-sources", updater });
  }, [dispatchDraft]);

  const hydrateSystemTemplateUploads = useCallback(async (uploadRefs: RemoteSlotUploads = draftRef.current.remoteUploadRefs, slotIds?: string[]) => {
    const currentDraft = draftRef.current;
    const targetSlotIds = getMissingRemoteUploadSlotIds(uploadRefs, currentDraft.uploads, slotIds);
    if (!targetSlotIds.length) return currentDraft.uploads;

    const hydrated = keepCurrentRemoteUploads(await systemTemplateRepository.hydrateUploads(uploadRefs, targetSlotIds), draftRef.current.remoteUploadRefs);
    let nextUploads = draftRef.current.uploads;
    setUploads((current) => {
      nextUploads = mergeSlotUploads(current, hydrated);
      return nextUploads;
    });
    return nextUploads;
  }, [setUploads]);

  const ensureSystemTemplateUploadsHydrated = useCallback(() => hydrateSystemTemplateUploads(), [hydrateSystemTemplateUploads]);
  const hydratePreviewUploads = useCallback(async (uploadRefs: RemoteSlotUploads, slotIds: string[], onProgress: (completed: number, total: number) => void) => {
    if (slotIds.length === 0) return {};

    let completed = 0;
    onProgress(completed, slotIds.length);

    // 슬롯을 하나씩 넘기므로 저장소 쪽 예열은 슬롯마다 따로 걸린다. 여기서 대상 전체를 한 번에
    // 서명해 두면 아래 루프는 캐시만 읽는다. 진행률(total)은 슬롯 수 그대로이므로 영향이 없다.
    await systemTemplateRepository.prewarmUploads(uploadRefs, slotIds);

    // 슬롯마다 파일 다운로드가 붙는다. 순차로 돌리면 그 지연이 슬롯 수만큼 그대로 쌓여
    // "준비하는 중" 화면이 길어진다. 대부분 작은 파일이라 비용은 바이트가 아니라 왕복 횟수다.
    const hydratedBySlot = await mapWithConcurrency(slotIds, previewHydrationConcurrency, async (slotId) => {
      const hydrated = await systemTemplateRepository.hydrateUploads(uploadRefs, [slotId]);
      completed += 1;
      onProgress(completed, slotIds.length);
      return hydrated;
    });

    // 병합은 완료 순서가 아니라 요청 순서로 한다. 같은 입력이면 항상 같은 결과가 나와야 한다.
    return hydratedBySlot.reduce<SlotUploads>((merged, hydrated) => mergeSlotUploads(merged, hydrated), {});
  }, []);

  const markUserRole = useCallback((role: string) => dispatchDraft({ type: "mark-user-role", role }), [dispatchDraft]);
  return {
    markUserRole,
    clearBubbleEdits,
    draft,
    ensureSystemTemplateUploadsHydrated,
    getDraft,
    hydratePreviewUploads,
    hydrateSystemTemplateUploads,
    removeUploadCandidate,
    replaceDraft,
    setBubbleFlipX,
    setBubbleGeometry,
    setBubbleInsets,
    setBubbleMarkers,
    setBubbleStretch,
    setBubbleDesigns,
    setBubbleDecorationSources,
    setCandidateSelections,
    selectBubbleCandidate,
    setColors,
    setRemoteUploadRefs,
    setUploads,
  };
}
