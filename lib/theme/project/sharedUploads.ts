import { getUploadAssetKind } from "@/lib/theme/assetKind";
import { type ThemeAssetSlot } from "@/lib/theme/templates";
import type { ThemeResourceRole } from "@/lib/theme/types";
import { isImageSlotDisabled } from "./candidates";
import type { CatalogUploadRef, SlotCandidateSelections, SlotUploadEntry, SlotUploads } from "./stateTypes";

/** File이 있든 catalog 참조뿐이든 같은 이름을 준다. */
export function uploadEntryFileName(entry: SlotUploadEntry): string | undefined {
  return entry.file?.name ?? entry.catalog?.fileName;
}

/**
 * 이 항목을 화면에 그릴 수 있는가.
 *
 * 타일과 미리보기는 `file`(blob) 아니면 `catalog.previewUrl`(R2/서명 URL)에서 그린다. 둘 다
 * 없으면 참조는 멀쩡해서 **내보내기는 정확히 동작하지만** 화면에는 아무것도 안 나온다.
 *
 * 이 상태는 저장·복원을 거치면 실제로 생긴다. `previewUrl`은 만료되므로 저장하지 않는데
 * (`stripVolatileUploadFields`), 복원된 항목은 id가 있어서 재수화 대상으로 잡히지 않기
 * 때문이다. 그래서 "그릴 수 있는가"를 별도로 묻는 자리가 필요하다.
 */
export function canRenderUploadEntry(entry: SlotUploadEntry): boolean {
  return Boolean(entry.file || entry.catalog?.previewUrl);
}

/**
 * 저장소에 넣기 전에 수명이 짧은 값을 떼어 낸다.
 *
 * `previewUrl`은 추천 API가 준 **10분짜리 Supabase 서명 URL**이다(`createSignedUrls(..., 60*10)`).
 * 이 값을 IndexedDB에 넣으면 다음 세션에서 이미 만료된 주소를 `<img>`에 넘겨 슬롯이 조용히
 * 빈다. 시스템 템플릿 경로는 같은 이유로 서명 URL을 JSON에 저장하지 않는다 — 사용자 템플릿·
 * 자동 저장·복구 draft도 같은 규칙을 따른다.
 *
 * `legacyStoragePath`는 만료되지 않는 경로 문자열이라 그대로 남긴다. 다시 열 때 필요한 순간에
 * 이 경로로 서명을 새로 받는다.
 */
export function stripVolatileUploadFields(uploads: SlotUploads): SlotUploads {
  let changed = false;
  const next: SlotUploads = {};

  for (const [slotId, entries] of Object.entries(uploads)) {
    if (!entries?.length) {
      next[slotId] = entries;
      continue;
    }
    next[slotId] = entries.map((entry) => {
      if (!entry.catalog?.previewUrl) return entry;
      changed = true;
      return { ...entry, catalog: durableCatalogRef(entry.catalog) };
    });
  }

  return changed ? next : uploads;
}

/** 만료되는 필드를 뺀 catalog 참조. 필드를 추가하면 여기에도 실어야 저장에서 살아남는다. */
function durableCatalogRef(catalog: CatalogUploadRef): CatalogUploadRef {
  return {
    selection: catalog.selection,
    fileName: catalog.fileName,
    mimeType: catalog.mimeType,
    size: catalog.size,
    sourceScale: catalog.sourceScale,
    width: catalog.width,
    height: catalog.height,
    pngSignatureVerified: catalog.pngSignatureVerified,
    ...(catalog.legacyStoragePath ? { legacyStoragePath: catalog.legacyStoragePath } : {}),
  };
}

/**
 * 브라우저에서 바이트가 반드시 필요한 경로에서 File을 꺼낸다.
 *
 * catalog 참조만 있는 항목이 여기 도달하면 **던진다.** 조용히 템플릿 기본값으로 떨어지면
 * 사용자가 고른 것과 다른 그림이 결과물에 들어가고, 내보내기가 끝난 뒤에야 발견된다.
 * 실패를 눈에 보이게 만드는 편이 낫다.
 *
 * catalog 참조를 바이트 없이 처리하는 경로는 export manifest 참조(계획 §9.2)다. 변환이 필요한
 * 경우에는 각 플랫폼 export가 `legacyStoragePath`를 통해서만 지연 수화한다.
 */
export class UploadSourceUnavailableError extends Error {
  readonly reason = "preparation_failed" as const;

  constructor(readonly detail: string) {
    // `message`는 화면에 그대로 표시된다. 내부 식별자를 담으면 사용자에게 의미 없는 UUID가
    // 노출되므로, 진단 정보는 `detail`에만 두고 콘솔 로그로 흘린다.
    super("이 이미지의 원본을 불러오지 못했습니다. 이미지를 다시 선택하거나 직접 업로드해 주세요.");
    this.name = "UploadSourceUnavailableError";
  }
}

export function requireUploadFile(entry: SlotUploadEntry, context: string): File {
  if (entry.file) return entry.file;
  throw new UploadSourceUnavailableError(
    `${context}: 업로드 ${entry.id}에 로컬 파일이 없습니다. catalog 참조(${entry.catalog?.selection.assetId ?? "?"})는 이 경로에서 아직 처리할 수 없습니다.`,
  );
}

export function getSlotUploadEntries(slot: ThemeAssetSlot | undefined, uploads: SlotUploads) {
  if (!slot) return [];
  return uploads[slot.id] ?? [];
}

/**
 * 업로드를 공유하는 말풍선 role과 그 **고정 순서**.
 *
 * 순서는 계약이다. 같은 upload ID가 여러 bucket에 있을 때 어느 것을 owner로 볼지, 후보 목록에
 * 어떤 차례로 나타날지가 이 배열로 결정된다.
 *
 * iOS의 `bubble_*_selected` 4개는 이번 범위 밖이다(계획 문서 2-D). 슬롯을 찾을 때
 * `group === "bubbles"` 같은 조건으로 넓히지 말고 이 상수만 쓴다 — 조건으로 넓히면 선택 변형이
 * 의도치 않게 딸려 들어와 플랫폼마다 peer 수가 달라진다.
 */
export const sharedBubbleUploadRoles: readonly ThemeResourceRole[] = ["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"];

export type UserUploadShareGroup = "background" | "tab-icon" | "bubble";

const sharedBackgroundUploadRoles: readonly ThemeResourceRole[] = ["main_background", "chat_background", "passcode_background"];

/**
 * 관리자와 사용자 업로드는 같은 asset kind 어휘를 쓰되, 공유 가능성까지 kind 하나로 판단하지 않는다.
 * 관리용 kind에는 스플래시·일반 배경·탭 바 9-patch처럼 크기와 출력 방식이 다른 슬롯도 함께
 * 들어간다. 사용자가 자주 재사용하는 전체 화면 배경·탭 아이콘·기본 말풍선만 좁은 공유 그룹으로
 * 열어 잘못된 내보내기를 막는다.
 */
export function getUserUploadShareGroup(slot: ThemeAssetSlot | undefined): UserUploadShareGroup | undefined {
  if (!slot || !getUploadAssetKind(slot)) return undefined;
  if (sharedBackgroundUploadRoles.includes(slot.role)) return "background";
  if (slot.role.startsWith("tab_icon_")) return "tab-icon";
  if (sharedBubbleUploadRoles.includes(slot.role)) return "bubble";
  return undefined;
}

/**
 * 업로드를 공유하는 같은 플랫폼의 다른 슬롯.
 *
 * 관리자/사용자 분류는 같은 kind를 쓰지만, 실제 공유는 호환성이 확인된 세 그룹으로 제한한다.
 * 그룹이 없는 슬롯과 색상 슬롯은 항상 비어 있다.
 *
 * 순서는 계약이다. 같은 upload ID가 여러 bucket에 있을 때 어느 것을 owner로 볼지, 후보 목록에
 * 어떤 차례로 나타날지가 이 순서로 결정된다. 말풍선과 배경은 아래 배열 순서를, 탭 아이콘은
 * manifest 순서를 따른다. 둘 다 결정적이다.
 */
export function getSharedUploadPeers(slot: ThemeAssetSlot | undefined, allSlots: ThemeAssetSlot[]): ThemeAssetSlot[] {
  if (!slot) return [];
  const group = getUserUploadShareGroup(slot);
  if (!group) return [];

  const orderedRoles = group === "bubble"
    ? sharedBubbleUploadRoles
    : group === "background"
      ? sharedBackgroundUploadRoles
      : undefined;
  if (orderedRoles) {
    return orderedRoles
      .map((role) => allSlots.find((candidate) => candidate.role === role && candidate.platform === slot.platform))
      .filter((peer): peer is ThemeAssetSlot => Boolean(peer) && peer!.id !== slot.id);
  }

  return allSlots.filter((candidate) => (
    candidate.id !== slot.id
    && candidate.platform === slot.platform
    && getUserUploadShareGroup(candidate) === group
  ));
}

/**
 * 업로드 하나와 그 업로드가 실제로 들어 있는 bucket.
 *
 * 저장 구조(`SlotUploads`)는 슬롯별 bucket을 그대로 유지하고 **읽을 때만** 공유한다. 그래서
 * 삭제·라벨·미리보기 URL 해석은 "지금 보고 있는 슬롯"이 아니라 owner를 알아야 한다.
 */
export type ResolvedSlotUpload = { ownerSlotId: string; entry: SlotUploadEntry };

export type ResolvedSharedSlotEntry<T> = { ownerSlotId: string; entry: T };

/**
 * 슬롯의 선택 ID를 자기 bucket과 공유 말풍선 peer bucket에서 찾는다.
 *
 * 로컬 `SlotUploads`뿐 아니라 파일이 hydrate되기 전의 원격 ref도 같은 owner 규칙으로
 * 해석해야 하므로 entry의 최소 계약인 `id`만 요구한다. 자기 bucket을 항상 먼저 보고,
 * peer는 `getSharedUploadPeers`의 고정 순서를 따른다.
 */
export function getSelectedSharedSlotEntry<T extends { id: string }>(
  slot: ThemeAssetSlot | undefined,
  entriesBySlot: Record<string, T[] | undefined>,
  selections: SlotCandidateSelections,
  allSlots: ThemeAssetSlot[],
  canUsePeerEntry: (entry: T) => boolean = () => true,
): ResolvedSharedSlotEntry<T> | undefined {
  if (!slot || isImageSlotDisabled(slot, selections)) return undefined;
  const selectedId = selections[slot.id];
  if (!selectedId) return undefined;

  const ownerSlots = [slot, ...getSharedUploadPeers(slot, allSlots)];
  for (const ownerSlot of ownerSlots) {
    const entry = (entriesBySlot[ownerSlot.id] ?? []).find((candidate) => (
      candidate.id === selectedId && (ownerSlot.id === slot.id || canUsePeerEntry(candidate))
    ));
    if (entry) return { ownerSlotId: ownerSlot.id, entry };
  }
  return undefined;
}

/**
 * 슬롯이 고를 수 있는 업로드 전체. 말풍선이면 같은 플랫폼 peer의 업로드까지 포함한다.
 *
 * - 자기 bucket이 항상 먼저다.
 * - peer에서는 `source: "admin"` entry를 제외한다. admin ID는 여러 bucket에 중복될 수 있어
 *   owner가 모호하고 슬롯별 조정값도 다를 수 있다.
 * - 같은 ID가 여러 bucket에 있으면 자기 bucket 우선, 그다음 고정 순서의 첫 entry를 쓴다.
 */
export function getSharedSlotUploadEntries(
  slot: ThemeAssetSlot | undefined,
  uploads: SlotUploads,
  allSlots: ThemeAssetSlot[],
): ResolvedSlotUpload[] {
  if (!slot) return [];
  const own = (uploads[slot.id] ?? []).map((entry) => ({ ownerSlotId: slot.id, entry }));
  const peers = getSharedUploadPeers(slot, allSlots);
  if (peers.length === 0) return own;

  const seen = new Set(own.map((resolved) => resolved.entry.id));
  const shared: ResolvedSlotUpload[] = [];
  for (const peer of peers) {
    for (const entry of uploads[peer.id] ?? []) {
      if ((entry.source ?? "user") === "admin") continue;
      if (seen.has(entry.id)) continue;
      seen.add(entry.id);
      shared.push({ ownerSlotId: peer.id, entry });
    }
  }
  return [...own, ...shared];
}

/** 선택된 업로드와 그 owner bucket. 공유 풀을 읽는 canonical 경계다. */
export function getSelectedUploadRef(
  slot: ThemeAssetSlot | undefined,
  uploads: SlotUploads,
  selections: SlotCandidateSelections,
  allSlots: ThemeAssetSlot[],
): ResolvedSlotUpload | undefined {
  return getSelectedSharedSlotEntry(
    slot,
    uploads,
    selections,
    allSlots,
    (entry) => (entry.source ?? "user") !== "admin",
  );
}

/**
 * 공유 풀의 업로드 하나를 다른 슬롯의 선택으로 넘길 때 필요한 작업.
 *
 * - `reference`: target이 선택 ID만 기록하면 owner bucket에서 그대로 읽힌다. 사본을 만들면
 *   원본과 별개 항목이 되어 저장·내보내기에서 두 번 취급되고, 한쪽만 지워도 다른 쪽이 남는다.
 * - `duplicate`: target이 owner bucket을 읽을 수 없으므로 target bucket에 entry가 있어야 한다.
 *   `source: "admin"` entry가 여기 해당한다 — `getSelectedUploadRef`가 peer bucket의 admin entry를
 *   제외하기 때문이다. ID만 기록하면 선택이 해석되지 않아 미리보기와 내보내기가 조용히 기본
 *   이미지로 되돌아간다.
 *
 * 판정은 canonical reader에게 그대로 물어서 얻는다. 공유 필터 규칙을 여기에 다시 쓰면 한쪽만
 * 바뀌었을 때 계획과 해석이 어긋난다.
 */
export type SharedUploadCopyPlan =
  | { kind: "reference"; uploadId: string }
  | { kind: "duplicate"; uploadId: string; entry: SlotUploadEntry };

export function planSharedUploadCopy(
  sourceSlot: ThemeAssetSlot | undefined,
  targetSlot: ThemeAssetSlot | undefined,
  uploads: SlotUploads,
  selections: SlotCandidateSelections,
  allSlots: ThemeAssetSlot[],
): SharedUploadCopyPlan | undefined {
  if (!targetSlot) return undefined;
  const selected = getSelectedUploadRef(sourceSlot, uploads, selections, allSlots);
  if (!selected) return undefined;

  const uploadId = selected.entry.id;
  const resolvedForTarget = getSelectedUploadRef(
    targetSlot,
    uploads,
    { ...selections, [targetSlot.id]: uploadId },
    allSlots,
  );
  return resolvedForTarget
    ? { kind: "reference", uploadId }
    : { kind: "duplicate", uploadId, entry: selected.entry };
}

/** 공유 풀 안에서 이 업로드를 현재 선택으로 쓰고 있는 슬롯들. */
export function findUploadReferenceSlots(
  uploadId: string,
  ownerSlotId: string,
  selections: SlotCandidateSelections,
  allSlots: ThemeAssetSlot[],
): ThemeAssetSlot[] {
  const owner = allSlots.find((slot) => slot.id === ownerSlotId);
  if (!owner) return [];
  return [owner, ...getSharedUploadPeers(owner, allSlots)].filter((slot) => selections[slot.id] === uploadId);
}

export type UploadRemovalPlan =
  | { kind: "blocked"; blockingSlots: ThemeAssetSlot[] }
  | { kind: "remove"; ownerSlotId: string };

/**
 * 공유 업로드 삭제 판정.
 *
 * 업로드는 owner bucket에 하나만 있으므로, 지우면 그것을 고른 **모든** 슬롯이 선택을 잃는다.
 * 요청한 슬롯 말고 다른 슬롯이 쓰고 있으면 지우지 않고 어디서 쓰는지 알려 준다. 암묵적 연쇄
 * 삭제나 기본값 복원은 사용자가 손대지 않은 슬롯의 선택을 조용히 되돌리는 일이 된다.
 */
export function planUploadRemoval(
  uploadId: string,
  ownerSlotId: string,
  requestingSlotId: string,
  selections: SlotCandidateSelections,
  allSlots: ThemeAssetSlot[],
): UploadRemovalPlan {
  const blockingSlots = findUploadReferenceSlots(uploadId, ownerSlotId, selections, allSlots)
    .filter((slot) => slot.id !== requestingSlotId);
  if (blockingSlots.length > 0) return { kind: "blocked", blockingSlots };
  return { kind: "remove", ownerSlotId };
}

/**
 * `allSlots`는 필수다. 빈 배열을 넘기면 공유가 꺼져 peer bucket의 선택을 못 찾고, 호출부는
 * "업로드가 없다"고 판단해 조용히 기본 이미지로 되돌아간다. 타입으로 강제해 그 실수를 막는다.
 */
export function getSelectedUpload(
  slot: ThemeAssetSlot | undefined,
  uploads: SlotUploads,
  selections: SlotCandidateSelections,
  allSlots: ThemeAssetSlot[],
) {
  return getSelectedUploadRef(slot, uploads, selections, allSlots)?.entry;
}
