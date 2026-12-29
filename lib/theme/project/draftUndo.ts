import type { ThemeDraft } from "./draft";

/**
 * 명령 하나의 실행 취소.
 *
 * 초안 전체를 되돌리면 그 사이에 한 다른 슬롯의 편집까지 사라진다. 그래서 명령 전후를 비교해 **바뀐 값의 이전 값만**
 * 들고 있다가, 되돌릴 때 그 값만 최신 초안에 덮어쓴다. `setBy`도 함께 되돌리므로 정본(`RoleDraft`)도 명령 전과 같아진다
 * (정본은 이 슬롯 초안을 `lift`한 값이다).
 */
type MapBucket =
  | "setBy" | "uploads" | "remoteUploadRefs" | "colors" | "candidateSelections"
  | "bubbleGeometry" | "bubbleMarkers" | "bubbleInsets" | "bubbleStretch" | "bubbleFlipX"
  | "bubbleBodyStyle" | "bubbleDesigns" | "bubbleDecorationSources";

/** 초안에 필드가 늘면 여기에도 분류를 추가해야 타입이 통과한다. 빠뜨리면 그 값만 되돌아가지 않는다. */
const bucketKinds: Record<Exclude<keyof ThemeDraft, "themeMode" | "colorSeeds">, "slot" | "other"> = {
  uploads: "slot", remoteUploadRefs: "slot", colors: "slot", candidateSelections: "slot",
  bubbleGeometry: "slot", bubbleMarkers: "slot", bubbleInsets: "slot", bubbleStretch: "slot", bubbleFlipX: "slot",
  setBy: "other", bubbleBodyStyle: "other", bubbleDesigns: "other", bubbleDecorationSources: "other",
};
const buckets = Object.keys(bucketKinds) as MapBucket[];
/** 비어 있으면 필드 자체가 없는 bucket. 되돌린 뒤 빈 객체를 남기지 않는다. */
const optionalBuckets: ReadonlySet<MapBucket> = new Set(["setBy", "bubbleBodyStyle"]);

type UndoEntry = { bucket: MapBucket; key: string; previous: unknown };
/** 슬롯에 묶이지 않은 값. 키가 있으면 바뀐 것이고 값은 명령 전 값이다(`undefined`면 원래 없었다). */
type GlobalValues = Partial<Pick<ThemeDraft, "themeMode" | "colorSeeds">>;
const globalKeys = ["themeMode", "colorSeeds"] as const;
export type DraftUndo = { entries: UndoEntry[]; globals?: GlobalValues; /** 이 명령이 바꾼 슬롯. 이 슬롯을 다시 편집하면 실행 취소가 만료된다. */ slotIds: string[] };

function readBucket(draft: ThemeDraft, bucket: MapBucket): Record<string, unknown> {
  return (draft[bucket] ?? {}) as Record<string, unknown>;
}

/** 두 초안의 차이로 실행 취소를 만든다. 달라진 값이 없으면 `null`. */
export function createDraftUndo(before: ThemeDraft, after: ThemeDraft): DraftUndo | null {
  const entries: UndoEntry[] = [];
  const slotIds = new Set<string>();
  for (const bucket of buckets) {
    if (before[bucket] === after[bucket]) continue;
    const previous = readBucket(before, bucket);
    const next = readBucket(after, bucket);
    for (const key of new Set([...Object.keys(previous), ...Object.keys(next)])) {
      if (previous[key] === next[key]) continue;
      entries.push({ bucket, key, previous: previous[key] });
      if (bucketKinds[bucket] === "slot") slotIds.add(key);
    }
  }
  const globals: GlobalValues = {};
  for (const key of globalKeys) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) Object.assign(globals, { [key]: before[key] });
  }
  const changedGlobals = Object.keys(globals).length > 0;
  if (!entries.length && !changedGlobals) return null;
  return { entries, slotIds: [...slotIds], ...(changedGlobals ? { globals } : {}) };
}

export function applyDraftUndo(draft: ThemeDraft, undo: DraftUndo): ThemeDraft {
  const restored: Partial<Record<MapBucket, Record<string, unknown>>> = {};
  for (const { bucket, key, previous } of undo.entries) {
    const values = (restored[bucket] ??= { ...readBucket(draft, bucket) });
    if (previous === undefined) delete values[key]; else values[key] = previous;
  }
  const next = { ...draft, ...restored, ...undo.globals } as ThemeDraft;
  for (const key of globalKeys) {
    if (next[key] === undefined) delete next[key];
  }
  for (const bucket of optionalBuckets) {
    if (restored[bucket] && !Object.keys(restored[bucket]).length) delete next[bucket as "setBy" | "bubbleBodyStyle"];
  }
  return next;
}
