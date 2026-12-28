import { themeDatabaseStores, withThemeDatabaseStore } from "@/lib/theme/localDatabase";
import { resolveRoleAlias } from "@/lib/theme/role/aliases";
import { isRoleDraftReadEnabled, isRoleDraftShape } from "@/lib/theme/role/persistence";
import type { RoleDraft } from "@/lib/theme/role/projection";
import { createEmptyRoleDraft } from "@/lib/theme/role/projection";
import { rolesVisibleOn, type CanonicalRole } from "@/lib/theme/role/registry";

/**
 * `roleDraft` 보조 레코드 (role 모델 S2).
 *
 * 구버전 앱은 자동 저장·복구 초안·내 템플릿 레코드를 통째로 다시 쓴다(알려진 한계, `persistence.ts` 머리말). 그러면 레코드 안의 `roleDraft`가 사라져
 * 반대 플랫폼 전용 role 값이 소실된다. 그래서 `roleDraft`를 한 벌 더, **구버전이 모르는 키 접두**(`role-draft-side:`)의 별도 레코드로 둔다.
 *
 * 저장 위치: 기존 `editor-autosave-drafts` store(같은 DB·같은 version, 스키마 변경 없음). 구버전은 이 store를 `editor-autosave:<mode>` 키로
 * `get`/`put`/`delete`만 하고 `getAll`·커서로 훑지 않으므로 접두 키를 보지도 건드리지도 않는다. 새 object store를 만들면 DB version을 올려야 하고
 * (다른 탭이 연결을 붙잡으면 업그레이드가 막혀 **이후의 모든 열기가 대기**한다), 내 템플릿 store에 두면 구버전의 `getAll` 목록에 유령 템플릿이 생기므로 택하지 않았다.
 * 구버전의 "모든 로컬 사용자 데이터 삭제"(store `clear`)는 이 레코드도 함께 지운다. 이 store에는 **접두 키가 아닌 것만 `getAll`로 훑는 코드를 새로 넣지 않는다**(`AGENTS.md`).
 *
 * 규칙(요약, 근거는 각 함수 주석)
 * - 본 레코드는 지금과 **완전히 같게** 쓴다(`roleDraft`·`mirrorSig` 포함). 보조 레코드는 그 **뒤에** 따로, 실패해도 삼키는 추가 쓰기다. 그래서 용량 초과·IndexedDB 오류가
 *   보조 쪽에서 나도 본 레코드의 성공·실패·예외 모양은 달라지지 않는다.
 * - 쓰기와 읽기는 읽기 플래그(`NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED=1`)가 켜졌을 때만 한다. 꺼져 있으면 만들지도 읽지도 않는다.
 *   **삭제는 플래그와 무관하게** 한다. 초기화·삭제가 숨겨진 값을 남기지 않아야 하기 때문이다(없는 키 삭제는 아무 일도 아니다).
 * - 본 레코드의 `roleDraft`가 쓸 수 있으면(스키마 2 + 모양 정상) 그것이 이긴다(기존 규칙 그대로). 보조 레코드는 본 레코드에 `roleDraft`가 없을 때(구버전이 덮어썼다)만
 *   `liftDraftFromPlatform(최상위, 활성 플랫폼, base = 보조)`의 base로 쓰인다 — 본 레코드 최상위 필드가 활성 플랫폼에서 이기고 보조의 숨겨진 role이 보존된다(기존 `merged`와 같은 연산).
 * - 보조 레코드는 **결속 값**(`binding`)이 본 레코드와 맞을 때만 쓴다. 본 레코드가 지워졌다 다시 만들어졌거나(구버전의 초기화 뒤 새 편집) 다른 작업으로 바뀌었는데
 *   옛 숨겨진 값이 되살아나면 안 된다. 본 레코드가 없으면 보조 레코드만으로는 아무것도 복원하지 않는다(고아).
 */

export type RoleDraftSideKind = "autosave" | "recovery" | "user-template";

/** 보조 레코드. `id`는 `role-draft-side:<kind>:<본 레코드 id>`. */
export type RoleDraftSideRecord = {
  id: string;
  /** 보조 레코드 스키마. 본 레코드의 `schema`(role 스키마)와 별개다. 모르는 값이면 읽지 않는다. */
  sideSchema: 1;
  kind: RoleDraftSideKind;
  ownerId: string;
  /** 본 레코드와의 결속 값. 같은 본 레코드 계보에서 안 바뀌는 값이다(`sideBinding*`). */
  binding: string;
  /** `toSideRoleDraft`로 줄인 `RoleDraft`. */
  roleDraft: RoleDraft;
  updatedAt: number;
};

const supportedSideSchema = 1;

const sideStoreName = themeDatabaseStores.editorAutosaveDrafts;
const sideKeyPrefix = "role-draft-side:";

export function sideRecordId(kind: RoleDraftSideKind, ownerId: string) {
  return `${sideKeyPrefix}${kind}:${ownerId}`;
}

async function getSideRaw(id: string) {
  return withThemeDatabaseStore<RoleDraftSideRecord | undefined>(sideStoreName, "readonly", (store) => store.get(id));
}

async function putSideRaw(record: RoleDraftSideRecord) {
  await withThemeDatabaseStore(sideStoreName, "readwrite", (store) => store.put(record));
}

async function deleteSideRaw(ids: readonly string[]) {
  for (const id of ids) await withThemeDatabaseStore<undefined>(sideStoreName, "readwrite", (store) => store.delete(id));
}

/**
 * 결속 값. 구버전이 레코드를 덮어써도 **유지되거나 구버전이 자기 값으로 다시 쓰는** 값만 쓴다.
 * - 자동 저장·내 템플릿: `createdAt` + 작업 식별 값. `createdAt`은 같은 레코드를 덮어쓸 때 유지되고 지웠다 다시 만들면 새 값이 된다.
 *   그러나 자동 저장은 같은 id의 레코드를 **다른 작업으로 교체해도** `createdAt`을 유지하므로(구버전도 같다) `createdAt`만으로는 작업 단위가 아니다.
 *   그래서 본 레코드의 `source`(`templateId`, 내 템플릿 id, 시스템 템플릿 id, bundle id)를 함께 묶는다. 구버전은 이 값을 자기 작업의 값으로 다시 쓰므로
 *   작업이 바뀌면 불일치가 된다. 내 템플릿은 레코드 id 자체가 작업 단위라(id는 시각 기반 `user-template:<ms>`) `createdAt`만 묶는다(`templateId`는 `normalizeThemeTemplateId`가 항상 같은 값을 돌려줘 가르는 값이 아니다).
 *   남는 한계: 같은 `templateId`로 시작한 서로 다른 작업을 구버전이 같은 레코드에 교체해 쓰면(식별 값이 같다) 구분하지 못한다.
 * - 복구 초안: 저장할 때마다 새로 만드는 `resume.token`(레코드 하나는 한 번 쓰고 소비한다).
 */
export const sideBinding = {
  /** `workParts`는 작업을 가르는 값들(없으면 빈 문자열). 값에 구분자가 들어 있어도 섞이지 않게 JSON으로 묶는다. */
  createdAt: (createdAt: number, workParts: readonly (string | null | undefined)[] = []) => `created:${createdAt}:${JSON.stringify(workParts.map((part) => part ?? ""))}`,
  resumeToken: (token: string) => `token:${token}`,
};

// ---------------------------------------------------------------------------
// 줄이기: 구버전이 최상위만 덮어쓸 때 최상위가 대신 채워 주지 못하는 값만 남긴다
// ---------------------------------------------------------------------------

type KeySets = { android: ReadonlySet<CanonicalRole>; ios: ReadonlySet<CanonicalRole>; androidKeys: ReadonlySet<string>; iosKeys: ReadonlySet<string> };
let keySets: KeySets | undefined;

function getKeySets(): KeySets {
  if (!keySets) {
    const android = rolesVisibleOn("android");
    const ios = rolesVisibleOn("ios");
    const keysOf = (roles: ReadonlySet<CanonicalRole>) => new Set([...roles].map((role) => resolveRoleAlias(role).canonical as string));
    keySets = { android, ios, androidKeys: keysOf(android), iosKeys: keysOf(ios) };
  }
  return keySets;
}

/**
 * 보조 레코드에 둘 `RoleDraft`. 두 플랫폼 모두에서 보이는 role은 구버전이 어느 플랫폼으로 덮어쓰든 최상위에 이미 들어 있고,
 * `liftDraftFromPlatform`은 활성 플랫폼에서 보이는 role을 `base`에서 **지우고** 최상위로 다시 채운다. 그러니 그런 값은 보조 레코드에 둘 필요가 없다.
 * 한쪽에서만 보이는 role(플랫폼 전용 role)과 `shadow`만 남긴다. `bubble.designs`·`decorationSources`는 lift가 최상위로 통째로 바꾸므로 비운다.
 * 결과는 `lift(최상위, 어느 플랫폼이든, base = 줄인 것)`과 `lift(최상위, 같은 플랫폼, base = 전체)`가 같도록 고정돼 있다(테스트).
 *
 * 업로드는 `File`을 그대로 들고 있어 이미지 바이트를 다시 한 벌 저장하게 되므로, 줄이는 쪽이 용량에 직접 이득이다.
 */
export function toSideRoleDraft(draft: RoleDraft): RoleDraft {
  const { android, ios, androidKeys, iosKeys } = getKeySets();
  // 섹션 제목 색은 두 플랫폼 role이지만, iOS 슬롯을 모르는 구버전이 iOS로 덮어쓰면 최상위에 남지 않으므로 함께 보관한다.
  const keyOnlyOnePlatform = (key: string) => key === "main_section_title_color" || !(androidKeys.has(key) && iosKeys.has(key));
  const roleOnlyOnePlatform = (role: string) => !(android.has(role as CanonicalRole) && ios.has(role as CanonicalRole));
  const pick = <T,>(source: Partial<Record<string, T>> | undefined, keep: (key: string) => boolean) => {
    const out: Partial<Record<string, T>> = {};
    for (const [key, value] of Object.entries(source ?? {})) if (value !== undefined && keep(key)) out[key] = value;
    return out;
  };

  const side = createEmptyRoleDraft();
  side.colors = pick(draft.colors, keyOnlyOnePlatform);
  side.selections = pick(draft.selections, keyOnlyOnePlatform);
  side.uploads = pick(draft.uploads, keyOnlyOnePlatform) as RoleDraft["uploads"];
  side.remoteUploadRefs = pick(draft.remoteUploadRefs, keyOnlyOnePlatform) as RoleDraft["remoteUploadRefs"];
  side.bubble.geometry = pick(draft.bubble.geometry, roleOnlyOnePlatform) as RoleDraft["bubble"]["geometry"];
  side.bubble.flipX = pick(draft.bubble.flipX, roleOnlyOnePlatform) as RoleDraft["bubble"]["flipX"];
  if (draft.bubble.legacy) {
    const legacy = pick(draft.bubble.legacy, roleOnlyOnePlatform) as NonNullable<RoleDraft["bubble"]["legacy"]>;
    if (Object.keys(legacy).length > 0) side.bubble.legacy = legacy;
  }
  if (draft.shadow && Object.keys(draft.shadow).length > 0) side.shadow = { ...draft.shadow };
  return side;
}

function isEmptySideRoleDraft(draft: RoleDraft) {
  return Object.keys(draft.colors).length === 0
    && Object.keys(draft.selections).length === 0
    && Object.keys(draft.uploads).length === 0
    && Object.keys(draft.remoteUploadRefs).length === 0
    && Object.keys(draft.bubble.geometry).length === 0
    && Object.keys(draft.bubble.flipX).length === 0
    && Object.keys(draft.bubble.legacy ?? {}).length === 0
    && Object.keys(draft.shadow ?? {}).length === 0;
}

// ---------------------------------------------------------------------------
// 쓰기·읽기·삭제 (모두 호출부에서 실패를 삼키는 best-effort)
// ---------------------------------------------------------------------------

/**
 * 읽기 플래그. 던지지 않는다: `process`가 없는 번들(예: e2e가 앱 모듈을 직접 묶어 `page.evaluate`로 돌리는 경우)에서도 보조 쪽 확인이
 * 본 레코드 저장·읽기를 깨면 안 되므로, 확인에 실패하면 꺼진 것으로 본다. 의도적으로 오류를 삼킨다: 이 함수가 하는 일은
 * `process.env` 읽기뿐이라 실제로 잡히는 오류는 `process` 미정의 `ReferenceError`(빌드가 값을 주입하지 않은 번들)뿐이고, 그 경우 보조 쪽만 꺼진다.
 * 쓰기·읽기만 이 확인을 거친다. **삭제는 확인하지 않는다**(`deleteRoleDraftSideRecords`): 본 레코드를 지울 때 이미 있는 보조 레코드를 함께 지우는
 * 고아 정리라서 플래그가 꺼져 있어도 해야 한다(숨겨진 값을 남기지 않는다). 삭제는 키를 지우기만 하고 만들거나 읽지 않는다.
 */
function isSideEnabled(options: { enabled?: boolean }) {
  try {
    return options.enabled ?? isRoleDraftReadEnabled();
  } catch {
    return false;
  }
}

function warn(action: string, error: unknown) {
  // 보조 레코드는 본 레코드의 부가 사본이다. 실패해도 본 흐름을 막지 않고 콘솔에만 남긴다.
  console.warn(`[role-draft-side] ${action} failed`, error);
}

export type SideWriteOutcome = "written" | "removed" | "skipped" | "failed";

/**
 * 본 레코드를 **쓴 뒤에** 부른다. 절대 던지지 않는다.
 * - 플래그가 꺼져 있으면 아무것도 하지 않는다(만들지도 열지도 않는다).
 * - 줄인 `roleDraft`가 비어 있으면 이전 보조 레코드를 **지운다**(남겨 두면 지운 값이 되살아난다).
 * - 쓰기가 실패하면(용량 초과·일시 오류) 이전 보조 레코드를 **그대로 둔다**. 마지막으로 성공한 백업을 지우면 이후 구버전 덮어쓰기에서 숨겨진 값이 통째로 사라진다.
 *   남는 위험(PR 본문·`AGENTS.md`에 한계로 적음): 실패한 저장 사이에 사용자가 그 플랫폼 전용 role 값을 바꾸거나 지웠다면 옛 값이 구버전 덮어쓰기 뒤에 되살아난다.
 *   되살아나는 것은 사용자가 예전에 직접 넣은 값이고, 결속 값이 다르면(다른 작업·지웠다 다시 만든 레코드) 쓰이지 않는다.
 */
export async function writeRoleDraftSideRecord(
  input: { kind: RoleDraftSideKind; ownerId: string; binding: string; roleDraft: RoleDraft | undefined },
  options: { enabled?: boolean } = {},
): Promise<SideWriteOutcome> {
  if (!isSideEnabled(options)) return "skipped";
  const id = sideRecordId(input.kind, input.ownerId);
  try {
    const reduced = input.roleDraft ? toSideRoleDraft(input.roleDraft) : undefined;
    if (!reduced || isEmptySideRoleDraft(reduced)) {
      await deleteSideRaw([id]);
      return "removed";
    }
    const record: RoleDraftSideRecord = {
      id,
      sideSchema: supportedSideSchema,
      kind: input.kind,
      ownerId: input.ownerId,
      binding: input.binding,
      roleDraft: reduced,
      updatedAt: Date.now(),
    };
    await putSideRaw(record);
    return "written";
  } catch (error) {
    warn("write", error);
    return "failed";
  }
}

/** 본 레코드 삭제·초기화와 함께 부른다. 플래그와 무관하다(숨겨진 값을 남기지 않는다). 없는 키는 그냥 지나간다. 던지지 않는다. */
export async function deleteRoleDraftSideRecords(kind: RoleDraftSideKind, ownerIds: readonly string[]) {
  try {
    await deleteSideRaw(ownerIds.map((ownerId) => sideRecordId(kind, ownerId)));
  } catch (error) {
    // 고아가 남아도 결속 값이 달라 쓰이지 않는다. 다음 쓰기·전체 삭제가 정리한다.
    warn("delete", error);
  }
}

/**
 * 본 레코드에 `roleDraft`가 없을 때 쓸 보조 `RoleDraft`. 플래그가 꺼져 있거나, 결속 값이 다르거나, 모양이 이상하거나, 모르는 스키마면 `undefined`.
 * 본 레코드에 쓸 수 있는 `roleDraft`가 있으면 읽지 않는다(호출부가 판단한다). 던지지 않는다.
 */
export async function readRoleDraftSideRecord(
  input: { kind: RoleDraftSideKind; ownerId: string; binding: string },
  options: { enabled?: boolean } = {},
): Promise<RoleDraft | undefined> {
  if (!isSideEnabled(options)) return undefined;
  try {
    const record = await getSideRaw(sideRecordId(input.kind, input.ownerId));
    if (!record || record.sideSchema !== supportedSideSchema) return undefined;
    if (record.binding !== input.binding) return undefined;
    return isRoleDraftShape(record.roleDraft) ? record.roleDraft : undefined;
  } catch (error) {
    warn("read", error);
    return undefined;
  }
}
