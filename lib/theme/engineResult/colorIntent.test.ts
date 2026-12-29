import { describe, expect, it, vi } from "vitest";
import fixture from "@/lib/theme/engineResult/fixtures/fake-provider-result.json";
import { resolveEditorColors } from "@/components/project/autoColorRecommendations";
import { createThemeDraftSignature, createRoleDraftSignature } from "@/components/project/draftSignature";
import { autoMainPaletteCandidateId } from "@/lib/theme/autoColor";
import { themeColorContrast } from "@/lib/theme/color";
import { captureBaseline, mergeRevisionIntoDraft, revisionGlobals, userModifiedRoles, type AiProjectState } from "@/lib/theme/engineResult/aiProject";
import { draftColorSeeds, readColorIntent } from "@/lib/theme/engineResult/colorIntent";
import { listSlotAssetPaths, parseEngineResultManifest, type EngineResultManifest } from "@/lib/theme/engineResult/manifest";
import { engineResultToRoleDraft } from "@/lib/theme/engineResult/toRoleDraft";
import { normalizeLegacyThemeDraft } from "@/lib/theme/project/legacyOverrides";
import { getResolvedColor } from "@/lib/theme/project/state";
import { fillDefaultSelections } from "@/lib/theme/role/editorState";
import { liftDraftFromPlatform, projectDraftToPlatform, type RoleDraft } from "@/lib/theme/role/projection";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import type { ThemePlatform, ThemeResourceRole } from "@/lib/theme/types";

// node에는 이미지 디코더가 없다. 이미지 없이도 자동 배색은 끝까지 돈다.
vi.mock("@/lib/theme/colorPalette", async (original) => ({ ...await original<typeof import("@/lib/theme/colorPalette")>(), extractThemeImagePalette: vi.fn(async () => null) }));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = Record<string, any>;
const platforms: ThemePlatform[] = ["ios", "android"];
const modes = ["light", "dark"] as const;
type Mode = (typeof modes)[number];

const seedsFor = (mode: Mode) => mode === "dark"
  ? { accent: "#ff7a59", bubbleMe: "#5a3a7a", bubbleYou: "#34405e", mainSurface: "#1c1430", chatSurface: "#201838", lockSurface: "#140f24", ink: "#e8d8ff" }
  : { accent: "#ffb3c7", bubbleMe: "#ffd9e4", bubbleYou: "#ffffff", outline: "#c04a70", mainSurface: "#fff4f7", chatSurface: "#ffe9f0", lockSurface: "#ffdce6", ink: "#5a1f38" };

function parse(mode: Mode, colorIntent?: unknown, dropColorSlots = false): EngineResultManifest {
  const value = structuredClone(fixture) as unknown as Loose;
  value.plan.mode = mode;
  if (colorIntent !== undefined) value.colorIntent = colorIntent;
  if (dropColorSlots) for (const platform of platforms) value.slots[platform] = value.slots[platform].filter((slot: { kind: string }) => slot.kind !== "color");
  const result = parseEngineResultManifest(value);
  if (!result.ok) throw new Error(result.issues.join("\n"));
  return result.manifest;
}

function toDraft(manifest: EngineResultManifest, platform: ThemePlatform) {
  const sizes = new Map(manifest.assets.map((asset) => [asset.path, asset.bytes]));
  const files = new Map(platforms.flatMap((p) => listSlotAssetPaths(manifest, p)).map((path) => [path, new Blob([new Uint8Array(sizes.get(path) ?? 0)])]));
  const result = engineResultToRoleDraft(manifest, files, { activePlatform: platform });
  if (!result.ok) throw new Error(result.issues.join("\n"));
  return result;
}

/** 편집기가 AI 결과를 연 직후. 자동 색이 한 번 계산된 정본 초안이다. */
async function recolor(draft: RoleDraft, platform: ThemePlatform): Promise<RoleDraft> {
  const view = projectDraftToPlatform(draft, platform).draft;
  const resolved = await resolveEditorColors({ platform, templateId: "basic", uploads: {}, colors: view.colors, candidateSelections: view.candidateSelections, themeMode: view.themeMode, colorSeeds: view.colorSeeds, isFreshResult: true });
  return liftDraftFromPlatform({ ...view, ...resolved }, platform, draft).draft;
}
async function reopen(draft: RoleDraft, platform: ThemePlatform): Promise<RoleDraft> {
  const view = normalizeLegacyThemeDraft(platform, "basic", projectDraftToPlatform(draft, platform).draft);
  return recolor(liftDraftFromPlatform(view, platform, draft).draft, platform);
}
function shown(draft: RoleDraft, platform: ThemePlatform) {
  const slots = getThemeSlots(platform);
  const { colors, candidateSelections } = projectDraftToPlatform(draft, platform).draft;
  return Object.fromEntries(slots.filter((slot) => slot.kind === "color").map((slot) => [slot.role, getResolvedColor(slot, colors, candidateSelections, "basic", getThemeTemplate("basic"), slots)])) as Record<ThemeResourceRole, string>;
}
const aiState = (draft: RoleDraft): AiProjectState => ({ schema: 1, jobId: "j", appliedRevision: 1, baseline: captureBaseline(draft), appliedAt: "2026-12-29T00:00:00Z" });

describe("colorIntent 읽기", () => {
  const roles = new Set(["feature_primary_color", "main_title_color", "main_background_color"]);

  it("틀린 항목만 버리고 이유를 남긴다", () => {
    const { intent, notes } = readColorIntent({
      schema: 1,
      seeds: { accent: "#FFB3C7", ink: "red", future: "#000000" },
      overrides: [
        { role: "main_title_color", hex: "#ABCDEF", against: "main_background_color", reason: "x".repeat(300) },
        { role: "main_title_color", hex: "#000000" },
        { role: "unknown_color", hex: "#000000" },
        { role: "feature_primary_color", hex: "#12" },
        { role: "main_background_color", hex: "#ffffff", against: "nowhere" },
        null,
      ],
    }, roles);
    expect(intent?.seeds).toEqual({ accent: "#ffb3c7" });
    expect(intent?.overrides).toEqual([
      { role: "main_title_color", hex: "#abcdef", against: "main_background_color", reason: "x".repeat(200) },
      { role: "main_background_color", hex: "#ffffff" },
    ]);
    expect(notes).toHaveLength(6);
  });

  it.each([null, "x", [], {}, { schema: 2, seeds: { accent: "#ffffff" } }])("모르는 형식(%j)은 없는 것으로 읽는다", (value) => {
    const result = readColorIntent(value, roles);
    expect(result.intent).toBeUndefined();
    expect(result.notes).toHaveLength(1);
  });

  it("다시 읽어도 기록이 남고, 투명도 역할은 override로 받지 않는다", () => {
    const alphaRole = getThemeSlots("ios").find((slot) => slot.role.endsWith("_alpha"))?.role ?? "x_alpha";
    const first = parse("light", { schema: 1, overrides: [{ role: alphaRole, hex: "#ffffff" }] });
    expect(first.colorIntent?.overrides).toEqual([]);
    expect(first.colorIntentNotes).toHaveLength(1);
    const again = parseEngineResultManifest(structuredClone(first));
    expect(again.ok && again.manifest).toEqual(first);
    expect(toDraft(first, "ios").report.colorNotes).toEqual(first.colorIntentNotes);
  });

  it("없는 결과에는 새 키가 생기지 않고, 기획 강조색이 없으면 시드도 없다", () => {
    const manifest = parse("light");
    expect(manifest).not.toHaveProperty("colorIntent");
    expect(manifest).not.toHaveProperty("colorIntentNotes");
    expect(draftColorSeeds(manifest)).toBeUndefined();
    expect(toDraft(manifest, "ios").draft).not.toHaveProperty("colorSeeds");
  });

  it("기존 결과의 강조색은 palette[3]이 있을 때만 쓰고, 다크는 고정된 엔진 색을 그대로 둔다", () => {
    const value = structuredClone(fixture) as unknown as Loose;
    value.plan.palette = ["#ffffff", "#eeeeee", "#222222", "#ffb3c7"];
    const accentSlot = value.slots.ios.find((slot: Loose) => slot.role === "feature_primary_color" && slot.status === "color");
    const light = parseEngineResultManifest(value);
    expect(light.ok && draftColorSeeds(light.manifest)).toEqual({ accent: accentSlot?.hex ?? "#ffb3c7" });
    value.plan.mode = "dark";
    const dark = parseEngineResultManifest(value);
    expect(dark.ok && draftColorSeeds(dark.manifest)).toEqual(accentSlot ? undefined : { accent: "#ffb3c7" });
  });
});

describe.each(platforms)("%s: colorIntent 적용", (platform) => {
  describe.each(modes)("%s", (mode) => {
    const intent = { schema: 1, seeds: seedsFor(mode), overrides: [{ role: "chat_send_button_color", hex: "#123456" }, { role: "main_title_color", hex: mode === "dark" ? "#fff0aa" : "#402010", against: "main_background_color" }] };

    it("시드로 다시 계산하고 override만 고정한다", async () => {
      const { draft, report } = toDraft(parse(mode, intent), platform);
      expect(draft.colorSeeds).toEqual({ accent: seedsFor(mode).accent, ink: seedsFor(mode).ink, lockSurface: seedsFor(mode).lockSurface });
      const opened = await recolor(draft, platform);
      const colors = shown(opened, platform);
      const view = projectDraftToPlatform(opened, platform).draft;
      const selection = (role: string) => view.candidateSelections[getThemeSlots(platform).find((slot) => slot.role === role)!.id];
      expect(colors.chat_send_button_color).toBe("#123456");
      expect(colors.main_title_color).toBe(mode === "dark" ? "#fff0aa" : "#402010");
      expect(selection("main_title_color")).not.toBe(autoMainPaletteCandidateId);
      expect(selection("feature_primary_color")).toBe(autoMainPaletteCandidateId);
      expect(report.colorNotes).toEqual([]);

      expect(themeColorContrast(colors.feature_primary_color, colors.main_background_color)).toBeGreaterThanOrEqual(3);
      expect(themeColorContrast(colors.passcode_color, colors.passcode_background_color)).toBeGreaterThanOrEqual(4.5);
      expect(themeColorContrast(colors.passcode_keypad_color, colors.passcode_keypad_background_color)).toBeGreaterThanOrEqual(4.5);
      expect(themeColorContrast(colors.main_header_foreground_color, colors.main_background_color)).toBeGreaterThanOrEqual(4.5);
      // 읽히는 ink는 그대로 쓴다.
      expect(colors.main_header_foreground_color.toLowerCase()).toBe(seedsFor(mode).ink);
      expect(colors.passcode_background_color.toLowerCase()).toBe(seedsFor(mode).lockSurface);
    });

    it("색 슬롯을 모두 빼고 보내도 같은 화면이 된다", async () => {
      const full = await recolor(toDraft(parse(mode, intent), platform).draft, platform);
      const sparse = await recolor(toDraft(parse(mode, intent, true), platform).draft, platform);
      const [a, b] = [shown(full, platform), shown(sparse, platform)];
      // 말풍선 글자는 실제 말풍선 이미지가 있어야 정해진다. 여기서는 이미지가 없어 뺀다.
      for (const role of ["chat_bubble_me_color", "chat_bubble_you_color"] as const) { delete (a as Loose)[role]; delete (b as Loose)[role]; }
      expect(b).toEqual(a);
    });

    it.each([["colorIntent 있음", intent, false], ["colorIntent 없음", undefined, false], ["색 슬롯 없음", undefined, true]] as const)("%s: 저장 후 다시 열어도 색이 같고 사용자 수정으로 보지 않는다", async (_name, colorIntent, drop) => {
      const applied = toDraft(parse(mode, colorIntent, drop), platform).draft;
      const filled = fillDefaultSelections(applied, "basic", platform);
      const ai = aiState(filled);
      const opened = await recolor(filled, platform);
      expect(userModifiedRoles(opened, ai)).toEqual([]);
      const once = await reopen(opened, platform);
      expect(shown(once, platform)).toEqual(shown(opened, platform));
      expect(userModifiedRoles(once, ai)).toEqual([]);
      const twice = await reopen(once, platform);
      expect(shown(twice, platform)).toEqual(shown(opened, platform));
      expect(twice.colorSeeds).toEqual(applied.colorSeeds);
    });
  });

  it("읽히지 않는 ink는 안전하게 보정하고, 대비가 낮은 override는 지키되 기록한다", async () => {
    const { draft, report } = toDraft(parse("light", { schema: 1, seeds: { ...seedsFor("light"), ink: "#ffc0d0" }, overrides: [{ role: "chat_input_text_color", hex: "#ffeeee", against: "chat_input_background_color" }] }), platform);
    expect(report.colorNotes).toHaveLength(1);
    expect(report.colorNotes[0]).toContain("chat_input_text_color");
    const colors = shown(await recolor(draft, platform), platform);
    if (getThemeSlots(platform).some((slot) => slot.role === "chat_input_text_color")) expect(colors.chat_input_text_color).toBe("#ffeeee");
    expect(themeColorContrast(colors.main_title_color, colors.main_background_color)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("사용자 수정 판별", () => {
  it("자동 색이 다시 계산된 것은 무시하고, 사용자가 고른 것과 고정 색의 변화는 잡는다", () => {
    const draft = toDraft(parse("light", { schema: 1, seeds: seedsFor("light"), overrides: [{ role: "main_title_color", hex: "#402010" }] }), "ios").draft;
    const ai = aiState(draft);
    const recalculated = { ...draft, colors: { ...draft.colors, feature_primary_color: "#010203" } };
    expect(userModifiedRoles(recalculated, ai)).toEqual([]);
    expect(userModifiedRoles({ ...recalculated, setBy: { feature_primary_color: "operator" } }, ai)).toEqual(["feature_primary_color"]);
    expect(userModifiedRoles({ ...draft, colors: { ...draft.colors, main_title_color: "#111111" } }, ai)).toEqual(["main_title_color"]);
    const picked = { ...draft, colors: { ...draft.colors, feature_primary_color: "#010203" }, selections: { ...draft.selections, feature_primary_color: "feature_primary_color:base" } };
    expect(userModifiedRoles(picked, ai)).toEqual(["feature_primary_color"]);
  });

  it("수정본을 합치면 새 시드를 따르고, 서명은 시드가 있을 때만 달라진다", () => {
    const draft = toDraft(parse("light"), "ios").draft;
    const next = { ...draft, colorSeeds: { accent: "#ff0000" } };
    expect(mergeRevisionIntoDraft(draft, next, []).colorSeeds).toEqual(draft.colorSeeds);
    expect(mergeRevisionIntoDraft(next, draft, []).colorSeeds).toEqual({ accent: "#ff0000" });
    // 사용자가 바꾼 메인 배경을 남기면 시드가 돌아오지 않고, 배경까지 받으면 새 시드도 받는다.
    const replaced = { ...draft, setBy: { main_background: "operator" as const } };
    expect(mergeRevisionIntoDraft(replaced, next, ["feature_primary_color"])).not.toHaveProperty("colorSeeds");
    expect(mergeRevisionIntoDraft(replaced, next, ["main_background"], { globals: revisionGlobals(next, ["main_background"]) }).colorSeeds).toEqual({ accent: "#ff0000" });
    expect(mergeRevisionIntoDraft(next, draft, ["main_background"], { globals: revisionGlobals({ ...draft, colorSeeds: undefined }, ["main_background"]) }).colorSeeds).toBeUndefined();
    expect(createRoleDraftSignature(next)).not.toBe(createRoleDraftSignature(draft));
    const view = projectDraftToPlatform(draft, "ios").draft;
    expect(createThemeDraftSignature({ ...view, colorSeeds: { accent: "#ff0000" } })).not.toBe(createThemeDraftSignature(view));
    expect(createThemeDraftSignature({ ...view, colorSeeds: undefined })).toBe(createThemeDraftSignature(view));
  });
});
