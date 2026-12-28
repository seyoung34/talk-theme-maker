import { normalizeThemeDraft, type ThemeDraft } from "@/lib/theme/project/draft";
import {
  assembleLiftedDraft,
  liftAllBuckets,
  liftColorsBucket,
  liftDecorationSourcesBucket,
  liftDesignsBucket,
  liftFlipXBucket,
  liftGeometryBucket,
  liftLegacyBucket,
  liftMeta,
  liftRemoteUploadRefsBucket,
  liftSelectionsBucket,
  liftUploadsBucket,
  type LiftedParts,
  type RoleDraft,
} from "@/lib/theme/role/projection";
import type { ThemePlatform } from "@/lib/theme/types";

/**
 * `liftDraftFromPlatform`의 증분 판.
 *
 * 편집기는 색상 피커 드래그처럼 프레임 단위로 초안을 바꾸는데, 리듀서는 바뀌지 않은 bucket의 참조를 보존한다.
 * 그래서 이전 입력과 bucket 참조를 비교해 **참조가 바뀐 bucket만** 다시 lift하고 나머지는 이전 결과를 그대로 쓴다.
 *
 * 계약: 어떤 입력 순서로 불러도 결과는 `liftDraftFromPlatform(draft, platform, seed).draft`와 deep-equal이다
 * (`incrementalLift.test.ts`의 무작위 편집 시퀀스가 고정한다). 입력 bucket은 불변으로 다룬다 — 같은 참조면 같은 내용이라고 가정한다.
 */
export type LiftCache = {
  input: ThemeDraft;
  seed: RoleDraft | undefined;
  platform: ThemePlatform;
  output: RoleDraft;
  /** `input`의 bucket 참조. 다음 호출에서 어느 bucket이 바뀌었는지 가린다. */
  bucketKeys: Record<keyof ThemeDraft, unknown>;
  /** bucket별 lift 결과. 바뀌지 않은 bucket은 여기서 재사용한다. */
  parts: LiftedParts;
};

/** `ThemeDraft`에 필드가 늘면 여기서 타입 오류가 나서 증분 비교에서 빠지는 일을 막는다. */
function bucketKeysOf(draft: ThemeDraft): Record<keyof ThemeDraft, unknown> {
  return {
    themeMode: draft.themeMode,
    colorSeeds: draft.colorSeeds,
    setBy: draft.setBy,
    uploads: draft.uploads,
    remoteUploadRefs: draft.remoteUploadRefs,
    colors: draft.colors,
    candidateSelections: draft.candidateSelections,
    bubbleGeometry: draft.bubbleGeometry,
    bubbleMarkers: draft.bubbleMarkers,
    bubbleInsets: draft.bubbleInsets,
    bubbleStretch: draft.bubbleStretch,
    bubbleFlipX: draft.bubbleFlipX,
    bubbleBodyStyle: draft.bubbleBodyStyle,
    bubbleDesigns: draft.bubbleDesigns,
    bubbleDecorationSources: draft.bubbleDecorationSources,
  };
}

function liftFull(draft: ThemeDraft, platform: ThemePlatform, seed: RoleDraft | undefined): LiftCache {
  const { parts } = liftAllBuckets(normalizeThemeDraft(draft), platform, seed);
  return { input: draft, seed, platform, output: assembleLiftedDraft(seed, parts), bucketKeys: bucketKeysOf(draft), parts };
}

/**
 * `platform` 또는 `seed` 참조가 바뀌면 전체 lift. 그 외에는 참조가 바뀐 bucket만 다시 lift해 이전 결과에 병합한다.
 * bucket이 하나도 바뀌지 않았으면 같은 `output` 참조를 돌려준다(하위 `useMemo`가 다시 계산하지 않게).
 */
export function liftDraftIncremental(
  prev: LiftCache | undefined,
  draft: ThemeDraft,
  platform: ThemePlatform,
  seed: RoleDraft | undefined,
): LiftCache {
  if (!prev || prev.platform !== platform || prev.seed !== seed) return liftFull(draft, platform, seed);
  if (prev.input === draft) return prev;

  const keys = bucketKeysOf(draft);
  const changed = (...fields: (keyof ThemeDraft)[]) => fields.some((field) => prev.bucketKeys[field] !== keys[field]);
  if (!changed(...(Object.keys(keys) as (keyof ThemeDraft)[]))) return { ...prev, input: draft };

  const src = normalizeThemeDraft(draft);
  const parts: LiftedParts = { ...prev.parts };
  if (changed("themeMode", "colorSeeds", "setBy")) parts.meta = liftMeta(seed, src);
  if (changed("colors")) parts.colors = liftColorsBucket(seed?.colors, src.colors, platform).value;
  if (changed("candidateSelections")) parts.selections = liftSelectionsBucket(seed?.selections, src.candidateSelections, platform).value;
  if (changed("uploads")) parts.uploads = liftUploadsBucket(seed?.uploads, src.uploads, platform).value;
  if (changed("remoteUploadRefs")) parts.remoteUploadRefs = liftRemoteUploadRefsBucket(seed?.remoteUploadRefs, src.remoteUploadRefs, platform).value;
  if (changed("bubbleFlipX")) parts.flipX = liftFlipXBucket(seed?.bubble.flipX, src.bubbleFlipX, platform).value;
  if (changed("bubbleGeometry")) parts.geometry = liftGeometryBucket(seed?.bubble.geometry, src.bubbleGeometry, platform).value;
  // 옛 말풍선 편집값은 geometry가 있는 role을 건너뛰므로 geometry가 바뀌어도 다시 계산한다.
  if (changed("bubbleGeometry", "bubbleMarkers", "bubbleInsets", "bubbleStretch")) {
    parts.legacy = liftLegacyBucket(seed?.bubble.legacy, parts.geometry, src, platform).value;
  }
  if (changed("bubbleBodyStyle")) parts.bodyStyle = src.bubbleBodyStyle;
  if (changed("bubbleDesigns")) parts.designs = liftDesignsBucket(src.bubbleDesigns);
  if (changed("bubbleDecorationSources")) parts.decorationSources = liftDecorationSourcesBucket(src.bubbleDecorationSources);

  return { input: draft, seed, platform, output: assembleLiftedDraft(seed, parts), bucketKeys: keys, parts };
}
