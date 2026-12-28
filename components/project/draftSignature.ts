import type { EditorSystemTemplateMetadata, ThemeDraft } from "@/lib/theme/project/draft";
import { autoMainPaletteCandidateId } from "@/lib/theme/autoColor";
import type { RoleDraft } from "@/lib/theme/role/projection";
import type { CanonicalRole } from "@/lib/theme/role/registry";
import type { RemoteUploadEntry } from "@/lib/theme/systemTemplates/types";

/**
 * 편집 초안의 내용 서명.
 *
 * "저장하지 않은 변경이 있는가"를 판단하려면 두 시점의 초안을 비교해야 하는데, 초안에는 `File`이
 * 들어 있어 그대로 직렬화할 수 없고 참조 비교도 쓸 수 없다(같은 내용이라도 매 렌더 새 객체가 된다).
 * 그래서 내용만 뽑아 안정적인 문자열로 만든다.
 *
 * 판정을 틀리는 두 방향의 비용이 다르다. 변경이 없는데 있다고 보면 경고가 한 번 더 뜰 뿐이지만,
 * 변경이 있는데 없다고 보면 사용자가 작업을 잃는다. 그래서 키 순서처럼 내용과 무관한 흔들림은
 * 제거하되(오탐 방지), 값 비교 자체는 넓게 잡는다(누락 방지).
 */
export function createThemeDraftSignature(draft: ThemeDraft): string {
  const userAuthoredColors = Object.fromEntries(
    Object.entries(draft.colors).filter(([slotId]) => draft.candidateSelections[slotId] !== autoMainPaletteCandidateId),
  );

  return stableStringify({
    setBy: draft.setBy ?? {},
    ...(draft.themeMode ? { themeMode: draft.themeMode } : {}),
    ...(draft.colorSeeds ? { colorSeeds: draft.colorSeeds } : {}),
    // File 자체는 비교할 수 없다. 업로드 id는 슬롯·시각으로 새로 만들어지므로 추가·삭제·재편집을 모두 반영한다.
    uploads: collectUserAuthoredUploadIds(draft.uploads),
    // 어떤 원격 에셋을 쓰는지는 사용자 선택이다. 사용자가 직접 올리면 해당 슬롯의 ref가 제거된다.
    // catalog ref는 id를 유지한 채 revision/variant만 바뀔 수 있어(재발행) id만으로는 못 잡는다.
    // 여기서 놓치면 "바뀐 그림인데 저장되지 않은 변경 없음"이 되어 사용자가 작업을 잃는다.
    remoteUploadRefs: mapRecord(draft.remoteUploadRefs, (entries) =>
      entries.map((entry) => (entry.catalog ? `${entry.id}:${entry.catalog.revision}:${entry.catalog.variantKey}` : entry.id)),
    ),
    // 자동 팔레트가 이미지 분석을 마친 뒤 값을 다시 써도 사용자 편집으로 세지 않는다.
    // 수동 색상은 자동 후보 연결이 끊기므로 그대로 서명에 남는다.
    colors: userAuthoredColors,
    candidateSelections: draft.candidateSelections,
    bubbleGeometry: draft.bubbleGeometry,
    bubbleMarkers: draft.bubbleMarkers,
    bubbleInsets: draft.bubbleInsets,
    bubbleStretch: draft.bubbleStretch,
    bubbleFlipX: draft.bubbleFlipX,
    bubbleBodyStyle: draft.bubbleBodyStyle,
    bubbleDesigns: draft.bubbleDesigns,
    // 장식 원본은 id가 없어 파일 메타로 대신한다.
    bubbleDecorationSources: mapRecord(draft.bubbleDecorationSources, (file) => `${file.name}:${file.size}:${file.lastModified}`),
  });
}

/**
 * 사용자가 만든 업로드만 남긴다.
 *
 * 시스템 템플릿을 열면 미리보기에 필요한 몇 개만 먼저 받고 나머지 원격 에셋은 배경에서 채운다.
 * 그 결과로 늘어난 항목까지 변경으로 세면, 사용자가 아무것도 건드리지 않았는데 이탈 경고가 뜨고
 * 자동 저장이 돈다. 원격에서 내려받은 항목(`source: "template"`)은 편집이 아니라 로딩이다.
 *
 * 원격 에셋을 쓸지 말지는 `remoteUploadRefs`가 따로 반영하므로 사용자의 선택은 여전히 잡힌다.
 */
function collectUserAuthoredUploadIds(uploads: ThemeDraft["uploads"]) {
  const next: Record<string, string[]> = {};
  for (const [slotId, entries] of Object.entries(uploads)) {
    const ids = (entries ?? []).filter((entry) => entry.source !== "template").map((entry) => entry.bubbleGeometryByRole ? `${entry.id}:${stableStringify(entry.bubbleGeometryByRole)}` : entry.id);
    if (ids.length) next[slotId] = ids;
  }
  return next;
}

/**
 * 관리자 메타데이터는 초안 바깥의 폼 상태라 별도로 서명한다.
 * 일반 사용자 화면에서는 편집할 수 없으므로 `null`을 넘겨 서명에서 제외한다.
 */
export function createSystemTemplateMetadataSignature(metadata: EditorSystemTemplateMetadata | null): string {
  return metadata ? stableStringify(metadata) : "";
}

/** 이탈 경고와 자동 저장이 같은 기준으로 판단하도록 초안과 메타데이터 서명을 한 값으로 합친다. */
export function createEditorSignature(draft: ThemeDraft, metadata: EditorSystemTemplateMetadata | null): string {
  return `${createThemeDraftSignature(draft)}|${createSystemTemplateMetadataSignature(metadata)}`;
}

function mapRecord<Value, Mapped>(
  record: Record<string, Value | undefined> | Partial<Record<string, Value>>,
  map: (value: Value) => Mapped,
): Record<string, Mapped> {
  const next: Record<string, Mapped> = {};
  for (const [key, value] of Object.entries(record)) {
    if (value === undefined) continue;
    next[key] = map(value as Value);
  }
  return next;
}

/**
 * 키 순서에 의존하지 않는 직렬화.
 * 초안은 `{ ...current, [id]: value }`와 `delete`로 갱신되므로 같은 내용이라도 키 순서가 달라질 수 있다.
 * `JSON.stringify`를 그대로 쓰면 그 순서 차이가 "변경됨"으로 잡힌다.
 */
function stableStringify(value: unknown): string {
  if (value === undefined) return "null";
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;

  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, entryValue]) => entryValue !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([key, entryValue]) => `${JSON.stringify(key)}:${stableStringify(entryValue)}`).join(",")}}`;
}

/**
 * `RoleDraft`(정본) 기준 서명. 읽기 플래그가 켜진 편집기가 "저장 안 한 변경"과 자동 저장 판정에 쓴다.
 *
 * 슬롯 ID가 아니라 role 키로 계산하므로 **활성 플랫폼을 바꿔도(투영 재선택) 값이 같으면 서명이 같다.** 슬롯 키 서명(`createThemeDraftSignature`)은
 * 플랫폼마다 키가 달라 전환만으로 바뀐다. 숨겨진 role의 값도 서명에 들어가므로, 반대 플랫폼에 값이 생기거나 사라지는 변경은 놓치지 않는다.
 *
 * 규칙은 슬롯 키 서명과 같다: 파일은 업로드 id로 대신하고, 원격(`source: "template"`) 로딩은 편집으로 세지 않으며,
 * 자동 팔레트가 쓴 색은 사용자 편집이 아니다(그 role의 선택이 자동 후보일 때). 활성 플랫폼을 서명에 넣지 않는 것이 이 함수의 요점이다.
 */
export function createRoleDraftSignature(draft: RoleDraft): string {
  return composeRoleDraftSignature(draft, undefined);
}

/**
 * 서명 bucket 캐시. 입력 bucket 참조(여러 개일 수 있다)가 모두 같으면 그 bucket의 직렬화 결과를 다시 쓴다.
 * 리듀서와 증분 lift(`incrementalLift.ts`)가 바뀌지 않은 bucket의 참조를 보존하므로, 색상 드래그 한 프레임에는 색 bucket 하나만 다시 직렬화된다.
 *
 * 입력 bucket은 불변으로 다룬다(같은 참조 = 같은 내용). 제자리 변경하는 호출자에게는 쓰지 않는다.
 * 한 편집기 세션이 캐시 하나를 들고 쓴다(`createSignatureCache`).
 */
export type SignatureCache = {
  buckets: Map<string, { deps: readonly unknown[]; value: string }>;
  metadata?: { ref: EditorSystemTemplateMetadata | null; value: string };
};

export function createSignatureCache(): SignatureCache {
  return { buckets: new Map() };
}

function cachedBucket(cache: SignatureCache | undefined, name: string, deps: readonly unknown[], compute: () => string): string {
  if (!cache) return compute();
  const hit = cache.buckets.get(name);
  if (hit && hit.deps.length === deps.length && hit.deps.every((dep, index) => dep === deps[index])) return hit.value;
  const value = compute();
  cache.buckets.set(name, { deps, value });
  return value;
}

const compareKeys = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * `createRoleDraftSignature`의 본문. 최상위 bucket마다 `stableStringify`한 문자열을 키 순서대로 이어 붙인다.
 * `stableStringify({ … })`가 만드는 문자열과 글자 하나까지 같다(키를 정렬하고 `JSON.stringify(key):값`을 쉼표로 잇는다).
 * 캐시 유무와 상관없이 한 정의만 쓰므로 캐시된 서명이 원본과 어긋날 수 없다.
 */
function composeRoleDraftSignature(draft: RoleDraft, cache: SignatureCache | undefined): string {
  const fields: [string, string][] = [
    ["setBy", cachedBucket(cache, "setBy", [draft.setBy], () => stableStringify(draft.setBy ?? {}))],
    [
      "uploads",
      cachedBucket(cache, "uploads", [draft.uploads], () => stableStringify(collectUserAuthoredUploadIds(draft.uploads as ThemeDraft["uploads"]))),
    ],
    [
      "remoteUploadRefs",
      cachedBucket(cache, "remoteUploadRefs", [draft.remoteUploadRefs], () =>
        stableStringify(
          mapRecord(draft.remoteUploadRefs as Record<string, RemoteUploadEntry[] | undefined>, (entries) =>
            entries.map((entry) => (entry.catalog ? `${entry.id}:${entry.catalog.revision}:${entry.catalog.variantKey}` : entry.id)),
          ),
        ),
      ),
    ],
    [
      "colors",
      // 자동 팔레트가 쓴 색은 사용자 편집이 아니다(그 role의 선택이 자동 후보일 때). 선택도 입력이다.
      cachedBucket(cache, "colors", [draft.colors, draft.selections], () =>
        stableStringify(Object.fromEntries(Object.entries(draft.colors).filter(([role]) => draft.selections[role as CanonicalRole] !== autoMainPaletteCandidateId))),
      ),
    ],
    ["selections", cachedBucket(cache, "selections", [draft.selections], () => stableStringify(draft.selections))],
    ["bubbleGeometry", cachedBucket(cache, "bubbleGeometry", [draft.bubble.geometry], () => stableStringify(draft.bubble.geometry))],
    // geometry 없이 남은 옛 편집값(`legacy`)과 반전·디자인은 슬롯 키 서명의 markers/insets/stretch/flipX/designs 자리다.
    ["bubbleLegacy", cachedBucket(cache, "bubbleLegacy", [draft.bubble.legacy], () => stableStringify(draft.bubble.legacy ?? {}))],
    ["bubbleFlipX", cachedBucket(cache, "bubbleFlipX", [draft.bubble.flipX], () => stableStringify(draft.bubble.flipX))],
    ...(draft.bubble.bodyStyle ? [["bubbleBodyStyle", cachedBucket(cache, "bubbleBodyStyle", [draft.bubble.bodyStyle], () => stableStringify(draft.bubble.bodyStyle))] as [string, string]] : []),
    ["bubbleDesigns", cachedBucket(cache, "bubbleDesigns", [draft.bubble.designs], () => stableStringify(draft.bubble.designs))],
    [
      "bubbleDecorationSources",
      cachedBucket(cache, "bubbleDecorationSources", [draft.bubble.decorationSources], () =>
        stableStringify(mapRecord(draft.bubble.decorationSources, (file) => `${file.name}:${file.size}:${file.lastModified}`)),
      ),
    ],
    // 충돌에서 밀려난 반대 플랫폼 색. 사용자에게 보이지 않지만 저장 내용이다.
    ["shadow", cachedBucket(cache, "shadow", [draft.shadow], () => stableStringify(draft.shadow ?? {}))],
  ];
  if (draft.themeMode) fields.push(["themeMode", JSON.stringify(draft.themeMode)]);
  if (draft.colorSeeds) fields.push(["colorSeeds", stableStringify(draft.colorSeeds)]);
  fields.sort(([a], [b]) => compareKeys(a, b));
  return `{${fields.map(([key, value]) => `${JSON.stringify(key)}:${value}`).join(",")}}`;
}

/** `createEditorSignature`의 `RoleDraft` 판. 관리자 메타데이터 서명을 같은 방식으로 합친다. */
export function createRoleEditorSignature(draft: RoleDraft, metadata: EditorSystemTemplateMetadata | null): string {
  return `${createRoleDraftSignature(draft)}|${createSystemTemplateMetadataSignature(metadata)}`;
}

/**
 * `createRoleEditorSignature`와 문자열이 같은 서명을 bucket 캐시로 계산한다. 편집 한 번에 바뀐 bucket만 다시 직렬화하므로
 * 프레임 단위 편집(색상 드래그)에서 전체 초안을 매번 직렬화하지 않는다. 자동 저장·이탈 경고·내 템플릿 저장이 같은 기준을 쓰도록
 * 문자열은 캐시 없는 판과 100% 같아야 한다(`draftSignature.role.test.ts`).
 */
export function createRoleEditorSignatureCached(draft: RoleDraft, metadata: EditorSystemTemplateMetadata | null, cache: SignatureCache): string {
  if (!cache.metadata || cache.metadata.ref !== metadata) cache.metadata = { ref: metadata, value: createSystemTemplateMetadataSignature(metadata) };
  return `${composeRoleDraftSignature(draft, cache)}|${cache.metadata.value}`;
}
