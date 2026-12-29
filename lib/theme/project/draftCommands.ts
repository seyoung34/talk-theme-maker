import { isBackgroundNoticeRole, isBubbleImageRole } from "@/components/project/slotRoles";
import { autoMainPaletteCandidateId, autoToneCandidateId } from "@/lib/theme/autoColor";
import type { GeneratedBubbleDesign } from "@/lib/theme/bubbleBuilder";
import { applyBubbleDesignToDraft } from "@/lib/theme/project/applyBubbleDesign";
import type { ThemeDraft } from "@/lib/theme/project/draft";
import {
  getDefaultSelectedCandidate,
  getLegacyLauncherBackground,
  getInitialSlotCandidateSelections,
  getSelectedCandidate,
  isSlotColorLinked,
  type SlotUploadEntry,
} from "@/lib/theme/project/state";
import { resolveRoleAlias } from "@/lib/theme/role/aliases";
import { isCanonicalRole } from "@/lib/theme/role/registry";
import type { ThemeAssetSlot, ThemeTemplate, ThemeTemplateId } from "@/lib/theme/templates";
import type { BubbleGeometry, Insets, Markers, StretchPoint, ThemePlatform, ThemeResourceRole } from "@/lib/theme/types";
import type { RemoteSlotUploads } from "@/lib/theme/systemTemplates";

/**
 * 초안 뮤테이션 = 사용자 의도 1개 = 순수 함수 1회.
 *
 * 컴포넌트가 setter를 나열해 조립하던 규칙(업로드 추가 + 원격 ref 끊기 + 선택 + 말풍선 좌표 정리 + `setBy`)을
 * 한 번에 계산한다. 결과는 새 `ThemeDraft` 하나이므로 비동기 경계 사이에 반쯤 적용된 상태가 생기지 않는다.
 * `setBy` 표시(`markUserRole`)도 결과 초안에 이미 반영돼 있어 호출부가 따로 부르지 않는다.
 *
 * 부수효과(알림·GA·포커스·라이브 미리보기 초기화)는 여기서 하지 않는다. UI가 반응해야 하는 사실만
 * `effects`로 돌려주고, 컴포넌트가 그에 맞춰 조립한다.
 */

export type DraftCommandContext = {
  slots: ThemeAssetSlot[];
  templateId: ThemeTemplateId;
  template: ThemeTemplate;
  platform: ThemePlatform;
  now: number;
};

/** 관리자 에셋이 들고 오는 말풍선 조정값. 플랫폼별 geometry는 호출부가 현재 플랫폼 것으로 골라 넘긴다. */
export type AdminBubbleAdjustment = {
  geometry?: BubbleGeometry;
  markers?: Markers;
  insets?: Insets;
  stretch?: StretchPoint;
};

/**
 * 말풍선 복사에서 target의 선택을 어떻게 만들지. 판정과 비동기 준비(fetch)는 호출부가 끝낸 뒤 넘긴다.
 *
 * - `reference`: 공유 풀이라 target은 같은 업로드 ID만 고르면 된다.
 * - `duplicate`: target bucket에 entry를 넣어야 선택이 해석된다(추천 에셋 등).
 * - `existing-candidate`: target에도 같은 이미지의 후보가 이미 있다.
 * - `fetched-upload`: 원본 URL에서 받아 만든 파일을 target 업로드로 추가한다.
 */
export type BubbleCopyPlan =
  | { kind: "reference"; uploadId: string }
  | { kind: "duplicate"; uploadId: string; entry: SlotUploadEntry }
  | { kind: "existing-candidate"; candidateId: string }
  | { kind: "fetched-upload"; entry: SlotUploadEntry };

/**
 * 말풍선 편집 결과. 편집기는 `bubbleGeometry`(+`bubbleFlipX`)만 쓴다.
 *
 * - `geometry`를 쓰면 같은 슬롯의 레거시 `bubbleMarkers/Insets/Stretch`를 같은 transition에서 지운다
 *   (geometry가 있으면 레거시 값은 읽히지 않고, 남겨 두면 geometry를 지울 때 옛 값이 되살아난다).
 * - `geometry: null`은 이 슬롯의 말풍선 좌표(geometry·레거시)를 모두 비운다. 반전은 건드리지 않는다.
 * - `flipX`는 좌표와 독립이다. 같은 patch에 함께 실을 수 있다.
 * - 레거시 3종은 읽기 호환 전용이다. 이미 저장된 값은 사용자가 수정·적용하기 전까지 그대로 둔다.
 */
export type BubbleEditPatch = { geometry?: BubbleGeometry | null; flipX?: boolean };

export type DraftCommand =
  /** `uploadSlot`/`uploadEditedSlot`. 새 업로드를 붙이고 바로 선택한다. */
  | { type: "add-upload"; slotId: string; entry: SlotUploadEntry; clearStaleBubbleEdits: boolean }
  /** 일반 후보·말풍선 후보 선택. 말풍선은 업로드별 좌표를 보관·복원한다. */
  | { type: "select-candidate"; slotId: string; candidateId: string }
  /** `selectAdminAssetInner`의 동기 구간. 파일 변환(await)은 호출부가 끝낸 뒤 넘긴다. */
  | { type: "apply-admin-asset"; slotId: string; entry: SlotUploadEntry; bubble?: AdminBubbleAdjustment }
  /** 업로드 삭제. 원격 ref도 같은 transition에서 끊는다. 공유 풀 owner와 요청 슬롯이 다를 수 있다. */
  | { type: "remove-upload"; slotId: string; ownerSlotId: string; uploadId: string }
  | { type: "copy-bubble-to-pair"; sourceSlotId: string; targetSlotId: string; plan: BubbleCopyPlan }
  | { type: "set-color"; slotId: string; value: string }
  | { type: "unlink-color"; slotId: string }
  /** 자동 색 연동. 단일 슬롯 맞춤과 일괄 맞춤이 같은 명령이다. */
  | { type: "apply-auto-colors"; values: Record<string, string> }
  /** 고른 슬롯은 직접 색으로, 함께 맞춘 슬롯(`values`)은 톤 표시로 한 번에 쓴다. 어떤 슬롯을 넣을지는 호출부가 정한다. */
  | { type: "apply-theme-tone"; slotId: string; value: string; values: Record<string, string> }
  /** AI 패널의 로컬 A/B 시안. 직접 고른 색은 남기고, 바꾼 슬롯은 "추천 색"과 같은 톤 표시로 고정한다. */
  | { type: "apply-local-variant"; values: Record<string, string>; themeMode?: ThemeDraft["themeMode"]; colorSeeds?: ThemeDraft["colorSeeds"] }
  | { type: "set-bubble-edit"; slotId: string; edit: BubbleEditPatch }
  | { type: "clear-bubble-edits"; slotId: string }
  | { type: "apply-bubble-design"; slotId: string; result: GeneratedBubbleDesign; decorationFiles: Partial<Record<string, File>> }
  /** 기본 선택으로 되돌린다. 초안이 비어 있는 첫 진입처럼 기본 선택이 필요한 경로가 명시적으로 부른다. */
  | { type: "reset-selections-for-template" };

/** UI가 반응해야 하는 사실. 부수효과 자체는 호출부 몫이다. */
export type DraftCommandEffect =
  /** 배경 이미지 출처가 바뀌었다 → 색을 배경에 맞출지 안내한다. */
  | "background-source-changed"
  /** 선택한 이미지나 말풍선 좌표가 바뀌었다 → 라이브 말풍선 미리보기를 비운다. */
  | "bubble-source-changed"
  /** 자동 연동 중이던 색이 직접 지정으로 바뀌었다 → "직접 고른 색" 안내를 띄운다. */
  | "color-unlinked-from-auto";

export type DraftCommandResult = {
  draft: ThemeDraft;
  /** `setBy`에 이미 반영된 role. 호출부가 `markUserRole`을 따로 부르지 않는다. */
  touchedRoles: ThemeResourceRole[];
  effects: DraftCommandEffect[];
};

/** 앱이 정한 색(배경 자동 맞춤·테마 톤)이라는 표시인가. 직접 색을 정하면 이 표시를 걷는다. */
function isManagedColorSelection(selectedId: string | undefined) {
  return selectedId === autoMainPaletteCandidateId || selectedId === autoToneCandidateId;
}

/** 값이 없으면 같은 객체를 돌려준다. 참조가 유지되어 하류 effect·메모가 다시 돌지 않는다. */
export function omitSlotValue<T>(values: Partial<Record<string, T>>, slotId: string) {
  if (!(slotId in values)) return values;
  const next = { ...values };
  delete next[slotId];
  return next;
}

function copySlotValue<T>(current: Partial<Record<string, T>>, sourceSlotId: string, targetSlotId: string) {
  const next = { ...current };
  const value = current[sourceSlotId];
  if (value === undefined) {
    delete next[targetSlotId];
  } else {
    // flipX(boolean)까지 같은 helper로 복사하므로 원시값도 받는다. 복제는 객체일 때만 의미가 있다.
    next[targetSlotId] = typeof value === "object" && value !== null && typeof structuredClone === "function" ? structuredClone(value) : value;
  }
  return next;
}

function omitRemoteUploadRefsForSlot(refs: RemoteSlotUploads, slotId: string): RemoteSlotUploads {
  if (!(slotId in refs)) return refs;
  const next = { ...refs };
  delete next[slotId];
  return next;
}

/** 원격 ref 하나만 끊는다. 여러 후보 중 하나만 지울 때 나머지 ref는 남아 있어야 한다. */
function omitRemoteUploadRef(refs: RemoteSlotUploads, slotId: string, uploadId: string): RemoteSlotUploads {
  const entries = refs[slotId];
  if (!entries?.some((entry) => entry.id === uploadId)) return refs;

  const remaining = entries.filter((entry) => entry.id !== uploadId);
  const next = { ...refs };
  if (remaining.length > 0) next[slotId] = remaining;
  else delete next[slotId];
  return next;
}

function sameGeometryByRole(previous: Record<string, unknown> | undefined, next: Record<string, unknown>) {
  const previousKeys = Object.keys(previous ?? {});
  const nextKeys = Object.keys(next);
  if (previousKeys.length !== nextKeys.length) return false;
  return nextKeys.every((key) => previous?.[key] === next[key]);
}

/** 슬롯의 말풍선 편집값(geometry·레거시 3종·flip)을 모두 버린다. 새 그림에는 이전 그림의 픽셀 좌표가 맞지 않는다. */
export function clearBubbleEditsInDraft(draft: ThemeDraft, slotId: string): ThemeDraft {
  return {
    ...draft,
    bubbleGeometry: omitSlotValue(draft.bubbleGeometry, slotId),
    bubbleMarkers: omitSlotValue(draft.bubbleMarkers, slotId),
    bubbleInsets: omitSlotValue(draft.bubbleInsets, slotId),
    bubbleStretch: omitSlotValue(draft.bubbleStretch, slotId),
    bubbleFlipX: omitSlotValue(draft.bubbleFlipX, slotId),
  };
}

/** 사용자가 손댄 role로 표시한다. 정본 role이 아니면 무시하고, 별칭은 정본으로 바꿔 기록한다. */
export function markUserRoleInDraft(draft: ThemeDraft, role: string): ThemeDraft {
  if (!isCanonicalRole(role)) return draft;
  const canonical = resolveRoleAlias(role).canonical;
  return { ...draft, setBy: { ...draft.setBy, [canonical]: "operator" } };
}

/**
 * 말풍선 후보를 고른다. 떠나는 업로드에는 그 슬롯의 geometry를 보관하고, 들어오는 업로드에 보관된 값이 있으면 복원한다.
 *
 * entry가 실제로 바뀐 owner bucket만 새 배열로 만든다. 바뀐 게 없으면 `uploads` 참조를 그대로 유지해
 * validate-selections·미리보기 URL 훅이 말풍선을 누를 때마다 다시 돌지 않게 한다.
 */
export function selectBubbleCandidateInDraft(state: ThemeDraft, slotId: string, role: string, candidateId: string): ThemeDraft {
  const previousId = state.candidateSelections[slotId];
  if (previousId === candidateId) return state;
  const geometry = state.bubbleGeometry[slotId];
  let restored: typeof geometry;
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
    ...state,
    uploads,
    candidateSelections: { ...state.candidateSelections, [slotId]: candidateId },
    bubbleGeometry: restored ? { ...state.bubbleGeometry, [slotId]: restored } : omitSlotValue(state.bubbleGeometry, slotId),
    bubbleMarkers: omitSlotValue(state.bubbleMarkers, slotId),
    bubbleInsets: omitSlotValue(state.bubbleInsets, slotId),
    bubbleStretch: omitSlotValue(state.bubbleStretch, slotId),
    bubbleFlipX: omitSlotValue(state.bubbleFlipX, slotId),
  };
}

/**
 * 업로드 삭제.
 *
 * 업로드는 owner bucket에만 들어 있다. 말풍선 공유 풀에서는 지금 보고 있는 슬롯과 owner가 다를 수 있으므로
 * bucket은 owner, 선택 해제는 요청한 슬롯 기준으로 처리한다.
 */
export function removeUploadFromDraft(
  state: ThemeDraft,
  slotId: string,
  ownerSlotId: string,
  uploadId: string,
  fallbackCandidateId: string | undefined,
): ThemeDraft {
  const nextEntries = (state.uploads[ownerSlotId] ?? []).filter((entry) => entry.id !== uploadId);
  const uploads = { ...state.uploads };
  if (nextEntries.length > 0) uploads[ownerSlotId] = nextEntries;
  else delete uploads[ownerSlotId];

  // 원격 ref도 같은 transition에서 끊는다. `uploads`에서만 지우면 다음 hydration이 ref를 기준으로 파일을 다시 채워
  // 삭제가 되돌아간다. 저장 직전에도 hydration이 돌기 때문에(`ensureSystemTemplateUploadsHydrated`) 화면에서
  // 지운 에셋이 그대로 저장된다. 두 번의 dispatch로 나누면 그 사이에 hydration이 끼어들 수 있어 한 번에 처리한다.
  const remoteUploadRefs = omitRemoteUploadRef(state.remoteUploadRefs, ownerSlotId, uploadId);

  const sourceChanged = state.candidateSelections[slotId] === uploadId;
  if (!sourceChanged) return { ...state, uploads, remoteUploadRefs };

  // geometry/legacy edit 값은 삭제한 source의 픽셀 좌표다. fallback 이미지에 재사용하지 않고 한 transition에서
  // 함께 비운다. flip도 "지금 선택한 그림을 뒤집는다"는 뜻이므로 그림이 바뀌면 함께 사라져야 한다.
  return clearBubbleEditsInDraft({
    ...state,
    uploads,
    remoteUploadRefs,
    candidateSelections: { ...state.candidateSelections, [slotId]: fallbackCandidateId },
  }, slotId);
}

/** 말풍선 후보를 고르고(좌표 복원), 아니면 일반 선택을 기록한다. */
function selectImageCandidate(draft: ThemeDraft, slot: ThemeAssetSlot, candidateId: string): ThemeDraft {
  if (isBubbleImageRole(slot.role)) return selectBubbleCandidateInDraft(draft, slot.id, slot.role, candidateId);
  return { ...draft, candidateSelections: { ...draft.candidateSelections, [slot.id]: candidateId } };
}

function appendUpload(draft: ThemeDraft, slotId: string, entry: SlotUploadEntry): ThemeDraft {
  return { ...draft, uploads: { ...draft.uploads, [slotId]: [...(draft.uploads[slotId] ?? []), entry] } };
}

function omitSelection(draft: ThemeDraft, slotId: string): ThemeDraft {
  return { ...draft, candidateSelections: omitSlotValue(draft.candidateSelections, slotId) };
}

function omitColor(draft: ThemeDraft, slotId: string): ThemeDraft {
  return { ...draft, colors: omitSlotValue(draft.colors, slotId) };
}

function unchanged(draft: ThemeDraft): DraftCommandResult {
  return { draft, touchedRoles: [], effects: [] };
}

function withTouched(draft: ThemeDraft, roles: ThemeResourceRole[], effects: DraftCommandEffect[] = []): DraftCommandResult {
  let next = draft;
  for (const role of roles) next = markUserRoleInDraft(next, role);
  return { draft: next, touchedRoles: roles, effects };
}

/**
 * 메인 배경 이미지가 바뀌면 AI 배색 재료(`colorSeeds`)를 버린다. 그 색들은 이전 배경에 맞춘 것이라, 남기면 새 배경에서
 * 강조색·글자색·잠금 바탕이 이전 테마를 계속 따른다. 버리면 자동 색은 수동 테마처럼 새 이미지에서 다시 계산된다.
 *
 * 키는 지우지 않고 `undefined`로 남긴다. 정본으로 올릴 때(`liftMeta`) "비웠다"와 "원래 없던 필드"를 구분하기 위해서다.
 */
function dropSeedsOfReplacedBackground(before: ThemeDraft, after: ThemeDraft, slots: ThemeAssetSlot[]): ThemeDraft {
  const background = slots.find((slot) => slot.role === "main_background");
  if (!after.colorSeeds || !background || before.candidateSelections[background.id] === after.candidateSelections[background.id]) return after;
  return { ...after, colorSeeds: undefined };
}

/** 초안에 명령 하나를 적용한다(`applyCommand`). 메인 배경이 바뀌면 AI 배색 재료도 함께 비운다. */
export function applyDraftCommand(draft: ThemeDraft, command: DraftCommand, ctx: DraftCommandContext): DraftCommandResult {
  const result = applyCommand(draft, command, ctx);
  // 기본 선택을 채우는 명령은 사용자가 배경을 바꾼 것이 아니다.
  if (command.type === "reset-selections-for-template") return result;
  const next = dropSeedsOfReplacedBackground(draft, result.draft, ctx.slots);
  return next === result.draft ? result : { ...result, draft: next };
}

/**
 * 초안에 명령 하나를 적용한다. 입력 `draft`는 바꾸지 않는다.
 *
 * 대상 슬롯이나 role을 `ctx.slots`에서 찾지 못하면 초안을 그대로 돌려준다(예전 핸들러도 슬롯 객체가 없으면 호출되지 않았다).
 */
function applyCommand(draft: ThemeDraft, command: DraftCommand, ctx: DraftCommandContext): DraftCommandResult {
  const findSlot = (slotId: string) => ctx.slots.find((slot) => slot.id === slotId);

  // A base selection is also the initial value, so release the old selection at
  // the moment the user chooses an icon. Keep uploaded files available for undo.
  if ((command.type === "add-upload" || command.type === "apply-admin-asset" || command.type === "select-candidate")
    && findSlot(command.slotId)?.role === "theme_icon") {
    const old = getLegacyLauncherBackground(draft.uploads, draft.candidateSelections, ctx.slots);
    if (old) {
      const base = getDefaultSelectedCandidate(old, ctx.templateId, ctx.template);
      draft = { ...draft, candidateSelections: { ...draft.candidateSelections, [old.id]: base?.id } };
    }
  }

  switch (command.type) {
    case "add-upload": {
      const slot = findSlot(command.slotId);
      if (!slot) return unchanged(draft);
      let next = appendUpload(draft, slot.id, command.entry);
      next = { ...next, remoteUploadRefs: omitRemoteUploadRefsForSlot(next.remoteUploadRefs, slot.id) };
      // 이전 말풍선 좌표는 해당 업로드에 보관하고 새 그림에는 적용하지 않는다.
      if (isBubbleImageRole(slot.role)) {
        next = selectBubbleCandidateInDraft(next, slot.id, slot.role, command.entry.id);
      } else {
        if (command.clearStaleBubbleEdits) next = clearBubbleEditsInDraft(next, slot.id);
        next = { ...next, candidateSelections: { ...next.candidateSelections, [slot.id]: command.entry.id } };
      }
      return withTouched(next, [slot.role], isBackgroundNoticeRole(slot.role) ? ["background-source-changed"] : []);
    }

    case "select-candidate": {
      const slot = findSlot(command.slotId);
      if (!slot) return unchanged(draft);
      const candidateChanged = draft.candidateSelections[slot.id] !== command.candidateId;
      const wasAuto = slot.kind === "color" && isSlotColorLinked(slot, draft.colors, draft.candidateSelections, ctx.templateId, ctx.template, ctx.slots);
      const effects: DraftCommandEffect[] = [];
      let next = selectImageCandidate(draft, slot, command.candidateId);
      if (candidateChanged && isBackgroundNoticeRole(slot.role)) effects.push("background-source-changed");
      if (slot.kind === "color") {
        next = omitColor(next, slot.id);
        if (wasAuto && !isSlotColorLinked(slot, next.colors, next.candidateSelections, ctx.templateId, ctx.template, ctx.slots)) effects.push("color-unlinked-from-auto");
      } else if (candidateChanged) {
        // 말풍선은 업로드별 좌표를 복원하고 그 외 이미지는 이전 편집값을 지운다.
        if (!isBubbleImageRole(slot.role)) next = clearBubbleEditsInDraft(next, slot.id);
        effects.push("bubble-source-changed");
      }
      return withTouched(next, [slot.role], effects);
    }

    case "apply-admin-asset": {
      const slot = findSlot(command.slotId);
      if (!slot) return unchanged(draft);
      const { entry } = command;
      // 이미 편집한 항목은 손대지 않는다. `entry.file`이 편집이 구워진 바이트라 신선한 원본으로 갈아끼우면
      // 사용자의 크롭·반전이 조용히 사라진다. catalog ref를 붙일 이유도 없다 — export는 `!selectedUpload.imageEdit`일
      // 때만 catalog를 쓰므로 편집본은 어차피 File로 나간다.
      const entries = draft.uploads[slot.id] ?? [];
      const nextEntries = entries.some((existing) => existing.id === entry.id)
        ? entries.map((existing) => (existing.id === entry.id && !existing.imageEdit ? entry : existing))
        : [...entries, entry];
      let next: ThemeDraft = { ...draft, uploads: { ...draft.uploads, [slot.id]: nextEntries } };
      next = { ...next, remoteUploadRefs: omitRemoteUploadRefsForSlot(next.remoteUploadRefs, slot.id) };
      if (isBubbleImageRole(slot.role)) next = selectBubbleCandidateInDraft(next, slot.id, slot.role, entry.id);
      const bubble = command.bubble;
      if (bubble) {
        const geometry = { ...next.bubbleGeometry };
        if (bubble.geometry) geometry[slot.id] = bubble.geometry;
        else delete geometry[slot.id];
        next = {
          ...next,
          bubbleGeometry: geometry,
          // 관리자 에셋은 자체 조정값을 들고 온다. 이전 그림의 반전을 남기면 그 조정값과 어긋난다.
          bubbleFlipX: omitSlotValue(next.bubbleFlipX, slot.id),
          ...(bubble.markers ? { bubbleMarkers: { ...next.bubbleMarkers, [slot.id]: bubble.markers } } : {}),
          ...(bubble.insets ? { bubbleInsets: { ...next.bubbleInsets, [slot.id]: bubble.insets } } : {}),
          ...(bubble.stretch ? { bubbleStretch: { ...next.bubbleStretch, [slot.id]: bubble.stretch } } : {}),
        };
      }
      if (!isBubbleImageRole(slot.role)) next = { ...next, candidateSelections: { ...next.candidateSelections, [slot.id]: entry.id } };
      return withTouched(next, [slot.role], isBackgroundNoticeRole(slot.role) ? ["background-source-changed"] : []);
    }

    case "remove-upload": {
      const slot = findSlot(command.slotId);
      if (!slot) return unchanged(draft);
      const fallbackCandidateId = getInitialSlotCandidateSelections([slot], ctx.templateId, ctx.template)[slot.id];
      const next = removeUploadFromDraft(draft, slot.id, command.ownerSlotId, command.uploadId, fallbackCandidateId);
      const sourceChanged = draft.candidateSelections[slot.id] === command.uploadId;
      return sourceChanged ? withTouched(next, [slot.role], ["bubble-source-changed"]) : { draft: next, touchedRoles: [], effects: [] };
    }

    case "copy-bubble-to-pair": {
      const source = findSlot(command.sourceSlotId);
      const target = findSlot(command.targetSlotId);
      if (!source || !target) return unchanged(draft);
      const { plan } = command;
      let next = draft;
      // 말풍선 슬롯은 업로드를 공유하므로 reference는 target bucket에 사본을 만들지 않는다. 같은 업로드 ID를 target의
      // 선택으로 기록하는 것이 곧 "같은 말풍선"이다. 추천(admin) 에셋만 peer 공유에서 제외되므로 duplicate로 넣는다.
      if (plan.kind === "duplicate") next = appendUpload(next, target.id, plan.entry);
      else if (plan.kind === "fetched-upload") next = appendUpload(next, target.id, plan.entry);
      const candidateId = plan.kind === "existing-candidate" ? plan.candidateId : plan.kind === "fetched-upload" ? plan.entry.id : plan.uploadId;
      next = selectBubbleCandidateInDraft(next, target.id, target.role, candidateId);
      next = {
        ...next,
        bubbleMarkers: copySlotValue(next.bubbleMarkers, source.id, target.id),
        bubbleInsets: copySlotValue(next.bubbleInsets, source.id, target.id),
        bubbleStretch: copySlotValue(next.bubbleStretch, source.id, target.id),
        bubbleGeometry: copySlotValue(next.bubbleGeometry, source.id, target.id),
        bubbleFlipX: copySlotValue(next.bubbleFlipX, source.id, target.id),
      };
      return withTouched(next, [target.role]);
    }

    case "set-color": {
      const slot = findSlot(command.slotId);
      if (!slot) return unchanged(draft);
      const wasAuto = isSlotColorLinked(slot, draft.colors, draft.candidateSelections, ctx.templateId, ctx.template, ctx.slots);
      let next: ThemeDraft = { ...draft, colors: { ...draft.colors, [slot.id]: command.value } };
      if (isManagedColorSelection(next.candidateSelections[slot.id])) {
        next = { ...next, candidateSelections: { ...next.candidateSelections, [slot.id]: getSelectedCandidate(slot, {}, ctx.templateId, ctx.template)?.id } };
      }
      return withTouched(next, [slot.role], wasAuto ? ["color-unlinked-from-auto"] : []);
    }

    case "unlink-color": {
      const slot = findSlot(command.slotId);
      if (!slot) return unchanged(draft);
      return withTouched(omitSelection(omitColor(draft, slot.id), slot.id), [slot.role]);
    }

    case "apply-auto-colors": {
      const slots = Object.keys(command.values).map(findSlot).filter((slot): slot is ThemeAssetSlot => Boolean(slot));
      if (slots.length === 0) return unchanged(draft);
      const colors = { ...draft.colors };
      const candidateSelections = { ...draft.candidateSelections };
      for (const slot of slots) {
        colors[slot.id] = command.values[slot.id];
        candidateSelections[slot.id] = autoMainPaletteCandidateId;
      }
      return withTouched({ ...draft, colors, candidateSelections }, slots.map((slot) => slot.role));
    }

    case "apply-theme-tone": {
      const picked = findSlot(command.slotId);
      if (!picked) return unchanged(draft);
      const { draft: withPicked } = applyDraftCommand(draft, { type: "set-color", slotId: picked.id, value: command.value }, ctx);
      const slots = Object.keys(command.values).filter((slotId) => slotId !== picked.id).map(findSlot).filter((slot): slot is ThemeAssetSlot => Boolean(slot));
      const colors = { ...withPicked.colors };
      const candidateSelections = { ...withPicked.candidateSelections };
      for (const slot of slots) {
        colors[slot.id] = command.values[slot.id];
        candidateSelections[slot.id] = autoToneCandidateId;
      }
      return withTouched({ ...withPicked, colors, candidateSelections }, [picked, ...slots].map((slot) => slot.role));
    }

    case "apply-local-variant": {
      const changed = Object.keys(command.values).map(findSlot).filter((slot): slot is ThemeAssetSlot => Boolean(slot))
        .filter((slot) => !(isCanonicalRole(slot.role) && draft.setBy?.[resolveRoleAlias(slot.role).canonical] === "operator"));
      const colors = { ...draft.colors };
      const candidateSelections = { ...draft.candidateSelections };
      for (const slot of changed) {
        colors[slot.id] = command.values[slot.id];
        candidateSelections[slot.id] = autoToneCandidateId;
      }
      // 앱이 고른 색이므로 `setBy`를 "operator"로 올리지 않는다. 다음 시안이 다시 바꿀 수 있어야 한다.
      const next = { ...draft, colors, candidateSelections, ...(command.themeMode ? { themeMode: command.themeMode } : {}), ...(command.colorSeeds ? { colorSeeds: command.colorSeeds } : {}) };
      return { draft: next, touchedRoles: [], effects: [] };
    }

    case "set-bubble-edit": {
      const slot = findSlot(command.slotId);
      if (!slot) return unchanged(draft);
      const { edit } = command;
      let next = draft;
      const effects: DraftCommandEffect[] = [];
      if (edit.geometry !== undefined) {
        const legacyCleared = {
          bubbleMarkers: omitSlotValue(next.bubbleMarkers, slot.id),
          bubbleInsets: omitSlotValue(next.bubbleInsets, slot.id),
          bubbleStretch: omitSlotValue(next.bubbleStretch, slot.id),
        };
        next = {
          ...next,
          ...legacyCleared,
          bubbleGeometry: edit.geometry === null
            ? omitSlotValue(next.bubbleGeometry, slot.id)
            : { ...next.bubbleGeometry, [slot.id]: edit.geometry },
        };
        effects.push("bubble-source-changed");
      }
      if (edit.flipX !== undefined) {
        next = { ...next, bubbleFlipX: edit.flipX ? { ...next.bubbleFlipX, [slot.id]: true } : omitSlotValue(next.bubbleFlipX, slot.id) };
      }
      return withTouched(next, [slot.role], effects);
    }

    case "clear-bubble-edits":
      return { draft: clearBubbleEditsInDraft(draft, command.slotId), touchedRoles: [], effects: [] };

    case "apply-bubble-design": {
      const slot = findSlot(command.slotId);
      if (!slot) return unchanged(draft);
      const next = applyBubbleDesignToDraft(draft, slot, ctx.slots, command.result, command.decorationFiles, ctx.now);
      // Only an explicit full-builder apply replaces the side's color override.
      // The shared rendering helper also serves AI composition and recoloring.
      if (next.bubbleBodyStyle?.[command.result.spec.side]) {
        const bodyStyle = { ...next.bubbleBodyStyle };
        delete bodyStyle[command.result.spec.side];
        next.bubbleBodyStyle = Object.keys(bodyStyle).length ? bodyStyle : undefined;
      }
      const roles: ThemeResourceRole[] = [slot.role];
      if (command.result.spec.design.syncTextColorOnApply) roles.push(command.result.spec.side === "me" ? "chat_bubble_me_color" : "chat_bubble_you_color");
      return withTouched(next, roles);
    }

    case "reset-selections-for-template":
      return { draft: { ...draft, candidateSelections: getInitialSlotCandidateSelections(ctx.slots, ctx.templateId, ctx.template) }, touchedRoles: [], effects: [] };
  }
}
