import { describe, expect, it } from "vitest";
import { setThemeColorAlpha, themeColorContrast } from "@/lib/theme/color";
import {
  oklchToHex, paletteFamilies, pastelSwatches, recommendBubbleFills, recommendForegroundColors, recommendSurfaceColors,
  resolvePaletteTone, themeColorToOklch, type PaletteFamilyId,
} from "./paletteRecommendation";

const surface = (family: PaletteFamilyId, dark: boolean) => recommendSurfaceColors(resolvePaletteTone(family, "#336699"), dark);
const colorsOf = ({ primary, companion }: ReturnType<typeof surface>) => [...primary, ...companion].map(({ color }) => color);
const greys = Array.from({ length: 52 }, (_, index) => `#${(index * 5).toString(16).padStart(2, "0").repeat(3)}`);

describe("OKLCH 변환", () => {
  it("sRGB 색을 오차 없이 왕복한다", () => {
    for (const hex of ["#000000", "#FFFFFF", "#FFDEE6", "#1F2937", "#00FF00", "#3A3E44"]) expect(oklchToHex(themeColorToOklch(hex)!)).toBe(hex);
  });

  it("표현할 수 없는 채도는 명도와 색상각을 지키고 줄인다", () => {
    const reduced = themeColorToOklch(oklchToHex({ lightness: 0.9, chroma: 0.4, hue: 235 }))!;
    expect(reduced.lightness).toBeCloseTo(0.9, 1);
    expect(Math.abs(reduced.hue - 235)).toBeLessThan(4);
    expect(reduced.chroma).toBeLessThan(0.1);
  });
});

describe("바탕 추천", () => {
  it("계열별 여섯 단계가 기획 값과 같다", () => {
    expect(surface("pink", false).primary.slice(0, 6).map(({ color }) => color)).toEqual(["#FFF3F6", "#FFEAEF", "#FFDEE6", "#FFD2DD", "#FDC4D2", "#F3B8C7"]);
    expect(surface("sky", true).primary.slice(0, 6).map(({ color }) => color)).toEqual(["#0D151A", "#131D24", "#18262E", "#20303A", "#293C47", "#334855"]);
    expect(surface("mono", false).primary.slice(0, 6).map(({ color }) => color)).toEqual(["#F7F7F7", "#F0F0F0", "#E8E8E8", "#DFDFDF", "#D6D6D6", "#CACACA"]);
  });

  it.each(paletteFamilies.map(({ id }) => id))("%s는 밝을 때도 어두울 때도 겹치지 않는 후보를 낸다", (family) => {
    for (const dark of [false, true]) {
      const colors = colorsOf(surface(family, dark));
      expect(new Set(colors).size).toBe(colors.length);
      expect(surface(family, dark).primary.length).toBeGreaterThanOrEqual(7);
      const text = dark ? "#FFFFFF" : "#1F2937";
      for (const { color, step } of surface(family, dark).primary) if (step < 6) expect(themeColorContrast(text, color)).toBeGreaterThanOrEqual(4.5);
      for (const { color } of surface(family, dark).companion) expect(themeColorContrast(text, color)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

it("밝은 테마 바탕에 채도 높은 색과 깊은 색을 제공한다", () => {
  const swatches = surface("pink", false).primary;
  const vivid = themeColorToOklch(swatches.find(({ step }) => step === 6)!.color)!;
  const deep = themeColorToOklch(swatches.find(({ step }) => step === 7)!.color)!;
  expect(vivid.chroma).toBeGreaterThan(0.1);
  expect(deep.lightness).toBeLessThan(0.4);
});

describe("바탕 위 색 추천", () => {
  const backgrounds = [...greys, ...paletteFamilies.flatMap(({ id }) => [false, true].flatMap((dark) => colorsOf(surface(id, dark)))), "#FF0000", "#00FF00", "#0000FF", "#FFFF00", "#808000"];

  it.each([{ kind: "글자", minimumRatio: 4.5, vivid: false }, { kind: "아이콘·버튼", minimumRatio: 3, vivid: true }])("$kind은 모든 계열과 배경에서 $minimumRatio 이상이다", ({ minimumRatio, vivid }) => {
    for (const { id } of paletteFamilies) {
      for (const background of backgrounds) {
        const colors = colorsOf(recommendForegroundColors({ tone: resolvePaletteTone(id, "#336699"), background, minimumRatio, vivid }));
        expect(colors.length).toBeGreaterThan(0);
        for (const color of colors) expect(themeColorContrast(color, background), `${id} ${color} on ${background}`).toBeGreaterThanOrEqual(minimumRatio);
      }
    }
  });

  it("단계가 오를수록 대비가 커진다", () => {
    for (const background of ["#FFDEE6", "#301E23"]) {
      const ratios = recommendForegroundColors({ tone: resolvePaletteTone("pink", "#000000"), background, minimumRatio: 4.5 }).primary.map(({ color }) => themeColorContrast(color, background));
      expect(ratios).toHaveLength(6);
      expect(ratios).toEqual([...ratios].sort((a, b) => a - b));
    }
  });

  it("투명도를 합성한 색으로 대비를 맞추고, 불가능하면 알린다", () => {
    const options = { tone: resolvePaletteTone("mint", "#000000"), background: "#FFFFFF", minimumRatio: 4.5 };
    const translucent = recommendForegroundColors({ ...options, alpha: 0.8 });
    expect(translucent.alphaTooLow).toBeUndefined();
    for (const { color } of translucent.primary) expect(themeColorContrast(setThemeColorAlpha(color, 80), "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    expect(recommendForegroundColors({ ...options, alpha: 0.1 }).alphaTooLow).toBe(true);
  });

  it("저장되는 알파 그대로 대비를 잰다(0x89는 54%로 반올림하면 통과로 보인다)", () => {
    const background = "#FCFCFC";
    const options = { tone: resolvePaletteTone("mono", "#000000"), background, minimumRatio: 4.5 };
    expect(themeColorContrast("#8A000000", background)).toBeGreaterThanOrEqual(4.5);
    expect(themeColorContrast("#89000000", background)).toBeLessThan(4.5);
    expect(recommendForegroundColors({ ...options, alpha: 0x89 / 255 }).alphaTooLow).toBe(true);
    const readable = recommendForegroundColors({ ...options, alpha: 0x8a / 255 });
    expect(readable.alphaTooLow).toBeUndefined();
    for (const { color } of readable.primary) expect(themeColorContrast(`#8A${color.slice(1)}`, background)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("계열 해석", () => {
  it("지금 색은 색상각을 이어받고, 무채색이면 강조색, 그것도 무채색이면 모노로 간다", () => {
    expect(resolvePaletteTone("current", "#FFDEE6", "#0000FF").hue).toBeCloseTo(themeColorToOklch("#FFDEE6")!.hue, 5);
    expect(resolvePaletteTone("current", "#808080", "#FFDEE6").hue).toBeCloseTo(themeColorToOklch("#FFDEE6")!.hue, 5);
    expect(resolvePaletteTone("current", "#808080", "#111111")).toEqual({ hue: 0, chroma: 0 });
  });
});

it("말풍선 바탕은 지금 글자색이 읽히는 색만 추천한다", () => {
  for (const text of ["#111111", "#FFFFFF", "#80FFFFFF"]) {
    const fills = recommendBubbleFills(text);
    expect(fills.length).toBeGreaterThan(5);
    for (const { color } of fills) expect(themeColorContrast(`#${text.slice(-6)}`, color)).toBeGreaterThanOrEqual(4.5);
  }
});

it("피커의 기본 파스텔은 두 줄이고 겹치지 않는다", () => {
  expect(new Set(pastelSwatches.map(({ color }) => color)).size).toBe(12);
});
