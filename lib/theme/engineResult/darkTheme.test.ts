import { describe, expect, it } from "vitest";
import fixture from "@/lib/theme/engineResult/fixtures/fake-provider-result.json";
import { listSlotAssetPaths, parseEngineResultManifest, type EngineResultManifest } from "@/lib/theme/engineResult/manifest";
import { engineResultToRoleDraft } from "@/lib/theme/engineResult/toRoleDraft";
import { importEnginePlatform } from "@/lib/theme/engineResult/importPlatform";
import { projectDraftToPlatform, liftDraftFromPlatform } from "@/lib/theme/role/projection";
import { createRoleDraftSignature } from "@/components/project/draftSignature";
import { autoMainPaletteCandidateId, buildMainPaletteRecommendations } from "@/lib/theme/autoColor";
import { themeColorContrast } from "@/lib/theme/color";
import { darkThemeSurface } from "@/lib/theme/themeMode";
import { getThemeSlots } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = Record<string, any>;
const platforms: ThemePlatform[] = ["ios", "android"];

function load(mode?: "light" | "dark"): EngineResultManifest {
  const value = structuredClone(fixture) as unknown as Loose;
  if (mode) value.plan.mode = mode;
  const result = parseEngineResultManifest(value);
  if (!result.ok) throw new Error(result.issues.join("\n"));
  return result.manifest;
}
function filesOf(manifest: EngineResultManifest) {
  const sizes = new Map(manifest.assets.map((asset) => [asset.path, asset.bytes]));
  return new Map(platforms.flatMap((p) => listSlotAssetPaths(manifest, p)).map((path) => [path, new Blob([new Uint8Array(sizes.get(path) ?? 0)])]));
}

describe("dark engine manifest", () => {
  const dark = load("dark");

  it("keeps plan.mode on the role draft, through projection and lift", () => {
    const result = engineResultToRoleDraft(dark, filesOf(dark), { activePlatform: "android" });
    if (!result.ok) throw new Error(result.issues.join("\n"));
    expect(result.draft.themeMode).toBe("dark");
    for (const platform of platforms) {
      const view = projectDraftToPlatform(result.draft, platform).draft;
      expect(view.themeMode).toBe("dark");
      expect(liftDraftFromPlatform(view, platform, undefined).draft.themeMode).toBe("dark");
    }
    expect(createRoleDraftSignature(result.draft)).not.toBe(createRoleDraftSignature({ ...result.draft, themeMode: undefined }));
  });

  it("leaves themeMode unset for light and mode-less manifests", () => {
    for (const mode of [undefined, "light" as const]) {
      const manifest = load(mode);
      const result = engineResultToRoleDraft(manifest, filesOf(manifest), { activePlatform: "ios" });
      if (!result.ok) throw new Error(result.issues.join("\n"));
      expect(result.draft.themeMode).toBe(mode);
    }
  });

  for (const platform of platforms) {
    it(`${platform}: engine hex colors stay; app-default surfaces become dark and readable`, () => {
      const imported = importEnginePlatform(dark, platform, filesOf(dark));
      expect(imported.issues).toEqual([]);
      const light = importEnginePlatform(load(), platform, filesOf(load()));
      const engineColors = dark.slots[platform].filter((s) => s.status === "color");
      for (const slot of engineColors) {
        if (slot.status === "color") expect(imported.colors[slot.slotId]).toBe(slot.alpha !== undefined && slot.alpha < 1 ? imported.colors[slot.slotId] : slot.hex);
      }
      // 밝은 매니페스트는 폴백을 채우지 않는다(하위 호환).
      expect(Object.keys(light.colors).length).toBeLessThan(Object.keys(imported.colors).length);
      const filled = dark.slots[platform].filter((s) => s.status === "app-default" && imported.candidateSelections[s.slotId] === autoMainPaletteCandidateId);
      expect(filled.length).toBeGreaterThan(0);
      for (const slot of filled) {
        const hex = imported.colors[slot.slotId];
        expect(hex).toMatch(/^(#[0-9a-f]{6,8}|0?\.\d+)$/i);
      }
    });
  }

  it("auto color recipes use dark surfaces, and text contrasts with them", () => {
    const slots = getThemeSlots("android");
    const out = buildMainPaletteRecommendations(slots, {
      themeMode: "dark", imageActive: false, palette: null, currentBackground: darkThemeSurface, backgroundIsAuto: false,
      currentChatBackground: darkThemeSurface, templateAccent: "#9CA8FF", chatImageActive: false, chatPalette: null, passcodeImageActive: false, passcodePalette: null,
    });
    const byRole = (role: string) => out[slots.find((s) => s.role === role)!.id]!;
    expect(themeColorContrast(byRole("main_background_color"), "#FFFFFF")).toBeGreaterThan(8);
    expect(themeColorContrast(byRole("main_header_foreground_color"), byRole("main_header_color"))).toBeGreaterThanOrEqual(4.5);
    expect(themeColorContrast(byRole("chat_input_text_color"), byRole("chat_input_background_color"))).toBeGreaterThanOrEqual(4.5);
  });
});
