// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { bubbleGeometryToLegacyEdit } from "@/lib/theme/bubbleGeometry";
import { projectDraftToPlatform } from "@/lib/theme/role/projection";
import { roleToSlot } from "@/lib/theme/role/registry";
import type { BubbleGeometry, ThemePlatform } from "@/lib/theme/types";
import { listSlotAssetPaths, parseEngineResultManifest, type EngineResultManifest } from "../manifest";
import { engineResultToRoleDraft } from "../toRoleDraft";
import { engineResultToUserTemplate } from "../toUserTemplate";
import { defaultSideConfig, toDesignSpec } from "./config";
import { applyDraftPatch, composedBubblesToDraftPatch } from "./draftPatch";
import { bubbleRole, type GeneratedBubble, type GeneratedBubbleSet } from "./dom/generate";
import { composedSetsToRoleDraft } from "./roleDraftPatch";
import type { BubbleSide, BubbleVariant } from "./types";

/**
 * 합성 결과를 role 정본에 반영한 뒤 각 플랫폼으로 투영한 값이, 기존 슬롯 키 경로
 * (`engineResultToUserTemplate` + `composedBubblesToDraftPatch` + `applyDraftPatch`)와 같은지 본다.
 * 캔버스 합성은 하지 않는다(가짜 세트). 합성 자체는 `composeEngineBubbles.test.ts`와 브라우저 스크립트의 몫이다.
 */

const golden = JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures", "factory-golden.json"), "utf8")) as {
  baseManifest: Record<string, unknown>;
  cases: { name: string; plan: unknown; bubbles: Record<string, unknown> }[];
};

function manifestOf(name: string): EngineResultManifest {
  const item = golden.cases.find((entry) => entry.name === name)!;
  const parsed = parseEngineResultManifest({ ...golden.baseManifest, plan: item.plan, bubbles: structuredClone(item.bubbles) });
  if (!parsed.ok) throw new Error(parsed.issues.join("\n"));
  return parsed.manifest;
}

const platforms: ThemePlatform[] = ["ios", "android"];
const sharedGeometry: BubbleGeometry = { stretch: { x: 40, y: 30 }, contentInsets: { top: 10, right: 12, bottom: 10, left: 12 } };

function fakeBubble(platform: ThemePlatform, side: BubbleSide, variant: BubbleVariant, geometry: BubbleGeometry): GeneratedBubble {
  const role = bubbleRole(side, variant);
  const file = new File(["png"], `${platform}-${role}.png`, { type: "image/png" });
  return {
    role, side, variant, file, geometry,
    asset: {
      platform, role, variant, file, geometry,
      ...(platform === "android" ? { markers: { top: [[1, 2]], left: [[1, 2]], right: [[1, 2]], bottom: [[1, 2]] } as never, insets: geometry.contentInsets, stretch: geometry.stretch } : {}),
    },
    warnings: [], geometryErrors: [], assetWarnings: [],
    fit: { canvasBefore: { width: 250, height: 230 }, canvasAfter: { width: 250, height: 230 }, stretchSource: "auto" },
  };
}

function fakeSet(platform: ThemePlatform, geometryOf: (platform: ThemePlatform) => BubbleGeometry): GeneratedBubbleSet {
  const decorationFile = { me: new File(["d"], "deco-me.png"), you: new File(["d"], "deco-you.png") };
  const recipes = { me: toDesignSpec("me", { ...defaultSideConfig("me"), decorationFile: decorationFile.me }), you: toDesignSpec("you", { ...defaultSideConfig("you"), decorationFile: decorationFile.you }) };
  const decorationSources = { me: { "builder-deco-me": decorationFile.me }, you: { "builder-deco-you": decorationFile.you } };
  return {
    bubbles: (["me", "you"] as const).flatMap((side) => (["first", "group"] as const).map((variant) => fakeBubble(platform, side, variant, geometryOf(platform)))),
    recipes, decorationSources, textColor: { me: "#000000", you: "#000000" },
  };
}

function bothPlatformFiles(manifest: EngineResultManifest) {
  const sizes = new Map(manifest.assets.map((asset) => [asset.path, asset.bytes]));
  return new Map(platforms.flatMap((platform) => listSlotAssetPaths(manifest, platform)).map((p) => [p, new Blob([new Uint8Array(sizes.get(p) ?? 0)])]));
}

const summarize = (uploads: Record<string, { id: string; file?: File; source?: string }[] | undefined>) =>
  Object.fromEntries(Object.entries(uploads).map(([slotId, entries]) => [slotId, (entries ?? []).map((entry) => ({ id: entry.id, name: entry.file?.name, size: entry.file?.size, source: entry.source }))]));

describe("composedSetsToRoleDraft: 말풍선 합성 결과를 RoleDraft.bubble에 반영", () => {
  const manifest = manifestOf("real-sitting-on-edge");
  const base = (active: ThemePlatform) => {
    const result = engineResultToRoleDraft(manifest, bothPlatformFiles(manifest), { activePlatform: active });
    if (!result.ok) throw new Error(result.issues.join("\n"));
    return result.draft;
  };
  const legacyWithBubbles = (platform: ThemePlatform, sets: Record<ThemePlatform, GeneratedBubbleSet>) => {
    const imported = engineResultToUserTemplate(manifest, { platform, files: bothPlatformFiles(manifest) });
    if (!imported.ok) throw new Error(imported.issues.join("\n"));
    return applyDraftPatch(imported.draft, composedBubblesToDraftPatch(sets[platform], platform));
  };

  /** 레시피의 생성 시각은 세트를 만든 순간의 값이라 플랫폼 세트마다 다르다(`checkComposedBubbles`도 비교에서 뺀다). */
  const stripTimes = (spec: unknown) => JSON.parse(JSON.stringify(spec, (key, value) => (key === "createdAt" || key === "updatedAt" ? undefined : value)));

  for (const active of platforms) {
    describe(`활성 ${active}`, () => {
      const sets = { ios: fakeSet("ios", () => sharedGeometry), android: fakeSet("android", () => sharedGeometry) };
      const draft = composedSetsToRoleDraft(base(active), sets, active);

      for (const platform of platforms) {
        it(`${platform} 투영 = 기존 슬롯 키 경로(업로드·선택·geometry·flipX·designs·장식 원본)`, () => {
          const legacy = legacyWithBubbles(platform, sets);
          const projected = projectDraftToPlatform(draft, platform).draft;
          expect(summarize(projected.uploads)).toEqual(summarize(legacy.uploads));
          expect(projected.candidateSelections).toEqual(legacy.candidateSelections);
          expect(projected.bubbleGeometry).toEqual(legacy.bubbleEdits.geometry);
          expect(Object.keys(projected.bubbleGeometry)).toHaveLength(4);
          expect(projected.bubbleFlipX).toEqual(legacy.bubbleEdits.flipX ?? {});
          expect(projected.colors).toEqual(legacy.colors);
          // designs는 role 키 하나라 플랫폼 구분이 없다: 활성 플랫폼 세트의 레시피가 정본이고 다른 플랫폼 세트와는 생성 시각만 다르다.
          expect(Object.keys(projected.bubbleDesigns).sort()).toEqual(Object.keys(legacy.bubbleDesigns ?? {}).sort());
          for (const [role, spec] of Object.entries(legacy.bubbleDesigns ?? {})) expect(stripTimes(projected.bubbleDesigns[role as keyof typeof projected.bubbleDesigns])).toEqual(stripTimes(spec));
          // 장식 원본은 레이어 ID 키(플랫폼 구분 없음). 가짜 세트는 플랫폼마다 File을 따로 만드므로 이름으로 비교한다.
          const names = (sources: Record<string, File | undefined>) => Object.fromEntries(Object.entries(sources).map(([id, file]) => [id, file?.name]));
          expect(names(projected.bubbleDecorationSources)).toEqual(names(legacy.bubbleDecorationSources ?? {}));
        });
      }

      it("geometry는 레시피에서 나와 두 플랫폼이 같으므로 정본 하나, 말풍선 그림은 플랫폼마다 달라 shadow에 한 번 보관된다", () => {
        const other = active === "ios" ? "android" : "ios";
        const slotId = roleToSlot("bubble_me_1", active)!.id;
        expect(draft.bubble.geometry.bubble_me_1).toEqual(legacyWithBubbles(active, sets).bubbleEdits.geometry[slotId]);
        expect(draft.shadow?.[other]?.geometry).toBeUndefined();
        expect(draft.uploads.bubble_me_1?.[0]?.file?.name).toBe(`${active}-bubble_me_1.png`);
        expect(draft.shadow?.[other]?.uploads?.bubble_me_1?.[0]?.file?.name).toBe(`${other}-bubble_me_1.png`);
      });
    });
  }

  it("markers·insets·stretch는 저장하지 않는 파생값이다: 정본에 없고, 그림 크기를 주면 geometry에서 다시 만들어진다", () => {
    const sets = { ios: fakeSet("ios", () => sharedGeometry), android: fakeSet("android", () => sharedGeometry) };
    const draft = composedSetsToRoleDraft(base("android"), sets, "android");
    const slotId = roleToSlot("bubble_me_1", "android")!.id;
    const legacy = legacyWithBubbles("android", sets);
    // 기존 경로는 Android 에셋이 가진 markers·insets·stretch를 함께 쓴다. 정본에는 이 필드들이 없다.
    expect(legacy.bubbleEdits.markers[slotId]).toBeDefined();
    expect(Object.keys(draft)).not.toContain("markers");
    expect(projectDraftToPlatform(draft, "android").draft.bubbleMarkers).toEqual({});
    const derived = projectDraftToPlatform(draft, "android", { imageSize: () => ({ width: 250, height: 230 }) }).draft;
    const expected = bubbleGeometryToLegacyEdit(draft.bubble.geometry.bubble_me_1!, 250, 230);
    expect(derived.bubbleInsets[slotId]).toEqual(expected.insets);
    expect(derived.bubbleStretch[slotId]).toEqual(expected.stretch);
    expect(derived.bubbleMarkers[slotId]).toEqual(expected.markers);
  });

  it("입력 RoleDraft를 바꾸지 않고, 말풍선 외 값(색·kit 업로드)은 그대로 둔다", () => {
    const before = base("ios");
    const frozen = JSON.stringify(Object.keys(before.uploads).sort());
    const sets = { ios: fakeSet("ios", () => sharedGeometry), android: fakeSet("android", () => sharedGeometry) };
    const after = composedSetsToRoleDraft(before, sets, "ios");
    expect(JSON.stringify(Object.keys(before.uploads).sort())).toBe(frozen);
    expect(before.bubble.geometry).toEqual({});
    expect(after.colors).toEqual(before.colors);
    const kitRole = "tab_icon_friends";
    expect(after.uploads[kitRole]).toEqual(before.uploads[kitRole]);
    expect(after.shadow?.android?.uploads?.[kitRole]).toEqual(before.shadow?.android?.uploads?.[kitRole]);
  });

  it("한 플랫폼 세트만 주면 그 플랫폼만 바뀐다", () => {
    const before = base("ios");
    const after = composedSetsToRoleDraft(before, { ios: fakeSet("ios", () => sharedGeometry) }, "ios");
    expect(projectDraftToPlatform(after, "ios").draft.bubbleGeometry).not.toEqual({});
    expect(projectDraftToPlatform(after, "android").draft.bubbleGeometry).toEqual({});
  });
});

describe("applyComposedBubblesToRoleDraft", () => {
  it("두 플랫폼을 합성해 반영하고, 한 플랫폼이라도 빠지면 실패를 돌려준다", async () => {
    const compose = vi.fn();
    vi.doMock("./dom/composeEngineBubbles", () => ({ composeEngineBubbles: compose }));
    vi.resetModules();
    const { applyComposedBubblesToRoleDraft } = await import("./applyComposedRoleBubbles");
    const manifest = manifestOf("real-sitting-on-edge");
    const draft = engineResultToRoleDraft(manifest, bothPlatformFiles(manifest), { activePlatform: "ios" });
    if (!draft.ok) throw new Error(draft.issues.join("\n"));
    const files = new Map([["art.png", new Blob(["x"])]]);

    compose.mockResolvedValueOnce({ ok: false, issues: ["bad"], diagnostics: [] });
    expect(await applyComposedBubblesToRoleDraft(draft.draft, manifest, files, "ios")).toEqual({ ok: false, issues: ["bad"], diagnostics: [] });
    expect(compose.mock.calls[0][2]).toEqual({ platforms: ["ios", "android"] });
    expect(await compose.mock.calls[0][1]("art.png")).toBe(files.get("art.png"));

    compose.mockResolvedValueOnce({ ok: true, platforms: { ios: fakeSet("ios", () => sharedGeometry) }, diagnostics: [] });
    expect(await applyComposedBubblesToRoleDraft(draft.draft, manifest, files, "ios")).toMatchObject({ ok: false });

    compose.mockResolvedValueOnce({ ok: true, platforms: { ios: fakeSet("ios", () => sharedGeometry), android: fakeSet("android", () => sharedGeometry) }, diagnostics: [] });
    const done = await applyComposedBubblesToRoleDraft(draft.draft, manifest, files, "ios");
    expect(done.ok).toBe(true);
    if (done.ok) expect(Object.keys(done.draft.bubble.geometry).sort()).toEqual(["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"]);
    vi.doUnmock("./dom/composeEngineBubbles");
  });
});
