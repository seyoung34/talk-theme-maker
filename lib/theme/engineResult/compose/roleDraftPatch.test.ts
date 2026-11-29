// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { bubbleGeometryToAndroidMarkers, bubbleGeometryToLegacyEdit } from "@/lib/theme/bubbleGeometry";
import { resolveAndroidNinePatchMarkers } from "@/lib/theme/android/export";
import { projectDraftToPlatform } from "@/lib/theme/role/projection";
import { roleToSlot } from "@/lib/theme/role/registry";
import type { BubbleGeometry, ThemePlatform } from "@/lib/theme/types";
import { listSlotAssetPaths, parseEngineResultManifest, type EngineResultManifest } from "../manifest";
import { engineResultToRoleDraft } from "../toRoleDraft";
import { engineResultToUserTemplate } from "../toUserTemplate";
import { defaultSideConfig, toDesignSpec } from "./config";
import { applyDraftPatch, composedBubblesToDraftPatch } from "./draftPatch";
import { bubbleRole, type GeneratedBubble, type GeneratedBubbleSet } from "./dom/generate";
import { composedBubblesToRoleDraft } from "./roleDraftPatch";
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

describe("composedBubblesToRoleDraft: 말풍선 그림 하나(테두리 없는 artwork) + geometry가 정본", () => {
  const manifest = manifestOf("real-sitting-on-edge");
  const base = (active: ThemePlatform) => {
    const result = engineResultToRoleDraft(manifest, bothPlatformFiles(manifest), { activePlatform: active });
    if (!result.ok) throw new Error(result.issues.join("\n"));
    return result.draft;
  };
  const sets = { ios: fakeSet("ios", () => sharedGeometry), android: fakeSet("android", () => sharedGeometry) };

  for (const active of platforms) {
    describe(`활성 ${active}`, () => {
      const before = base(active);
      const draft = composedBubblesToRoleDraft(before, sets.ios);

      it("정본에 role당 말풍선 업로드 하나(iOS artwork)와 geometry·designs·장식 원본이 들어간다", () => {
        for (const role of ["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"] as const) {
          expect(draft.uploads[role]).toHaveLength(1);
          expect(draft.uploads[role]![0]!.file?.name).toBe(`ios-${role}.png`);
          expect(draft.selections[role]).toBe(draft.uploads[role]![0]!.id);
          expect(draft.bubble.geometry[role]).toBeDefined();
          expect(draft.bubble.designs[role]).toBeDefined();
        }
        expect(Object.keys(draft.bubble.decorationSources).sort()).toEqual(["builder-deco-me", "builder-deco-you"]);
        expect(draft.shadow).toBeUndefined();
      });

      it("iOS 투영 = 기존 슬롯 키 경로(업로드·선택·geometry·flipX·designs·장식 원본), 같은 세트라 designs도 같은 객체", () => {
        const imported = engineResultToUserTemplate(manifest, { platform: "ios", files: bothPlatformFiles(manifest) });
        if (!imported.ok) throw new Error(imported.issues.join("\n"));
        const legacy = applyDraftPatch(imported.draft, composedBubblesToDraftPatch(sets.ios, "ios"));
        const projected = projectDraftToPlatform(draft, "ios").draft;
        for (const role of ["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"] as const) {
          const slotId = roleToSlot(role, "ios")!.id;
          expect(summarize({ s: projected.uploads[slotId] }).s).toEqual(summarize({ s: legacy.uploads[slotId] }).s);
          expect(projected.candidateSelections[slotId]).toBe(legacy.candidateSelections[slotId]);
          expect(projected.bubbleGeometry[slotId]).toEqual(legacy.bubbleEdits.geometry[slotId]);
          expect(projected.bubbleDesigns[role]).toBe(legacy.bubbleDesigns?.[role]);
        }
        expect(projected.bubbleFlipX).toEqual(legacy.bubbleEdits.flipX ?? {});
        expect(projected.colors).toEqual(legacy.colors);
        expect(projected.bubbleDecorationSources).toEqual(legacy.bubbleDecorationSources);
      });

      it("Android 투영은 같은 artwork·geometry를 쓴다(다시 그리지 않음). 마커 테두리는 내보낼 때 geometry에서 붙는다", () => {
        const projected = projectDraftToPlatform(draft, "android", { imageSize: () => ({ width: 250, height: 230 }) }).draft;
        for (const role of ["bubble_me_1", "bubble_you_2"] as const) {
          const slotId = roleToSlot(role, "android")!.id;
          // 같은 항목(테두리 없는 iOS artwork). 업로드 ID는 role 접두라 투영하면 이 플랫폼 슬롯 접두로 바뀐다.
          const withoutOwner = (entries: typeof draft.uploads.bubble_me_1) => entries?.map((entry) => ({ ...entry, id: entry.id.replace(/^[^:]+/, "") }));
          expect(withoutOwner(projected.uploads[slotId])).toEqual(withoutOwner(draft.uploads[role]));
          expect(projected.uploads[slotId]![0]!.id.startsWith(`${slotId}:`)).toBe(true);
          expect(projected.candidateSelections[slotId]).toBe(projected.uploads[slotId]![0]!.id);
          expect(projected.bubbleGeometry[slotId]).toEqual(draft.bubble.geometry[role]);
          // 내보내기 경로: 일반 PNG 이름이면 마커 테두리를 새로 붙이고, 마커는 geometry에서 나온다(저장된 markers가 아니다).
          const geometry = draft.bubble.geometry[role]!;
          const exported = resolveAndroidNinePatchMarkers({ geometry, flipX: false } as never, { top: { start: 0, end: 0 }, left: { start: 0, end: 0 }, right: { start: 0, end: 0 }, bottom: { start: 0, end: 0 } }, 250, 230);
          expect(exported).toEqual(bubbleGeometryToAndroidMarkers(geometry, 250, 230));
          expect(projected.bubbleMarkers[slotId]).toEqual(bubbleGeometryToLegacyEdit(geometry, 250, 230).markers);
        }
        expect(projected.uploads[roleToSlot("bubble_me_1", "android")!.id]![0]!.file?.name.endsWith(".9.png")).toBe(false);
      });

      it("kit·색 등 말풍선 밖 값은 그대로다", () => {
        expect(draft.colors).toEqual(before.colors);
        expect(draft.uploads.tab_icon_friends).toEqual(before.uploads.tab_icon_friends);
      });
    });
  }

  it("Android 세트(마커 테두리가 붙은 9-patch)는 정본이 될 수 없다", () => {
    expect(() => composedBubblesToRoleDraft(base("ios"), sets.android)).toThrow("iOS");
  });

  it("입력 RoleDraft를 바꾸지 않는다", () => {
    const before = base("ios");
    const frozen = JSON.stringify(Object.keys(before.uploads).sort());
    composedBubblesToRoleDraft(before, sets.ios);
    expect(JSON.stringify(Object.keys(before.uploads).sort())).toBe(frozen);
    expect(before.bubble.geometry).toEqual({});
  });
});

describe("applyComposedBubblesToRoleDraft", () => {
  it("두 플랫폼을 합성하고 iOS artwork 한 벌만 정본에 반영하며, 한 플랫폼이라도 빠지면 실패를 돌려준다", async () => {
    const compose = vi.fn();
    vi.doMock("./dom/composeEngineBubbles", () => ({ composeEngineBubbles: compose }));
    vi.resetModules();
    const { applyComposedBubblesToRoleDraft } = await import("./applyComposedRoleBubbles");
    const manifest = manifestOf("real-sitting-on-edge");
    const draft = engineResultToRoleDraft(manifest, bothPlatformFiles(manifest), { activePlatform: "android" });
    if (!draft.ok) throw new Error(draft.issues.join("\n"));
    const files = new Map([["art.png", new Blob(["x"])]]);

    compose.mockResolvedValueOnce({ ok: false, issues: ["bad"], diagnostics: [] });
    expect(await applyComposedBubblesToRoleDraft(draft.draft, manifest, files)).toEqual({ ok: false, issues: ["bad"], diagnostics: [] });
    expect(compose.mock.calls[0][2]).toEqual({ platforms: ["ios", "android"] });
    expect(await compose.mock.calls[0][1]("art.png")).toBe(files.get("art.png"));

    compose.mockResolvedValueOnce({ ok: true, platforms: { ios: fakeSet("ios", () => sharedGeometry) }, diagnostics: [] });
    expect(await applyComposedBubblesToRoleDraft(draft.draft, manifest, files)).toMatchObject({ ok: false });

    compose.mockResolvedValueOnce({ ok: true, platforms: { ios: fakeSet("ios", () => sharedGeometry), android: fakeSet("android", () => sharedGeometry) }, diagnostics: [] });
    const done = await applyComposedBubblesToRoleDraft(draft.draft, manifest, files);
    expect(done.ok).toBe(true);
    if (done.ok) expect(done.draft.uploads.bubble_me_1?.[0]?.file?.name).toBe("ios-bubble_me_1.png");
    vi.doUnmock("./dom/composeEngineBubbles");
  });
});
