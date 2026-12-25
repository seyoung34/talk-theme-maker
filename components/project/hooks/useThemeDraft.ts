"use client";

import { useCallback, useReducer, useRef, type Dispatch, type SetStateAction } from "react";
import { getMissingRemoteUploadSlotIds, keepCurrentRemoteUploads, mergeSlotUploads } from "@/components/project/projectImporterHelpers";
import type { SlotCandidateSelections, SlotColors, SlotUploads } from "@/components/project/projectModel";
import { hydratePreviewSlots } from "@/components/project/previewSlotHydration";
import { systemTemplateRepository, type RemoteSlotUploads } from "@/lib/theme/systemTemplates";
// 초안의 형태 자체는 지속·내보내기 계약이라 lib/theme/project가 소유한다.
// 이 파일은 그 형태를 다루는 React 상태 기계만 담당한다.
import { createEmptyThemeDraft, type ThemeDraft } from "@/lib/theme/project/draft";
import {
  applyDraftCommand,
  clearBubbleEditsInDraft,
  markUserRoleInDraft,
  removeUploadFromDraft,
  selectBubbleCandidateInDraft,
  type DraftCommand,
  type DraftCommandContext,
  type DraftCommandResult,
} from "@/lib/theme/project/draftCommands";

type DraftUpdater<T> = SetStateAction<T>;

export type ThemeDraftAction =
  | { type: "mark-user-role"; role: string }
  | { type: "replace"; draft: ThemeDraft }
  /** `applyDraftCommand`가 계산한 결과 초안. `setBy` 표시까지 이미 반영돼 있다. */
  | { type: "apply-command"; draft: ThemeDraft }
  | { type: "set-uploads"; updater: DraftUpdater<SlotUploads> }
  | { type: "remove-upload-candidate"; slotId: string; ownerSlotId: string; uploadId: string; fallbackCandidateId: string | undefined }
  | { type: "set-remote-upload-refs"; updater: DraftUpdater<RemoteSlotUploads> }
  | { type: "set-colors"; updater: DraftUpdater<SlotColors> }
  | { type: "set-candidate-selections"; updater: DraftUpdater<SlotCandidateSelections> }
  | { type: "select-bubble-candidate"; slotId: string; role: string; candidateId: string }
  | { type: "clear-bubble-edits"; slotId: string }
  | { type: "set-bubble-geometry"; updater: DraftUpdater<ThemeDraft["bubbleGeometry"]> }
  | { type: "set-bubble-markers"; updater: DraftUpdater<ThemeDraft["bubbleMarkers"]> }
  | { type: "set-bubble-insets"; updater: DraftUpdater<ThemeDraft["bubbleInsets"]> }
  | { type: "set-bubble-stretch"; updater: DraftUpdater<ThemeDraft["bubbleStretch"]> }
  | { type: "set-bubble-flip-x"; updater: DraftUpdater<ThemeDraft["bubbleFlipX"]> }
  | { type: "set-bubble-designs"; updater: DraftUpdater<ThemeDraft["bubbleDesigns"]> }
  | { type: "set-bubble-decoration-sources"; updater: DraftUpdater<ThemeDraft["bubbleDecorationSources"]> };

export function themeDraftReducer(state: ThemeDraft, action: ThemeDraftAction): ThemeDraft {
  switch (action.type) {
    case "mark-user-role":
      return markUserRoleInDraft(state, action.role);
    case "replace":
    case "apply-command":
      return action.draft;
    case "set-uploads":
      return { ...state, uploads: resolveUpdate(state.uploads, action.updater) };
    case "remove-upload-candidate":
      return removeUploadFromDraft(state, action.slotId, action.ownerSlotId, action.uploadId, action.fallbackCandidateId);
    case "set-remote-upload-refs":
      return { ...state, remoteUploadRefs: resolveUpdate(state.remoteUploadRefs, action.updater) };
    case "set-colors":
      return { ...state, colors: resolveUpdate(state.colors, action.updater) };
    case "set-candidate-selections":
      return { ...state, candidateSelections: resolveUpdate(state.candidateSelections, action.updater) };
    case "select-bubble-candidate":
      return selectBubbleCandidateInDraft(state, action.slotId, action.role, action.candidateId);
    case "clear-bubble-edits":
      return clearBubbleEditsInDraft(state, action.slotId);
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

  /**
   * 사용자 의도 하나를 초안에 한 번에 적용한다. 렌더를 기다리지 않는 최신 초안(`draftRef`) 기준이라
   * 비동기 준비 뒤 호출해도 그 사이의 편집을 덮어쓰지 않는다. 결과의 `effects`로 UI가 반응한다.
   */
  const runCommand = useCallback((command: DraftCommand, ctx: DraftCommandContext): DraftCommandResult => {
    const result = applyDraftCommand(draftRef.current, command, ctx);
    if (result.draft !== draftRef.current) dispatchDraft({ type: "apply-command", draft: result.draft });
    return result;
  }, [dispatchDraft]);

  const setUploads = useCallback<Dispatch<SetStateAction<SlotUploads>>>((updater) => {
    dispatchDraft({ type: "set-uploads", updater });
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
    dispatchDraft({ type: "clear-bubble-edits", slotId });
  }, [dispatchDraft]);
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
  const hydratePreviewUploads = hydratePreviewSlots;

  const markUserRole = useCallback((role: string) => dispatchDraft({ type: "mark-user-role", role }), [dispatchDraft]);
  return {
    markUserRole,
    clearBubbleEdits,
    draft,
    ensureSystemTemplateUploadsHydrated,
    getDraft,
    hydratePreviewUploads,
    hydrateSystemTemplateUploads,
    replaceDraft,
    runCommand,
    setBubbleFlipX,
    setBubbleGeometry,
    setBubbleInsets,
    setBubbleMarkers,
    setBubbleStretch,
    setBubbleDesigns,
    setBubbleDecorationSources,
    setCandidateSelections,
    setColors,
    setRemoteUploadRefs,
    setUploads,
  };
}
