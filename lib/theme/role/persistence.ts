import { normalizeLegacyThemeDraft } from "@/lib/theme/project/legacyOverrides";
import { predatesIosSectionTitle } from "@/lib/theme/project/iosSectionTitle";
import { normalizeThemeDraft, type PersistedThemeDraft, type ThemeDraft } from "@/lib/theme/project/draft";
import { liftDraftFromPlatform, projectDraftToPlatform, type RoleDraft } from "@/lib/theme/role/projection";
import type { SlotUploads } from "@/lib/theme/project/state";
import type { ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";
import type { UserTemplateRecord } from "@/lib/theme/userTemplates";

/**
 * 저장 레코드(자동 저장·복구 초안·내 템플릿)에 `RoleDraft`를 **추가로** 싣는 규칙 (role 모델 단계 2b-1, 설계 §4.2~4.3).
 *
 * - 쓰기: 구형 최상위 필드(슬롯 키)를 활성 플랫폼 투영으로 계속 쓰면서 `roleDraft`와 `mirrorSig`를 함께 쓴다.
 *   기존 `version`은 건드리지 않고 `schema: 2`를 별도 필드로 둔다. 구버전 앱은 모르는 필드를 무시하므로 그대로 동작한다.
 * - 읽기: 기능 플래그(`NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED=1`)가 켜졌을 때만 `roleDraft`를 쓴다. 꺼져 있으면 지금처럼 구형 필드만 읽는다.
 *
 * **보장 범위와 알려진 한계:** 보장하는 것은 "활성 플랫폼 편집"까지다.
 * - 구버전 앱은 레코드를 통째로 새로 쓴다(자동 저장·복구 초안은 새 객체를 `put`, 내 템플릿은 호출자가 만든 필드만 `put`). 그러면 `roleDraft`가
 *   사라진다. 예: 신형에서 Android 전용 role A·B를 저장 -> 구버전으로 롤백해 iOS를 편집·저장 -> 다시 신형(플래그 on)에서 복구하면
 *   반대 플랫폼 전용 role 값(B)은 소실되고 활성 플랫폼 값만 최상위에서 올라온다. 반대 방향(iOS 전용 값)도 대칭이다.
 * - `mirrorSig` 불일치 경로(`merged`)가 지켜 주는 것은 레코드를 통째로 복사하면서 `roleDraft`를 남긴 쓰기뿐이다.
 * - 노출을 줄이는 장치: 읽기 플래그 기본 꺼짐(숨겨진 role이 에디터로 올라오지 않는다), 관리자 우선 공개.
 * - 완화(role 모델 S2, 읽기 플래그가 켜진 경우만): `roleDraft`를 구버전이 모르는 별도 IndexedDB object store에도 한 벌 둔다(`role/sideRecord.ts`).
 *   구버전이 본 레코드를 덮어써 `roleDraft`가 없어지면, 읽기가 그 보조 레코드의 값을 base로 삼아 `merged`와 같은 연산을 한다
 *   (본 레코드 최상위가 활성 플랫폼에서 이기고 숨겨진 role은 보조 레코드가 보존). 보조 레코드는 본 레코드와의 결속 값이 맞을 때만 쓴다.
 *   그래도 남는 한계: 읽기 플래그가 꺼진 동안 저장된 레코드에는 보조 레코드가 없고, 보조 레코드를 쓰던 중 실패하면(용량 초과 등) 그 저장분은 이전과 같다.
 */

/** 이 앱이 쓰고 읽을 수 있는 레코드 스키마. 더 높은 값은 읽지 않는다. */
export const roleDraftRecordSchema = 2;

/** 레코드에 추가되는 필드. 모두 선택이다(구버전이 쓴 레코드에는 없다). */
export type RoleDraftRecordFields = {
  /** 레코드 스키마. `version`과 별개다(구버전 판정 코드가 `version === 1`을 가정할 수 있다). */
  schema?: number;
  roleDraft?: RoleDraft;
  /** `roleDraft`를 쓸 때의 구형 최상위 필드 서명. 구버전이 최상위만 덮어썼는지 알아내는 데 쓴다. */
  mirrorSig?: string;
};

/** 읽기 함수가 레코드에 덧붙여 돌려주는 보조 레코드 값. 저장되는 필드가 아니다(쓰기 입력·`put`에 넣지 않는다). */
export type WithSideRoleDraft<T> = T & { sideRoleDraft?: RoleDraft };

/**
 * 보조 레코드를 읽어야 하는가: 본 레코드에 쓸 수 있는 `roleDraft`가 없고(구버전이 덮어썼거나 처음부터 없다) 모르는 상위 `schema`도 아닐 때.
 * 쓸 수 있는 `roleDraft`가 있으면 그것이 이기므로(기존 규칙) 보조 레코드는 읽지 않는다.
 */
export function needsSideRoleDraft(record: RoleDraftRecordFields): boolean {
  if (typeof record.schema === "number" && record.schema > roleDraftRecordSchema) return false;
  return !(record.schema === roleDraftRecordSchema && isRoleDraftShape(record.roleDraft));
}

/** 읽기 경로 기능 플래그. `NEXT_PUBLIC_*`는 정적 property access만 브라우저 번들에 주입된다. */
export function isRoleDraftReadEnabled(): boolean {
  return process.env.NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED?.trim() === "1";
}

/**
 * 시스템 템플릿을 양쪽 variant 합쳐 열고 저장 없이 전환하는 기능 플래그(role 모델 3a). 읽기 플래그와 별개다.
 * 꺼짐(기본)이면 시스템 템플릿 열기는 지금과 완전히 같다: 반대 variant를 조회·수화하지 않고, 합치지 않고, 전환은 "내 템플릿 저장 후"만 된다.
 */
export function isSystemTemplateSwitchEnabled(): boolean {
  return process.env.NEXT_PUBLIC_SYSTEM_TEMPLATE_SWITCH_ENABLED?.trim() === "1";
}

/**
 * 관리자(`/admin/edit`) 역할 기반 통합 편집·양 플랫폼 동시 저장(`saveRoleAuthority`) 활성화 여부.
 * 기본값은 항상 켜짐이며, 구형 `NEXT_PUBLIC_SYSTEM_ROLE_AUTHORITY_WRITE_ENABLED=0` 빌드 변수에 막히지 않는다.
 * 비상 비활성화가 필요할 때만 `NEXT_PUBLIC_ADMIN_ROLE_EDITOR_DISABLED=1`을 사용한다.
 */
export function isAdminRoleAuthorityEnabled(): boolean {
  return process.env.NEXT_PUBLIC_ADMIN_ROLE_EDITOR_DISABLED?.trim() !== "1";
}

// ---------------------------------------------------------------------------
// 서명
// ---------------------------------------------------------------------------

// 서명 형식이 바뀌면 올린다. 이전 형식으로 저장된 레코드는 불일치로 읽혀 `merged`(최상위로 활성 플랫폼 갱신, 숨겨진 role은 `roleDraft` 보존)로 안전하게 처리된다.
// m1: 이름·종류·수정 시각 / m2: 크기(바이트 수) 추가.
const signatureVersion = "m2";

function isBlobLike(value: unknown): value is Blob {
  return typeof Blob !== "undefined" && value instanceof Blob;
}

/**
 * 키 순서와 `undefined`에 흔들리지 않는 직렬화. `File`/`Blob`은 바이트를 읽거나 해시하지 않고(큰 이미지에서 비싸다) 메타(이름·종류·수정 시각·크기)만 쓴다.
 * 메타와 크기가 모두 같은 바이트 교체는 놓친다(한계). 업로드 ID에 시각이 들어 있어 실제 편집 흐름에서는 ID가 먼저 달라진다.
 * 만료되는 `previewUrl`은 저장 때 떼어 내는 값이라 서명에서도 뺀다.
 */
function canonicalize(value: unknown): unknown {
  if (value === null || typeof value !== "object") return value === undefined ? null : value;
  if (isBlobLike(value)) {
    // 참고: File을 메타데이터 객체로 낮추는 저장소(테스트용 fake-indexeddb)는 size를 남기지 않아 그 환경에서는 쓰기·읽기 서명이 어긋난다
    // (실제 브라우저 IndexedDB는 File을 보존한다). 어긋나도 `merged` 경로로 안전하게 읽히므로 데이터는 잃지 않는다.
    const file = value as Partial<File>;
    return { lastModified: file.lastModified ?? null, name: file.name ?? null, size: value.size, type: value.type };
  }
  if (Array.isArray(value)) return value.map(canonicalize);
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value).sort()) {
    if (key === "previewUrl") continue;
    const entry = (value as Record<string, unknown>)[key];
    if (entry === undefined) continue;
    out[key] = canonicalize(entry);
  }
  return out;
}

/** cyrb53. 보안용이 아니라 "같은 내용인가"를 싸게 가리는 53비트 해시다. */
function hash53(text: string) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/**
 * 구형 최상위 필드(슬롯 키 초안)의 서명. 없는 필드는 빈 값과 같게 본다(`normalizeThemeDraft`).
 * 쓰는 쪽과 읽는 쪽이 같은 값을 넣어야 하므로, 쓰기는 저장 직전(서명 URL을 뗀 뒤)의 값으로 계산한다.
 */
export function createMirrorSignature(draft: PersistedThemeDraft): string {
  const text = JSON.stringify(canonicalize(normalizeThemeDraft(draft)));
  return `${signatureVersion}:${hash53(text).toString(36)}:${text.length.toString(36)}`;
}

// ---------------------------------------------------------------------------
// 쓰기
// ---------------------------------------------------------------------------

/**
 * 활성 플랫폼 초안에서 레코드에 덧붙일 필드를 만든다. `base`가 있으면 활성 플랫폼 role만 덮어쓰고
 * 숨겨진 role은 `base` 값을 보존한다(`liftDraftFromPlatform`).
 */
export function buildRoleDraftFields(
  draft: PersistedThemeDraft,
  platform: ThemePlatform,
  base?: RoleDraft,
): { schema: typeof roleDraftRecordSchema; roleDraft: RoleDraft; mirrorSig: string } {
  return {
    schema: roleDraftRecordSchema,
    roleDraft: liftDraftFromPlatform(draft, platform, base).draft,
    mirrorSig: createMirrorSignature(draft),
  };
}

/**
 * 편집기 상태가 정본(`RoleDraft`)을 이미 들고 있을 때의 레코드 필드 (role 모델 단계 2b-2a).
 *
 * `buildRoleDraftFields`는 활성 플랫폼 초안만 받아 `base`(이전 레코드)에서 숨겨진 role을 이어받는다. 상태가 정본을 들면
 * 그 정본이 곧 저장할 값이므로 이전 레코드를 볼 필요가 없다. 그래서 같은 레코드를 덮어쓰든 새 id로 저장하든 숨겨진 role이 보존되고,
 * 초기화(정본을 새로 만든 뒤 저장)는 이전 레코드의 숨겨진 값을 되살리지 않는다.
 *
 * `normalizeUploads`는 호출자가 구형 최상위 `uploads`에 적용한 것과 같은 정리(만료 URL 제거 등)다. 정본의 업로드도 같은 규칙으로 저장한다.
 * `mirrorDraft`는 같은 레코드에 쓰는 구형 최상위 필드(정리 후)다. `mirrorSig`는 그 값으로 만든다.
 */
export function buildRoleDraftFieldsFromState(
  roleDraft: RoleDraft,
  mirrorDraft: PersistedThemeDraft,
  normalizeUploads: (uploads: SlotUploads) => SlotUploads,
): { schema: typeof roleDraftRecordSchema; roleDraft: RoleDraft; mirrorSig: string } {
  return {
    schema: roleDraftRecordSchema,
    roleDraft: { ...roleDraft, uploads: normalizeUploads(roleDraft.uploads as SlotUploads) as RoleDraft["uploads"] },
    mirrorSig: createMirrorSignature(mirrorDraft),
  };
}

// ---------------------------------------------------------------------------
// 읽기
// ---------------------------------------------------------------------------

/** 읽기에 필요한 최소 모양. 세 레코드(자동 저장·복구·내 템플릿)가 각자 이 모양으로 바꿔 넣는다. */
export type RoleDraftSource = RoleDraftRecordFields & {
  platform: ThemePlatform;
  templateId: ThemeTemplateId;
  /** 구형 최상위 필드를 하나의 슬롯 키 초안으로 본 것. */
  draft: PersistedThemeDraft;
  /**
   * 보조 레코드(`role/sideRecord.ts`)에서 읽은, 본 레코드와 결속이 맞는 `RoleDraft`. 본 레코드에 쓸 수 있는 `roleDraft`가 없을 때만 base로 쓴다.
   * 저장되는 값이 아니다(읽기 함수가 레코드에 덧붙여 돌려준다).
   */
  sideRoleDraft?: RoleDraft;
  /** 상태 메시지 색을 사용자가 정한 저장본인가(`LegacyOverrideContext`). 기본은 켜짐이고, 시스템 템플릿을 고치던 작업만 호출부가 판단해 넘긴다. */
  keepsPickedDescription?: boolean;
};

/**
 * - `lifted`: `roleDraft`가 없거나 못 믿어 최상위에서 올렸다(반대 플랫폼 role은 비어 있다).
 * - `roleDraft`: `roleDraft`가 있고 서명이 최상위와 같아 그대로 썼다.
 * - `merged`: 서명이 다르다(구버전이 최상위만 덮어썼다). 최상위로 활성 플랫폼만 갱신하고 숨겨진 role은 `roleDraft` 값을 보존했다.
 * - `side`: 본 레코드에 `roleDraft`가 없다(구버전이 통째로 덮어썼다). 최상위로 활성 플랫폼만 갱신하고 숨겨진 role은 보조 레코드 값을 보존했다.
 */
export type RoleDraftReadVia = "lifted" | "roleDraft" | "merged" | "side";

export type RoleDraftReadResult =
  | { ok: true; via: RoleDraftReadVia; roleDraft: RoleDraft }
  | { ok: false; reason: "unsupported-schema"; schema: number };

export function isRoleDraftShape(value: unknown): value is RoleDraft {
  if (!value || typeof value !== "object") return false;
  const draft = value as Partial<RoleDraft>;
  return draft.schema === roleDraftRecordSchema
    && Boolean(draft.colors) && Boolean(draft.selections) && Boolean(draft.uploads) && Boolean(draft.remoteUploadRefs)
    && Boolean(draft.bubble) && Boolean(draft.bubble?.geometry) && Boolean(draft.bubble?.flipX)
    && Boolean(draft.bubble?.designs) && Boolean(draft.bubble?.decorationSources);
}

/**
 * 레코드에서 `RoleDraft`를 읽는다. 플래그와 무관한 순수 함수다(플래그는 `resolveRecordDraft`가 본다).
 * 쓰기 쪽 `base` 계산에도 쓰므로, 알 수 없는 더 높은 `schema`만 거부하고 나머지는 항상 값을 돌려준다.
 */
export function readRoleDraftFromRecord(source: RoleDraftSource): RoleDraftReadResult {
  const schema = source.schema;
  if (typeof schema === "number" && schema > roleDraftRecordSchema) return { ok: false, reason: "unsupported-schema", schema };

  // 최상위가 슬롯 키 정본이라, 올릴 때는 옛 슬롯 ID 개명을 먼저 읽기 시점에 처리한다.
  const normalizeTopLevel = () => normalizeLegacyThemeDraft(source.platform, source.templateId, source.draft, { keepsPickedDescription: source.keepsPickedDescription ?? true });
  // 최상위가 iOS 섹션 제목 슬롯을 모르던 앱의 것이면, 그 자리가 빈 것은 "지움"이 아니다. 정본에 있던 색을 지킨다.
  const predatesSectionTitle = source.platform === "ios" && predatesIosSectionTitle(normalizeThemeDraft(source.draft));
  const liftFromTopLevel = (base?: RoleDraft) => {
    const lifted = liftDraftFromPlatform(normalizeTopLevel(), source.platform, base).draft;
    return predatesSectionTitle && base?.colors.main_section_title_color ? withSectionTitleFrom(lifted, base) : lifted;
  };

  if (schema !== roleDraftRecordSchema || !isRoleDraftShape(source.roleDraft)) {
    // 본 레코드에 쓸 수 있는 roleDraft가 없다. 구버전이 덮어썼을 수 있으니 보조 레코드가 있으면 그 값을 숨겨진 role의 base로 쓴다.
    if (isRoleDraftShape(source.sideRoleDraft)) return { ok: true, via: "side", roleDraft: liftFromTopLevel(source.sideRoleDraft) };
    return { ok: true, via: "lifted", roleDraft: liftFromTopLevel() };
  }
  if (source.mirrorSig === createMirrorSignature(source.draft)) {
    // 최상위에서 이어 올 섹션 제목 색(직접 고른 상태 메시지 색)이 있을 때만 정본을 고친다.
    const lifted = predatesSectionTitle && !source.roleDraft.colors.main_section_title_color ? liftFromTopLevel() : undefined;
    return { ok: true, via: "roleDraft", roleDraft: lifted?.colors.main_section_title_color ? withSectionTitleFrom(source.roleDraft, lifted) : source.roleDraft };
  }
  return { ok: true, via: "merged", roleDraft: liftFromTopLevel(source.roleDraft) };
}

/** 섹션 제목의 색과 선택만 `from`에서 가져온 사본. */
function withSectionTitleFrom(draft: RoleDraft, from: RoleDraft): RoleDraft {
  const { main_section_title_color: color } = from.colors;
  const { main_section_title_color: selection } = from.selections;
  const next = { ...draft, colors: { ...draft.colors }, selections: { ...draft.selections } };
  if (color === undefined) delete next.colors.main_section_title_color;
  else next.colors.main_section_title_color = color;
  if (selection === undefined) delete next.selections.main_section_title_color;
  else next.selections.main_section_title_color = selection;
  return next;
}

export type ResolvedRecordDraft =
  | { ok: true; via: "legacy-fields" | RoleDraftReadVia; draft: PersistedThemeDraft; roleDraft?: RoleDraft }
  | { ok: false; reason: "unsupported-schema"; schema: number };

/**
 * 에디터가 복원에 쓸 초안을 정한다.
 *
 * 플래그가 꺼져 있으면(기본) 구형 최상위 필드를 **그대로** 돌려준다. 같은 객체라 동작이 지금과 같다.
 * 켜져 있으면 `readRoleDraftFromRecord`로 `RoleDraft`를 읽고 활성 플랫폼 슬롯 키 초안으로 투영한다.
 * 알 수 없는 더 높은 `schema`는 읽지 않고 오류로 돌려준다(레코드는 건드리지 않는다).
 */
export function resolveRecordDraft(source: RoleDraftSource, options: { enabled?: boolean } = {}): ResolvedRecordDraft {
  const enabled = options.enabled ?? isRoleDraftReadEnabled();
  if (!enabled) return { ok: true, via: "legacy-fields", draft: source.draft };
  const read = readRoleDraftFromRecord(source);
  if (!read.ok) return read;
  const projected: ThemeDraft = projectDraftToPlatform(read.roleDraft, source.platform).draft;
  return { ok: true, via: read.via, draft: projected, roleDraft: read.roleDraft };
}

// ---------------------------------------------------------------------------
// 레코드별 어댑터
// ---------------------------------------------------------------------------

/** 내 템플릿 레코드의 구형 필드를 슬롯 키 초안 하나로 본다. 편집기가 복원할 때 쓰는 값과 같다. */
export function userTemplateRecordToThemeDraft(record: Pick<UserTemplateRecord, "uploads" | "colors" | "candidateSelections" | "bubbleEdits" | "bubbleDesigns" | "bubbleDecorationSources" | "bubbleBodyStyle">): ThemeDraft {
  return {
    uploads: record.uploads,
    remoteUploadRefs: {},
    colors: record.colors,
    candidateSelections: record.candidateSelections,
    bubbleGeometry: record.bubbleEdits.geometry ?? {},
    bubbleMarkers: record.bubbleEdits.markers,
    bubbleInsets: record.bubbleEdits.insets,
    bubbleStretch: record.bubbleEdits.stretch,
    bubbleFlipX: record.bubbleEdits.flipX ?? {},
    bubbleBodyStyle: record.bubbleBodyStyle,
    bubbleDesigns: record.bubbleDesigns ?? {},
    bubbleDecorationSources: record.bubbleDecorationSources ?? {},
  };
}
