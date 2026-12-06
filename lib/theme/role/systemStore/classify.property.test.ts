import { describe, expect, it } from "vitest";
import { projectSystemStoreDraft } from "@/lib/theme/role/systemStore/projection";
import { allCanonicalRoles, isBubbleRole, roleToSlot } from "@/lib/theme/role/registry";
import { classifyBundleVariants, composeRoleDraft } from "@/lib/theme/role/systemStore/classify";
import { bundleOf, deepFreeze, makeRow, squareGeometry, type ImageSpec, type RowSpec } from "@/lib/theme/role/systemStore/testFixtures";
import type { BubbleGeometry, ThemePlatform } from "@/lib/theme/types";

/** 속성 테스트: 무작위(고정 시드) 합성 variant 쌍에서 라운드트립과 id·경로·catalog 좌표의 비트 보존이 항상 성립한다. 새 의존성 없이 시드 PRNG만 쓴다. */
function mulberry32(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const platforms: ThemePlatform[] = ["android", "ios"];
const rolesOn = (platform: ThemePlatform, kinds: string[]) =>
  allCanonicalRoles().filter((role) => {
    const slot = roleToSlot(role, platform);
    return slot && kinds.includes(slot.kind);
  });

const geometries: BubbleGeometry[] = [squareGeometry, { stretch: { x: 3, y: 4 }, contentInsets: { top: 1, right: 2, bottom: 3, left: 4 } }];
const palette = ["#FF000000", "#FFFFFFFF", "#80123456", "#FF00FF00"];
const sizes: ImageSpec["size"][] = [undefined, 64, 64, 128, { width: 100, height: 40 }];

function randomSpec(random: () => number, platform: ThemePlatform, variantId: string): RowSpec {
  const pick = <T,>(list: readonly T[]) => list[Math.floor(random() * list.length)]!;
  const chance = (probability: number) => random() < probability;
  const spec: RowSpec = { colors: {}, images: {}, geometry: {}, flipX: {}, selections: {} };
  for (const role of rolesOn(platform, ["color"])) if (chance(0.35)) spec.colors![role] = pick(palette);
  for (const role of rolesOn(platform, ["image", "ninepatch"])) {
    if (!chance(0.3)) continue;
    const images: ImageSpec[] = [];
    const count = 1 + Math.floor(random() * 2);
    for (let index = 0; index < count; index += 1) {
      images.push({
        n: `${Math.floor(random() * 1e6)}`,
        // 같은 에셋 풀(작게)에서 뽑아 sameAsset·differs가 모두 생기게 한다.
        ...(chance(0.7) ? { catalog: { assetId: `asset-${Math.floor(random() * 3)}` } } : { storagePath: `system-templates/${variantId}/revisions/r/${role}/${Math.floor(random() * 1e6)}.png` }),
        size: pick(sizes),
      });
    }
    spec.images![role] = images;
    if (isBubbleRole(role) && chance(0.6)) spec.geometry![role] = pick(geometries);
    if (chance(0.15)) spec.flipX![role] = true;
  }
  return spec;
}

/** 분류기 코드를 쓰지 않는 독립 수집기: 값 트리에서 id·storagePath·assetId 문자열을 모은다. */
function identities(value: unknown, out: string[] = []): string[] {
  if (Array.isArray(value)) value.forEach((child) => identities(child, out));
  else if (typeof value === "object" && value !== null) {
    for (const [key, child] of Object.entries(value)) {
      if (typeof child === "string" && ["id", "storagePath", "assetId", "originalStoragePath", "legacyStoragePath"].includes(key)) out.push(`${key}=${child}`);
      else identities(child, out);
    }
  }
  return out;
}

const seed = 20261201;
const iterations = 300;

describe("classifyBundleVariants 속성 테스트(고정 시드 300건)", () => {
  it("라운드트립과 식별자 비트 보존이 항상 성립하고 base·overrides가 겹치지 않는다", () => {
    const random = mulberry32(seed);
    let withBoth = 0;
    let withSameAsset = 0;
    for (let iteration = 0; iteration < iterations; iteration += 1) {
      // 실패하면 어느 케이스인지 알 수 있게 시드·번호를 메시지에 남긴다(같은 시드면 같은 케이스가 같은 번호로 다시 나온다).
      const label = `seed ${seed} case ${iteration}`;
      const pairing = random();
      const rows = platforms
        .filter((platform) => pairing < 0.8 || platform === (pairing < 0.9 ? "android" : "ios"))
        .map((platform) => makeRow(platform, { ...randomSpec(random, platform, `v-${iteration}-${platform}`), id: `v-${iteration}-${platform}` }));
      deepFreeze(rows);
      const before = JSON.stringify(rows);
      const result = classifyBundleVariants({ bundle: bundleOf(`b-${iteration}`), variants: rows });
      expect(JSON.stringify(rows), `${label}: 입력이 바뀜`).toBe(before);
      expect(JSON.stringify(classifyBundleVariants({ bundle: bundleOf(`b-${iteration}`), variants: rows }).entries), `${label}: 같은 입력에 다른 결과`).toBe(JSON.stringify(result.entries));
      if (rows.length === 2) withBoth += 1;
      if (result.entries.some((entry) => entry.class === "sameAsset")) withSameAsset += 1;

      for (const row of rows) {
        const platform = row.platform as ThemePlatform;
        expect(result.roundTrip[platform], `${label} ${platform}`).toEqual({ platform, ok: true, mismatches: [], identityPreserved: true });
        const projected = projectSystemStoreDraft(composeRoleDraft(result.base, result.overrides[platform]), platform, result.ids[platform]!);
        expect(identities(projected.remoteUploadRefs).sort(), `${label} ${platform}: 식별자`).toEqual(identities(row.upload_refs).sort());
        expect(projected.remoteUploadRefs, `${label} ${platform}: remoteUploadRefs`).toEqual(row.upload_refs);
      }
      // 한 값은 base 아니면 한 플랫폼 overrides(또는 양쪽 overrides)에만 있다. base와 overrides가 같은 키를 갖지 않는다.
      for (const platform of platforms) {
        expect(Object.keys(result.base.remoteUploadRefs).filter((role) => role in result.overrides[platform].remoteUploadRefs), `${label} ${platform}: base/overrides 이미지 겹침`).toEqual([]);
        expect(Object.keys(result.base.colors).filter((role) => role in result.overrides[platform].colors), `${label} ${platform}: base/overrides 색 겹침`).toEqual([]);
      }
    }
    // 생성기가 두 플랫폼 쌍과 같은 에셋 쌍을 실제로 만들었는지(빈 통과 방지).
    expect(withBoth).toBeGreaterThan(150);
    expect(withSameAsset).toBeGreaterThan(10);
    // 이 테스트는 CPU를 많이 쓴다: 혼자 돌면 약 1.5초, 전체 스위트가 병렬로 돌면 5~6초까지 늘어 기본 5초 제한에 걸린 적이 있다(단언 실패가 아니라 시간 초과였다).
  }, 120_000);
});
