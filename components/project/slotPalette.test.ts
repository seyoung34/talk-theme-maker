import { describe, expect, it } from "vitest";
import { autoMainPaletteCandidateId, autoToneCandidateId } from "@/lib/theme/autoColor";
import { parseThemeColor, themeColorContrast } from "@/lib/theme/color";
import { paletteFamilies } from "@/lib/theme/paletteRecommendation";
import { getInitialSlotCandidateSelections } from "@/lib/theme/project/state";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";
import { getDefaultColor, getResolvedColor } from "./projectModel";
import { getContrastBackground, getMinimumContrastRatio } from "./slotContrast";
import { distinctThemeColors, matchingThemeColors, planThemeTone, recommendSlotColors, themeAccent, type PaletteContext } from "./slotPalette";

const template = getThemeTemplate("basic");
const families = paletteFamilies.map(({ id }) => id);
const modes = ["light", "dark"] as const;
const platforms = ["android", "ios"] as const;

/** 배경에 맞출 수 있는 색이 모두 자동인 테마. */
function contextOf(platform: ThemePlatform, themeMode: "light" | "dark", patch: Partial<PaletteContext> = {}): PaletteContext {
  const slots = getThemeSlots(platform);
  const surface = themeMode === "dark" ? "#18262E" : "#FFFFFF";
  const text = themeMode === "dark" ? "#F1F5F9" : "#1F2937";
  const managed = slots.filter((slot) => slot.kind === "color" && slot.autoColorRecipe);
  const colors = Object.fromEntries(managed.map((slot) => [slot.id, /background|cell/.test(slot.role) ? surface : text]));
  return {
    platform, slots, template, templateId: "basic", colors, imageColorPalette: null, themeMode, imageBackedRoles: [],
    selections: { ...getInitialSlotCandidateSelections(slots, "basic", template), ...Object.fromEntries(managed.map((slot) => [slot.id, autoMainPaletteCandidateId])) },
    ...patch,
  };
}
const slotOf = (context: PaletteContext, role: string) => context.slots.find((slot) => slot.role === role)!;
const colorOf = (context: PaletteContext, role: string) => {
  const slot = slotOf(context, role);
  return getResolvedColor(slot, context.colors, context.selections, "basic", template, context.slots) ?? getDefaultColor(slot, "basic", template);
};
function applyPlan(context: PaletteContext, slotId: string, plan: ReturnType<typeof planThemeTone>): PaletteContext {
  return {
    ...context,
    colors: { ...context.colors, ...plan.values, [slotId]: plan.value },
    selections: { ...context.selections, ...Object.fromEntries(Object.keys(plan.values).map((id) => [id, autoToneCandidateId])), [slotId]: undefined },
  };
}

it("실제 강조 시드와 강조 슬롯을 순서대로 기준에 사용한다", () => {
  const base = contextOf("android", "light");
  const feature = slotOf(base, "feature_primary_color");
  const context = { ...base, colors: { ...base.colors, [feature.id]: "#3366CC" }, selections: { ...base.selections, [feature.id]: undefined } };
  expect(themeAccent({ ...context, colorSeeds: { accent: "#CC3377" } })).toBe("#CC3377");
  expect(themeAccent(context)).toBe("#3366CC");
  const surface = slotOf(context, "main_background_color");
  expect(recommendSlotColors(surface, "current", "#FFFFFF", context)).toEqual(recommendSlotColors(surface, "current", "#3366CC", context));
});

it("근접 색과 무채색을 정리하고 바탕에 어울리는 열두 색을 만든다", () => {
  expect(distinctThemeColors(["#FFFFFF", "#FEFEFE", "#888888", "#111111", "#3366CC"])).toEqual(["#FFFFFF", "#888888", "#111111", "#3366CC"]);
  const context = contextOf("android", "light", { colorSeeds: { accent: "#3366CC" } });
  expect(matchingThemeColors(slotOf(context, "main_background_color"), context)).toHaveLength(12);
});

it.each(platforms)("%s 조합 글자색은 실제 바탕과 고정 바탕 대비를 지킨다", (platform) => {
  const context = contextOf(platform, "light");
  const title = slotOf(context, "main_title_color");
  const colors = matchingThemeColors(title, context);
  expect(colors.length).toBeGreaterThan(0);
  for (const color of colors) {
    expect(themeColorContrast(color, getContrastBackground(title.role, context).color)).toBeGreaterThanOrEqual(4.5);
    expect(themeColorContrast(color, "#F5F5F5")).toBeGreaterThanOrEqual(3);
  }
});

it("무채색 강조 시드는 유채색 슬롯을 우선하고 모두 무채색이면 중립 조합을 쓴다", () => {
  const base = contextOf("android", "light");
  const feature = slotOf(base, "feature_primary_color");
  const colors = { ...base.colors, [feature.id]: "#3366CC" };
  const selections = { ...base.selections, [feature.id]: undefined };
  expect(themeAccent({ ...base, colors, selections, colorSeeds: { accent: "#808080" } })).toBe("#3366CC");
  const neutral = { ...base, colors: { ...colors, [feature.id]: "#111111" }, selections, colorSeeds: { accent: "#808080" }, template: { ...template, accent: "#FFFFFF" } };
  for (const color of matchingThemeColors(slotOf(neutral, "main_background_color"), neutral).slice(0, 11)) {
    const rgb = parseThemeColor(color)!;
    expect(Math.max(rgb.red, rgb.green, rgb.blue) - Math.min(rgb.red, rgb.green, rgb.blue)).toBeLessThanOrEqual(1);
  }
  for (const color of matchingThemeColors(slotOf(neutral, "main_title_color"), neutral)) {
    const rgb = parseThemeColor(color)!;
    expect(Math.max(rgb.red, rgb.green, rgb.blue) - Math.min(rgb.red, rgb.green, rgb.blue)).toBeLessThanOrEqual(1);
  }
});

it.each(platforms)("%s 버튼 조합은 상대 색과 대비를 지키고 중복되지 않는다", (platform) => {
  const context = contextOf(platform, "light", { colorSeeds: { accent: "#FFB3C7" } });
  for (const slot of context.slots.filter((item) => ["tab_light_banner_badge_background_color", "tab_banner_badge_background_color", "direct_share_button_color", "chat_send_button_color", "chat_send_highlighted_button_color"].includes(item.role))) {
    const colors = matchingThemeColors(slot, context);
    expect(colors.length).toBeGreaterThan(0);
    expect(new Set(colors).size).toBe(colors.length);
    for (const color of colors) expect(themeColorContrast(color, getContrastBackground(slot.role, context).color)).toBeGreaterThanOrEqual(3);
  }
});

describe("역할별 추천", () => {
  it.each(platforms.flatMap((platform) => modes.map((mode) => [platform, mode] as const)))("%s %s: 모든 색 역할과 계열에서 대비 기준을 지킨다", (platform, mode) => {
    const context = contextOf(platform, mode);
    for (const slot of context.slots.filter((item) => item.kind === "color")) {
      const minimum = getMinimumContrastRatio(slot.role);
      for (const family of families) {
        const { primary, companion, kind, alphaTooLow } = recommendSlotColors(slot, family, "#336699", context);
        expect(primary.length, `${slot.role} ${family}`).toBeGreaterThan(0);
        if (!minimum || alphaTooLow) continue;
        expect(kind).not.toBe("surface");
        const alpha = (parseThemeColor(colorOf(context, slot.role))?.alpha ?? 1);
        const background = getContrastBackground(slot.role, context).color;
        for (const { color } of [...primary, ...companion]) {
          const drawn = `#${Math.round(alpha * 255).toString(16).padStart(2, "0")}${color.slice(1)}`;
          expect(themeColorContrast(drawn, background), `${slot.role} ${family} ${color} on ${background}`).toBeGreaterThanOrEqual(minimum);
        }
      }
    }
  });
});

it("슬롯에 남는 알파 바이트 그대로 읽기 어려운지 판단한다", () => {
  const base = contextOf("android", "light");
  const title = slotOf(base, "main_title_color");
  const at = (alpha: string) => {
    const context = { ...base, colors: { ...base.colors, [slotOf(base, "main_background_color").id]: "#FCFCFC", [title.id]: `#${alpha}000000` } };
    expect(getContrastBackground(title.role, context).color).toBe("#FCFCFC");
    return recommendSlotColors(title, "mono", "#000000", context);
  };
  expect(at("89").alphaTooLow).toBe(true);
  expect(at("8A").alphaTooLow).toBeUndefined();
});

describe("테마 전체 톤", () => {
  it.each(platforms)("%s 밝은 테마에서 깊은 바탕을 고르면 자동 글자가 밝아진다", (platform) => {
    const context = contextOf(platform, "light");
    const slot = slotOf(context, "main_background_color");
    const deep = recommendSlotColors(slot, "pink", "#FFFFFF", context).primary.find(({ step }) => step === 7)!;
    const plan = planThemeTone(slot, { color: deep.color, family: "pink", seedColor: "#FFFFFF", step: deep.step }, context);
    const next = applyPlan(context, slot.id, plan);
    const title = colorOf(next, "main_title_color");
    expect(themeColorContrast(title, deep.color)).toBeGreaterThanOrEqual(4.5);
    expect(themeColorContrast(title, "#000000")).toBeGreaterThan(themeColorContrast(title, "#FFFFFF"));
    expect(plan.fixedSurfaceConflicts.map((item) => item.role)).toContain("main_title_color");
    if (slotOf(context, "main_body_cell_color")) expect(colorOf(next, "main_body_cell_color")).not.toBe(deep.color);
  });
  it.each(platforms.flatMap((platform) => modes.flatMap((mode) => families.map((family) => [platform, mode, family] as const))))("%s %s %s: 배경 톤을 고르면 자동 색이 모두 읽힌다", (platform, mode, family) => {
    const context = contextOf(platform, mode);
    const slot = slotOf(context, "main_background_color");
    const { primary } = recommendSlotColors(slot, family, "#336699", context);
    for (const { color, step } of [primary[0], primary[primary.length - 1]]) {
      const plan = planThemeTone(slot, { color, family, seedColor: "#336699", step }, context);
      const next = applyPlan(context, slot.id, plan);
      expect(plan.changedCount).toBeGreaterThan(0);
      for (const id of Object.keys(plan.values)) {
        const target = context.slots.find((item) => item.id === id)!;
        const minimum = getMinimumContrastRatio(target.role);
        if (minimum) expect(themeColorContrast(colorOf(next, target.role), getContrastBackground(target.role, next).color), `${target.role} step ${step}`).toBeGreaterThanOrEqual(minimum);
      }
    }
  });

  it("고른 슬롯과 함께 바뀌는 슬롯 모두 투명도를 지킨다", () => {
    const base = contextOf("android", "light");
    const background = slotOf(base, "main_background_color");
    const title = slotOf(base, "main_title_color");
    const context = { ...base, colors: { ...base.colors, [background.id]: "#80FFFFFF", [title.id]: "#E61F2937" } };
    const plan = planThemeTone(background, { color: "#FFDEE6", family: "pink", seedColor: "#FFFFFF", step: 2 }, context);
    expect(plan.value).toBe("#80FFDEE6");
    expect(plan.values[title.id]).toMatch(/^#E6[0-9A-F]{6}$/);
  });

  it("직접 고른 색과 이미지가 덮은 배경은 바꾸지 않고, 읽기 어려워진 직접 색을 알려 준다", () => {
    const base = contextOf("android", "light", { imageBackedRoles: ["chat_background_color"] });
    const title = slotOf(base, "main_title_color");
    // 흰 바탕에서 겨우 읽히는 회색. 진한 핑크 바탕에서는 기준 아래로 내려간다.
    const context = { ...base, colors: { ...base.colors, [title.id]: "#747474" }, selections: { ...base.selections, [title.id]: "manual" } };
    const plan = planThemeTone(slotOf(base, "main_background_color"), { color: "#F3B8C7", family: "pink", seedColor: "#FFFFFF", step: 5 }, context);
    expect(plan.values).not.toHaveProperty(title.id);
    expect(plan.values).not.toHaveProperty(slotOf(base, "chat_background_color").id);
    expect(plan.unreadableDirectSlots.map((slot) => slot.id)).toContain(title.id);
  });

  it("이전 톤으로 맞춘 색은 다음 톤도 따라간다", () => {
    const context = contextOf("android", "light");
    const slot = slotOf(context, "main_background_color");
    const title = slotOf(context, "main_title_color");
    const pink = applyPlan(context, slot.id, planThemeTone(slot, { color: "#FFDEE6", family: "pink", seedColor: "#FFFFFF", step: 2 }, context));
    const sky = planThemeTone(slot, { color: "#D4EBF9", family: "sky", seedColor: "#FFFFFF", step: 2 }, pink);
    expect(sky.values[title.id]).toBeDefined();
    expect(sky.values[title.id]).not.toBe(pink.colors[title.id]);
  });
});

it.each(modes.flatMap((mode) => families.map((family) => ["android", mode, family] as const)))(
  "%s %s %s: 배경 톤을 골라도 탐색 탭 색이 메인 배경에 묻히지 않는다",
  (platform, mode, family) => {
    const context = contextOf(platform, mode);
    const slot = slotOf(context, "main_background_color");
    const { primary } = recommendSlotColors(slot, family, "#336699", context);
    for (const { color, step } of [primary[0], primary[primary.length - 1]]) {
      const plan = planThemeTone(slot, { color, family, seedColor: "#336699", step }, context);
      const next = applyPlan(context, slot.id, plan);
      expect(plan.values).toHaveProperty(slotOf(context, "main_feature_browse_tab_color").id);
      expect(themeColorContrast(colorOf(next, "main_feature_browse_tab_color"), colorOf(next, "main_background_color"))).toBeGreaterThanOrEqual(3);
    }
  },
);
