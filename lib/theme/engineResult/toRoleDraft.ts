import { createEmptyThemeDraft } from "@/lib/theme/project/draft";
import { liftDraftFromPlatform, mergePlatformRoleDrafts, type MergeConflict, type RoleDraft, type UnmappedEntry } from "@/lib/theme/role/projection";
import { inheritAndroidSectionTitle } from "@/lib/theme/project/iosSectionTitle";
import type { ThemePlatform } from "@/lib/theme/types";
import { draftColorSeeds } from "@/lib/theme/engineResult/colorIntent";
import type { EngineBubbleMaterials, EngineImageSlot, EngineResultAsset, EngineResultManifest, EngineResultPlan, EngineResultSlot } from "@/lib/theme/engineResult/manifest";
import { importEnginePlatform, pickTemplateName, type EngineImportReport, type EnginePlatformImport } from "@/lib/theme/engineResult/importPlatform";

/**
 * 엔진 결과 매니페스트 → role 정본(`RoleDraft`) 하나(role 모델 단계 2a). 순수 함수; 테스트 픽스처가 편집기 진입에 사용한다.
 *
 * 매니페스트는 두 플랫폼의 슬롯을 모두 담는다. 각 플랫폼을 `importEnginePlatform`으로 읽고,
 * 같은 role의 이미지를 **하나로 합친 뒤**(`unifyImageRoles`) `liftDraftFromPlatform`으로 올려 `mergePlatformRoleDrafts`로 합친다.
 *
 * 같은 에셋 판정과 정본 선택(결정 D):
 * - 두 플랫폼 슬롯의 에셋이 **sha256과 바이트 수**가 같으면 같은 에셋이다(경로·파일명이 달라도). role당 하나만 담고 활성 플랫폼의 항목을 쓴다.
 * - 내용이 다르지만 둘 다 정사각형이고 크기만 다르면(`theme_icon` 144/162, `profile_image_1` 220/240) **큰 쪽이 정본**이다.
 *   줄이는 일은 이 함수가 하지 않는다: 내보내기·미리보기가 한다. `report.needsResize`가 어느 role을 어느 크기로 줄여야 하는지 알려 준다.
 * - 그 밖에 내용이 다르면(크기도 같거나 정사각형이 아님) 활성 플랫폼 값이 정본이고, 반대 값은 정본에 없으므로 `report.conflicts`에 남긴다(조용한 폐기 금지).
 * - 한 플랫폼에만 에셋이 있고 반대 플랫폼은 `missing`/`app-default`이면 반대 플랫폼도 그 에셋을 쓴다(role당 값은 하나). `report.shared`에 남는다.
 * - 색은 두 플랫폼 값이 같으면 하나, 다르면(확정 별칭 P1 등) 활성 값이 정본이고 반대 값은 기존 `shadow`(색 문자열)에 한 번 보관한다.
 * - 말풍선 4종(`bubble-material`)은 여기서 만들지 않는다. 합성 결과는 `compose/roleDraftPatch.ts`가 반영한다.
 *
 * 한쪽에만 있는 role은 그대로 담는다(숨김은 삭제가 아니다). 확정 별칭 P1은 키가 합쳐진다.
 */

export type EngineRoleDraftOptions = {
  /** 정본이 되는 플랫폼(편집 UI가 보여 줄 플랫폼). 같은 에셋이 아니면 이 플랫폼 값이 정본이다. */
  activePlatform: ThemePlatform;
  /** 템플릿 이름. 없으면 기획의 한국어 제목, 그것도 없으면 기본 이름. */
  name?: string;
};

type PixelSize = { width: number; height: number };

export type EngineRoleDraftReport = {
  /** 플랫폼별 읽기 보고. */
  byPlatform: Record<ThemePlatform, EngineImportReport>;
  /** 엔진이 만들지 못한 슬롯(두 플랫폼 합계). */
  missing: { platform: ThemePlatform; slotId: string; role: string; reason: string }[];
  /** 정본이 더 커서 반대 플랫폼 크기로는 줄여야 하는 role. 이 함수는 줄이지 않는다. */
  needsResize: { role: string; canonical: PixelSize & { platform: ThemePlatform }; target: PixelSize & { platform: ThemePlatform } }[];
  /** 한 플랫폼에만 엔진 에셋이 있어 반대 플랫폼도 그것을 쓰는 role. */
  shared: { role: string; from: ThemePlatform; to: ThemePlatform }[];
  /** 내용이 달라 활성 값만 정본에 남은 role. 반대 플랫폼 에셋은 정본에 없다. */
  conflicts: { role: string; active: { platform: ThemePlatform; assetPath: string }; other: { platform: ThemePlatform; assetPath: string } }[];
  /** 합치기 뒤에도 서로 다른 색 외의 값(`mergePlatformRoleDrafts`). 정상 입력에서는 비어 있다. */
  mergeConflicts: MergeConflict[];
  /** 색이 서로 달라 `shadow`에 반대 값이 보관된 role 수. */
  shadowedColors: number;
  /** `colorIntent`에서 무시한 항목과 대비가 낮은 override. 결과는 그대로 적용된다. */
  colorNotes: string[];
};

export type EngineRoleDraftResult =
  | { ok: true; draft: RoleDraft; name: string; plan: EngineResultPlan; bubbles: EngineBubbleMaterials; report: EngineRoleDraftReport; unmapped: UnmappedEntry[] }
  | { ok: false; issues: string[] };

const allPlatforms: readonly ThemePlatform[] = ["ios", "android"];

type ImageSlot = EngineImageSlot;
// 말풍선 재료(`bubble-material`)는 `assetPath`가 없다.
const isImageSlot = (slot: EngineResultSlot | undefined): slot is ImageSlot => slot !== undefined && "assetPath" in slot;

function sizeOf(slot: ImageSlot, asset: EngineResultAsset | undefined): PixelSize {
  return { width: asset?.width ?? slot.size.width, height: asset?.height ?? slot.size.height };
}

/** `files` 안의 바이트가 아니라 매니페스트의 sha256·바이트 수로 판단한다(가져오기 전에 이미 대조된 값). */
function sameAsset(a: EngineResultAsset | undefined, b: EngineResultAsset | undefined) {
  return a !== undefined && b !== undefined && a.sha256 === b.sha256 && a.bytes === b.bytes;
}

/**
 * 같은 role의 이미지를 role당 하나로 맞춘다: 정본 항목을 정해 두 플랫폼 슬롯에 같은 업로드와 선택을 쓴다.
 * 정본 항목은 그 에셋을 가진 플랫폼의 슬롯 ID를 접두로 쓴 업로드 ID를 그대로 갖는다(`startsWith(slot.id:)` 결합은 2b에서 다룬다).
 */
function unifyImageRoles(
  manifest: EngineResultManifest,
  imports: Record<ThemePlatform, EnginePlatformImport>,
  activePlatform: ThemePlatform,
  report: Pick<EngineRoleDraftReport, "needsResize" | "shared" | "conflicts">,
) {
  const otherPlatform: ThemePlatform = activePlatform === "ios" ? "android" : "ios";
  const assets = new Map(manifest.assets.map((asset) => [asset.path, asset]));
  const otherSlots = new Map(manifest.slots[otherPlatform].map((slot) => [slot.role, slot]));

  for (const activeSlot of manifest.slots[activePlatform]) {
    const otherSlot = otherSlots.get(activeSlot.role);
    if (!otherSlot) continue; // 한쪽에만 있는 role은 그대로 둔다.
    const activeImage = isImageSlot(activeSlot) ? activeSlot : undefined;
    const otherImage = isImageSlot(otherSlot) ? otherSlot : undefined;
    if (!activeImage && !otherImage) continue;

    let owner: { platform: ThemePlatform; slot: ImageSlot };
    if (activeImage && otherImage) {
      const activeAsset = assets.get(activeImage.assetPath);
      const otherAsset = assets.get(otherImage.assetPath);
      owner = { platform: activePlatform, slot: activeImage };
      if (!sameAsset(activeAsset, otherAsset)) {
        const a = sizeOf(activeImage, activeAsset);
        const o = sizeOf(otherImage, otherAsset);
        const squares = a.width === a.height && o.width === o.height;
        if (squares && a.width !== o.width) {
          const activeIsLarger = a.width > o.width;
          owner = activeIsLarger ? owner : { platform: otherPlatform, slot: otherImage };
          const small = activeIsLarger ? { platform: otherPlatform, ...o } : { platform: activePlatform, ...a };
          const large = activeIsLarger ? { platform: activePlatform, ...a } : { platform: otherPlatform, ...o };
          report.needsResize.push({ role: activeSlot.role, canonical: large, target: small });
        } else {
          report.conflicts.push({
            role: activeSlot.role,
            active: { platform: activePlatform, assetPath: activeImage.assetPath },
            other: { platform: otherPlatform, assetPath: otherImage.assetPath },
          });
        }
      }
    } else if (activeImage) {
      owner = { platform: activePlatform, slot: activeImage };
      report.shared.push({ role: activeSlot.role, from: activePlatform, to: otherPlatform });
    } else {
      owner = { platform: otherPlatform, slot: otherImage! };
      report.shared.push({ role: activeSlot.role, from: otherPlatform, to: activePlatform });
    }

    const entry = imports[owner.platform].uploads[owner.slot.slotId]?.[0];
    if (!entry) continue;
    for (const [platform, slot] of [[activePlatform, activeSlot], [otherPlatform, otherSlot]] as const) {
      imports[platform].uploads[slot.slotId] = [entry];
      imports[platform].candidateSelections[slot.slotId] = entry.id;
    }
  }
}

/** `files`: 에셋 경로(매니페스트 `assets[].path`) → 바이트. **두 플랫폼**의 `listSlotAssetPaths`가 모두 있어야 한다. */
export function engineResultToRoleDraft(manifest: EngineResultManifest, files: ReadonlyMap<string, Blob>, options: EngineRoleDraftOptions): EngineRoleDraftResult {
  const { activePlatform } = options;
  const otherPlatform: ThemePlatform = activePlatform === "android" ? "ios" : "android";

  const imports = {} as Record<ThemePlatform, EnginePlatformImport>;
  const issues: string[] = [];
  for (const platform of allPlatforms) {
    imports[platform] = importEnginePlatform(manifest, platform, files);
    issues.push(...imports[platform].issues);
  }
  if (issues.length) return { ok: false, issues };

  // 섹션 제목 슬롯이 없던 결과는 iOS 값이 비어 있다. 빈 자동 선택이 Android 값을 덮지 않게 합치기 전에 이어받는다.
  imports.ios = inheritAndroidSectionTitle(imports.ios, imports.android);

  const merging = { needsResize: [], shared: [], conflicts: [] } as Pick<EngineRoleDraftReport, "needsResize" | "shared" | "conflicts">;
  unifyImageRoles(manifest, imports, activePlatform, merging);

  const lift = (platform: ThemePlatform) => {
    const { uploads, colors, candidateSelections } = imports[platform];
    return liftDraftFromPlatform({ ...createEmptyThemeDraft(), uploads, colors, candidateSelections }, platform);
  };
  const active = lift(activePlatform);
  const other = lift(otherPlatform);
  const merged = mergePlatformRoleDrafts(active.draft, other.draft, otherPlatform);

  const report: EngineRoleDraftReport = {
    byPlatform: { ios: imports.ios.report, android: imports.android.report },
    missing: allPlatforms.flatMap((platform) => imports[platform].report.missing.map((entry) => ({ platform, ...entry }))),
    ...merging,
    mergeConflicts: merged.conflicts,
    shadowedColors: Object.keys(merged.draft.shadow ?? {}).length,
    colorNotes: [...new Set([...(manifest.colorIntentNotes ?? []), ...allPlatforms.flatMap((platform) => imports[platform].report.lowContrastOverrides)])],
  };
  const colorSeeds = draftColorSeeds(manifest);
  return {
    ok: true,
    draft: { ...merged.draft, ...(manifest.plan.mode ? { themeMode: manifest.plan.mode } : {}), ...(colorSeeds ? { colorSeeds } : {}) },
    name: pickTemplateName(options.name, manifest.plan.titleKo),
    plan: manifest.plan,
    bubbles: manifest.bubbles,
    report,
    unmapped: [...active.unmapped, ...other.unmapped],
  };
}
