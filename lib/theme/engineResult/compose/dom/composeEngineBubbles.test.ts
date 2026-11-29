// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseEngineResultManifest, type EngineResultManifest } from "../../manifest";
import type { ThemePlatform } from "@/lib/theme/types";
import { toDesignSpec } from "../config";
import { applyDraftPatch, composedBubblesToDraftPatch } from "../draftPatch";
import type { LoadedArtwork } from "../planEngineBubbles";
import type { BubbleSide, BubbleVariant } from "../types";
import { createImage, drawEllipse } from "../stretch/testImages";
import { engineResultToUserTemplate } from "../../toUserTemplate";
import { checkComposedBubbles, composeEngineBubbles, type ComposeDomAdapter } from "./composeEngineBubbles";
import { bubbleRole, type GeneratedBubble, type GeneratedBubbleSet } from "./generate";
import { applyBubbleDesignToDraft } from "@/lib/theme/project/applyBubbleDesign";
import { createEmptyThemeDraft } from "@/lib/theme/project/draft";
import { getThemeSlots } from "@/lib/theme/templates";

/**
 * 가짜 DOM 접점(`ComposeDomAdapter`)으로 조립 흐름만 본다. **캔버스 합성 자체는 여기서 시험하지 않는다**(happy-dom에는 canvas가 없다).
 * 실제 브라우저에서 factory와 같은 결과가 나오는지는 `scripts/verify-compose-browser.mjs`가 본다.
 */

const golden = JSON.parse(readFileSync(path.join(import.meta.dirname, "..", "fixtures", "factory-golden.json"), "utf8")) as {
  baseManifest: Record<string, unknown>;
  cases: { name: string; plan: unknown; bubbles: Record<string, unknown> }[];
};

function manifestOf(name: string, patch: (bubbles: Record<string, unknown>) => Record<string, unknown> = (b) => b): EngineResultManifest {
  const item = golden.cases.find((entry) => entry.name === name)!;
  const assets = golden.baseManifest.assets as { path: string; assetId: string }[];
  const partner = assets.find((asset) => asset.path === "processed/partner-1.png")!;
  const more = [2, 3].map((n) => ({ ...partner, path: `processed/partner-${n}.png`, assetId: `partner-${n}` }));
  const parsed = parseEngineResultManifest({ ...golden.baseManifest, assets: [...assets, ...more], plan: item.plan, bubbles: patch(structuredClone(item.bubbles)) });
  if (!parsed.ok) throw new Error(parsed.issues.join("\n"));
  return parsed.manifest;
}

const mask = createImage(120, 100);
drawEllipse(mask, 50, 62, 40, 26, [200, 140, 90]);
drawEllipse(mask, 78, 30, 18, 22, [200, 140, 90]);

function fakeBubble(platform: ThemePlatform, side: BubbleSide, variant: BubbleVariant): GeneratedBubble {
  const role = bubbleRole(side, variant);
  const file = new File(["png"], `${role}.png`, { type: "image/png" });
  const geometry = { stretch: { x: 40, y: 30 }, contentInsets: { top: 10, right: 12, bottom: 10, left: 12 } };
  return {
    role, side, variant, file, geometry,
    asset: { platform, role, variant, file, geometry, ...(platform === "android" ? { markers: { top: [[1, 2]], left: [[1, 2]], right: [[1, 2]], bottom: [[1, 2]] } as never, insets: geometry.contentInsets, stretch: geometry.stretch } : {}) },
    warnings: [], geometryErrors: [], assetWarnings: [],
    fit: { canvasBefore: { width: 250, height: 230 }, canvasAfter: { width: 250, height: 230 }, stretchSource: "auto" },
  };
}

function fakeSet(configs: Parameters<ComposeDomAdapter["generateBubbleSet"]>[0], platform: ThemePlatform): GeneratedBubbleSet {
  const recipes = { me: toDesignSpec("me", configs.me), you: toDesignSpec("you", configs.you) };
  return {
    bubbles: (["me", "you"] as const).flatMap((side) => (["first", "group"] as const).map((variant) => fakeBubble(platform, side, variant))),
    recipes,
    decorationSources: { me: configs.me.decorationFile ? { "builder-deco-me": configs.me.decorationFile } : {}, you: configs.you.decorationFile ? { "builder-deco-you": configs.you.decorationFile } : {} },
    textColor: { me: "#000000", you: "#000000" },
  };
}

function fakeDom(calls: { read: string[]; generate: ThemePlatform[] }, override?: (set: GeneratedBubbleSet, platform: ThemePlatform) => GeneratedBubbleSet): ComposeDomAdapter {
  return {
    async readArtwork(blob, name): Promise<LoadedArtwork> {
      calls.read.push(name);
      return { file: new File([blob], name, { type: "image/png" }), size: { width: 120, height: 100 }, mask };
    },
    async generateBubbleSet(configs, platform, options) {
      expect(options).toEqual({ autoFit: true });
      calls.generate.push(platform);
      const set = fakeSet(configs, platform);
      return override ? override(set, platform) : set;
    },
  };
}

const blob = new Blob(["png"], { type: "image/png" });
const loadAll = async () => blob;

describe("composeEngineBubbles", () => {
  it("reads only the character and the applied partner named by the manifest, then generates both platforms with autoFit", async () => {
    const calls = { read: [] as string[], generate: [] as ThemePlatform[] };
    const loaded: string[] = [];
    const manifest = manifestOf("real-sitting-on-edge", (b) => ({ ...b, partnerPath: "processed/partner-2.png" }));
    const result = await composeEngineBubbles(manifest, async (p) => (loaded.push(p), blob), { dom: fakeDom(calls) });
    expect(result.ok).toBe(true);
    // partner-1(옛)·partner-3(마지막)은 매니페스트가 가리키지 않으므로 읽지 않는다.
    expect(loaded.sort()).toEqual(["processed/mascot-1.png", "processed/partner-2.png"]);
    expect(calls.generate.sort()).toEqual(["android", "ios"]);
    if (!result.ok) return;
    expect(Object.keys(result.platforms).sort()).toEqual(["android", "ios"]);
    expect(result.platforms.ios!.bubbles.map((b) => b.role)).toEqual(["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"]);
    expect(result.planned.preset).toBe("corner-companion");
  });

  it("composes only the requested platforms", async () => {
    const calls = { read: [] as string[], generate: [] as ThemePlatform[] };
    const result = await composeEngineBubbles(manifestOf("real-sitting-on-edge"), loadAll, { platforms: ["android"], dom: fakeDom(calls) });
    expect(calls.generate).toEqual(["android"]);
    expect(result.ok && Object.keys(result.platforms)).toEqual(["android"]);
  });

  it("carries the forced-generated diagnostic of a demo result", async () => {
    const result = await composeEngineBubbles(manifestOf("demo-default"), loadAll, { dom: fakeDom({ read: [], generate: [] }) });
    expect(result.ok).toBe(true);
    expect(result.diagnostics.map((item) => item.code)).toContain("generated-forced");
  });

  it("fails without generating when an image is missing or unreadable", async () => {
    const calls = { read: [] as string[], generate: [] as ThemePlatform[] };
    const noCharacter = await composeEngineBubbles(manifestOf("real-sitting-on-edge"), async (p) => (p.includes("mascot") ? undefined : blob), { dom: fakeDom(calls) });
    expect(noCharacter.ok).toBe(false);
    const noPartner = await composeEngineBubbles(manifestOf("real-sitting-on-edge"), async (p) => (p.includes("partner") ? undefined : blob), { dom: fakeDom(calls) });
    expect(noPartner.ok).toBe(false);
    const broken = await composeEngineBubbles(manifestOf("real-sitting-on-edge"), loadAll, { dom: { ...fakeDom(calls), readArtwork: async () => { throw new Error("decode"); } } });
    expect(broken).toMatchObject({ ok: false, issues: [expect.stringContaining("decode")] });
    expect(calls.generate).toEqual([]);
  });

  it("does not compose an integrated result", async () => {
    const separated = manifestOf("real-sitting-on-edge");
    const result = await composeEngineBubbles({ ...separated, bubbles: { ...separated.bubbles, mode: "integrated" } }, loadAll, { dom: fakeDom({ read: [], generate: [] }) });
    expect(result.ok).toBe(false);
  });

  it("refuses the whole result when a bubble has no safe stretch point (factory's upload gate)", async () => {
    const result = await composeEngineBubbles(manifestOf("real-sitting-on-edge"), loadAll, {
      dom: fakeDom({ read: [], generate: [] }, (set, platform) => {
        if (platform === "android") set.bubbles[0]!.fit = { ...set.bubbles[0]!.fit, stretchSource: "center", blockerSummary: "막힘" };
        return set;
      }),
    });
    expect(result).toMatchObject({ ok: false, issues: [expect.stringContaining("Android bubble_me_1: 안전한 확장점")] });
  });
});

describe("checkComposedBubbles", () => {
  const configsOf = async () => {
    const result = await composeEngineBubbles(manifestOf("real-sitting-on-edge"), loadAll, { dom: fakeDom({ read: [], generate: [] }) });
    if (!result.ok) throw new Error(result.issues.join());
    return result.platforms as Required<typeof result.platforms>;
  };

  it("passes matching platforms", async () => {
    const sets = await configsOf();
    expect(checkComposedBubbles(sets)).toEqual([]);
  });

  it.each([
    ["geometry errors", (b: GeneratedBubble) => { b.geometryErrors = ["bad"]; }, "말풍선 영역"],
    ["clamped by the max canvas", (b: GeneratedBubble) => { b.fit = { ...b.fit, clampedBy: "max-canvas" }; }, "캔버스를 벗어납니다"],
    ["asset warnings", (b: GeneratedBubble) => { b.assetWarnings = ["Missing tail artwork."]; }, "장식이나 안전한 배치"],
    ["an empty PNG", (b: GeneratedBubble) => { b.file = new File([], "x.png", { type: "image/png" }); }, "PNG를 생성하지 못했습니다"],
  ])("rejects %s", async (_name, mutate, text) => {
    const sets = await configsOf();
    mutate(sets.ios.bubbles[2]!);
    expect(checkComposedBubbles(sets).join("\n")).toContain(text);
  });

  it("rejects platforms whose recipe or geometry differ", async () => {
    const sets = await configsOf();
    sets.android.recipes.me = { ...sets.android.recipes.me, design: { ...sets.android.recipes.me.design, radius: 99 } };
    sets.android.bubbles[1]!.geometry = { stretch: { x: 1, y: 1 }, contentInsets: { top: 0, right: 0, bottom: 0, left: 0 } };
    const issues = checkComposedBubbles(sets).join("\n");
    expect(issues).toContain("플랫폼별 레시피가 다릅니다");
    expect(issues).toContain("bubble_me_2: 플랫폼별 영역이 다릅니다");
  });

  it("ignores creation timestamps when comparing recipes", async () => {
    const sets = await configsOf();
    sets.android.recipes.you = { ...sets.android.recipes.you, createdAt: 1, updatedAt: 2 };
    expect(checkComposedBubbles(sets)).toEqual([]);
  });
});

describe("composedBubblesToDraftPatch", () => {
  it("applies a builder result without mutating unrelated editor state", async () => {
    const result = await composeEngineBubbles(manifestOf("real-sitting-on-edge"), loadAll, { platforms: ["android"], dom: fakeDom({ read: [], generate: [] }) });
    if (!result.ok) throw new Error(result.issues.join());
    const set = result.platforms.android!;
    const bubble = set.bubbles[0];
    const slots = getThemeSlots("android");
    const slot = slots.find((s) => s.role === bubble.role)!;
    const draft = createEmptyThemeDraft();
    draft.colors.other = "#123456";
    draft.bubbleFlipX[slot.id] = true;
    const next = applyBubbleDesignToDraft(draft, slot, slots, { asset: bubble.asset, spec: set.recipes[bubble.side], warnings: [] }, set.decorationSources[bubble.side], 123);
    expect(next.uploads[slot.id]?.[0].file).toBe(bubble.file);
    expect(next.candidateSelections[slot.id]).toBe(next.uploads[slot.id]?.[0].id);
    expect(next.bubbleFlipX[slot.id]).toBeUndefined();
    expect(next.colors.other).toBe("#123456");
    expect(draft.uploads[slot.id]).toBeUndefined();
    expect(draft.bubbleFlipX[slot.id]).toBe(true);
  });

  it("keeps sources of an existing variant recipe used by the paired slot", async () => {
    const result = await composeEngineBubbles(manifestOf("real-sitting-on-edge"), loadAll, { platforms: ["ios"], dom: fakeDom({ read: [], generate: [] }) });
    if (!result.ok) throw new Error(result.issues.join());
    const set = result.platforms.ios!;
    const bubble = set.bubbles[0];
    const slot = getThemeSlots("ios").find((s) => s.role === bubble.role)!;
    const draft = createEmptyThemeDraft();
    const source = new File(["source"], "old.png");
    const spec = set.recipes[bubble.side];
    draft.bubbleDesigns[slot.role] = { ...spec, design: { ...spec.design, decorations: [{ id: "shared", offsetX: 0, offsetY: 0, scale: 1, flipX: false }], variants: { group: { decorations: [] } } } };
    draft.bubbleDecorationSources.shared = source;
    const next = applyBubbleDesignToDraft(draft, slot, getThemeSlots("ios"), { asset: bubble.asset, spec, warnings: [] }, {}, 123);
    expect(next.bubbleDecorationSources.shared).toBe(source);
  });
  it.each(["ios", "android"] as const)("fills the four %s bubble slots the way applyBubbleDesign does", async (platform) => {
    const result = await composeEngineBubbles(manifestOf("real-sitting-on-edge"), loadAll, { dom: fakeDom({ read: [], generate: [] }) });
    if (!result.ok) throw new Error(result.issues.join());
    const set = result.platforms[platform]!;
    const patch = composedBubblesToDraftPatch(set, platform);
    const slotIds = Object.keys(patch.uploads);
    expect(slotIds).toHaveLength(4);
    for (const bubble of set.bubbles) {
      const slotId = slotIds.find((id) => patch.uploads[id]![0]!.file === bubble.file)!;
      expect(slotId).toBeDefined();
      expect(patch.candidateSelections[slotId]).toBe(patch.uploads[slotId]![0]!.id);
      expect(patch.uploads[slotId]![0]!.source).toBe("user");
      expect(patch.bubbleEdits.geometry[slotId]).toEqual({ stretch: expect.any(Object), contentInsets: expect.any(Object) });
      expect(Boolean(patch.bubbleEdits.markers[slotId])).toBe(platform === "android");
      expect(patch.bubbleDesigns[bubble.role]).toBe(set.recipes[bubble.side]);
    }
    expect(Object.keys(patch.bubbleDecorationSources).sort()).toEqual(["builder-deco-me", "builder-deco-you"]);
  });

  it("merges into an engine draft without touching other slots, and keeps the engine import's bubble-material slots empty before the merge", async () => {
    const manifest = manifestOf("real-sitting-on-edge");
    const files = new Map(manifest.assets.map((asset) => [asset.path, new Blob([new Uint8Array(asset.bytes)], { type: asset.mediaType })]));
    const imported = engineResultToUserTemplate(manifest, { platform: "ios", files });
    if (!imported.ok) throw new Error(imported.issues.join());
    const result = await composeEngineBubbles(manifest, loadAll, { platforms: ["ios"], dom: fakeDom({ read: [], generate: [] }) });
    if (!result.ok) throw new Error(result.issues.join());
    const patch = composedBubblesToDraftPatch(result.platforms.ios!, "ios");
    const replaced = Object.keys(patch.uploads)[0];
    imported.draft.bubbleEdits.flipX = { [replaced]: true, unrelated: true };
    const oldRange = { start: 1, end: 2 };
    imported.draft.bubbleEdits.markers[replaced] = { top: oldRange, right: oldRange, bottom: oldRange, left: oldRange };
    const merged = applyDraftPatch(imported.draft, patch);
    expect(Object.keys(merged.uploads).length).toBe(Object.keys(imported.draft.uploads).length + 4);
    for (const slotId of Object.keys(imported.draft.uploads)) expect(merged.uploads[slotId]).toBe(imported.draft.uploads[slotId]);
    expect(merged.colors).toBe(imported.draft.colors);
    expect(merged.bubbleEdits.flipX).toEqual({ unrelated: true });
    expect(merged.bubbleEdits.markers[replaced]).toBeUndefined();
    expect(imported.draft.bubbleEdits.flipX?.[replaced]).toBe(true);
    expect(Object.keys(imported.draft.bubbleDesigns ?? {})).toEqual([]);
    expect(Object.keys(merged.bubbleDesigns ?? {}).sort()).toEqual(["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"]);
  });
});
