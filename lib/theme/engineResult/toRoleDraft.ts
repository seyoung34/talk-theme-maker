import { createEmptyThemeDraft } from "@/lib/theme/project/draft";
import { liftDraftFromPlatform, type RoleDraft, type UnmappedEntry } from "@/lib/theme/role/projection";
import type { ThemePlatform } from "@/lib/theme/types";
import type { EngineBubbleMaterials, EngineResultManifest, EngineResultPlan } from "@/lib/theme/engineResult/manifest";
import { importEnginePlatform, pickTemplateName, type EngineImportReport } from "@/lib/theme/engineResult/toUserTemplate";

/**
 * 엔진 결과 매니페스트 → role 정본(`RoleDraft`) 하나(role 모델 단계 2a). 순수 함수, 호출하는 곳은 아직 없다.
 *
 * 매니페스트는 두 플랫폼의 슬롯을 모두 담는다. 각 플랫폼을 `importEnginePlatform`(= `engineResultToUserTemplate`이 쓰는 같은 규칙)으로
 * 슬롯 키 초안으로 읽고 `liftDraftFromPlatform`으로 올려 하나로 합친다:
 * - 공통 role은 한 번만 담는다. 두 플랫폼 값이 같으면(색, 기본 후보) 정본 하나뿐이다.
 * - 플랫폼별로 따로 만든 값(kit 이미지, 업로드 ID는 슬롯 ID를 접두로 써서 항상 다르다)은 `activePlatform` 값이 정본이고
 *   반대 값은 `shadow[반대]`에 한 번 보관한다. 투영(`projectDraftToPlatform`)은 각 플랫폼에 자기 값을 돌려준다.
 * - 한쪽에만 값이 있으면(`missing`/`app-default`와 에셋의 짝) 반대 플랫폼에는 "값 없음"(`null`)을 명시해 에셋이 다른 크기의 슬롯으로 새지 않게 한다.
 * - 한쪽에만 있는 role은 그대로 담는다(숨김은 삭제가 아니다). 확정 별칭 P1은 키가 합쳐진다.
 *
 * `engineResultToUserTemplate`(단일 플랫폼)은 그대로다. 그쪽은 반대 플랫폼 파일이 없어도 동작해야 해서 이 함수 위에 다시 쌓지 않았다.
 */

export type EngineRoleDraftOptions = {
  /** 정본이 되는 플랫폼(편집 UI가 보여 줄 플랫폼). 두 플랫폼 값이 다르면 이 값이 정본이다. */
  activePlatform: ThemePlatform;
  /** 템플릿 이름. 없으면 기획의 한국어 제목, 그것도 없으면 기본 이름. */
  name?: string;
};

export type EngineRoleDraftReport = {
  /** 플랫폼별 읽기 보고(`engineResultToUserTemplate`의 `report`와 같다). */
  byPlatform: Record<ThemePlatform, EngineImportReport>;
  /** 엔진이 만들지 못한 슬롯(두 플랫폼 합계). */
  missing: { platform: ThemePlatform; slotId: string; role: string; reason: string }[];
  /** `shadow`에 반대 값이 보관된 항목 수(플랫폼이 서로 다른 값을 가진 role × 버킷). */
  shadowed: number;
};

export type EngineRoleDraftResult =
  | { ok: true; draft: RoleDraft; name: string; plan: EngineResultPlan; bubbles: EngineBubbleMaterials; report: EngineRoleDraftReport; unmapped: UnmappedEntry[] }
  | { ok: false; issues: string[] };

const allPlatforms: readonly ThemePlatform[] = ["ios", "android"];

/** `files`: 에셋 경로(매니페스트 `assets[].path`) → 바이트. **두 플랫폼**의 `listSlotAssetPaths`가 모두 있어야 한다. */
export function engineResultToRoleDraft(manifest: EngineResultManifest, files: ReadonlyMap<string, Blob>, options: EngineRoleDraftOptions): EngineRoleDraftResult {
  const { activePlatform } = options;
  const otherPlatform: ThemePlatform = activePlatform === "android" ? "ios" : "android";

  const imported = {} as Record<ThemePlatform, ReturnType<typeof importEnginePlatform>>;
  const issues: string[] = [];
  for (const platform of allPlatforms) {
    imported[platform] = importEnginePlatform(manifest, platform, files);
    issues.push(...imported[platform].issues);
  }
  if (issues.length) return { ok: false, issues };

  const lift = (platform: ThemePlatform, base?: RoleDraft) => {
    const { uploads, colors, candidateSelections } = imported[platform];
    return liftDraftFromPlatform({ ...createEmptyThemeDraft(), uploads, colors, candidateSelections }, platform, base, { knownOtherPlatform: true });
  };
  // 반대 플랫폼을 먼저 올리고 활성 플랫폼을 위에 올린다: 값이 다르면 활성 값이 정본이 되고 반대 값이 shadow로 간다.
  const first = lift(otherPlatform);
  const second = lift(activePlatform, first.draft);

  const shadowed = Object.values(second.draft.shadow ?? {}).reduce((total, shadow) => total + Object.values(shadow ?? {}).reduce((sum, bucket) => sum + Object.keys(bucket ?? {}).length, 0), 0);
  const report: EngineRoleDraftReport = {
    byPlatform: { ios: imported.ios.report, android: imported.android.report },
    missing: allPlatforms.flatMap((platform) => imported[platform].report.missing.map((entry) => ({ platform, ...entry }))),
    shadowed,
  };
  return {
    ok: true,
    draft: second.draft,
    name: pickTemplateName(options.name, manifest.plan.titleKo),
    plan: manifest.plan,
    bubbles: manifest.bubbles,
    report,
    unmapped: [...first.unmapped, ...second.unmapped],
  };
}
