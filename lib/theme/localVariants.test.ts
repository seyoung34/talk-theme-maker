import { describe, expect, it } from "vitest";
import { getBubbleTextColorForFill } from "@/lib/theme/bubbleBuilder/geometry";
import { themeColorContrast } from "@/lib/theme/color";
import { buildLocalVariants, parseLocalIntent, type LocalVariantInput } from "@/lib/theme/localVariants";
import { getResolvedColor } from "@/lib/theme/project/state";
import { createInitialThemeDraft } from "@/lib/theme/project/draft";
import { applyDraftCommand, type DraftCommandContext } from "@/lib/theme/project/draftCommands";
import { applyDraftUndo, createDraftUndo } from "@/lib/theme/project/draftUndo";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";

describe("parseLocalIntent", () => {
  it.each([
    ["따뜻하게", { mood: "warm" }],
    ["조금 더 포근하게 해줘", { mood: "warm" }],
    ["테마를 차분하게 바꿔줘", { mood: "calm" }],
    ["시원한 느낌으로", { mood: "cool" }],
    ["선명하고 화사하게 만들어줘", { mood: "vivid" }],
    ["어둡게", { dark: true }],
    ["밤 분위기", { dark: true }],
    ["밝게 해주세요", { mood: "light" }],
    ["말풍선 둥글게", { shape: "round" }],
    ["말풍선 테두리 연하게", { border: "soft" }],
    ["테두리 없애줘", { border: "none" }],
    ["차분한 밤 분위기로", { mood: "calm", dark: true }],
  ])("%s 는 로컬로 처리한다", (text, intent) => {
    expect(parseLocalIntent(text)).toEqual(intent);
  });

  it.each([
    "캐릭터를 따뜻하게 웃는 표정으로",
    "배경에 별 추가해줘",
    "밤하늘 배경 그려줘",
    "아이콘을 귀엽게 바꿔줘",
    "따뜻한 테마 만들어줘",
    "포근한 고양이",
    "따뜻한 느낌으로 그림까지 새로",
    "너무 어둡지 않게",
    "덜 밝게",
    "배경 바꿔줘",
    "밝은 밤",
    "",
  ])("%s 는 엔진이 맡는다", (text) => {
    expect(parseLocalIntent(text)).toBeNull();
  });
});

const template = getThemeTemplate("basic");

function fixture(platform: ThemePlatform = "android") {
  const slots = getThemeSlots(platform);
  const draft = createInitialThemeDraft(platform, "basic");
  const ctx: DraftCommandContext = { slots, templateId: "basic", template, platform, now: 1 };
  const input = (patch: Partial<LocalVariantInput> = {}): LocalVariantInput => ({
    slots: slots.filter((slot) => slot.kind === "color").map((slot) => ({ id: slot.id, role: slot.role, value: getResolvedColor(slot, draft.colors, draft.candidateSelections, "basic", template, slots) })),
    pinned: new Set(),
    bubbles: [],
    ...patch,
  });
  const idOf = (role: string) => slots.find((slot) => slot.role === role)!.id;
  return { slots, draft, ctx, input, idOf };
}

const requests = ["따뜻하게", "시원하게", "차분하게", "선명하게", "밝게", "어둡게"];

describe("buildLocalVariants", () => {
  it.each((["android", "ios"] as const).flatMap((platform) => requests.map((text) => [platform, text] as const)))(
    "%s %s: A/B가 서로 다르고 본문 글자가 바탕에서 읽힌다", (platform, text) => {
      const { input, idOf, slots } = fixture(platform);
      const base = input();
      const variants = buildLocalVariants(base, parseLocalIntent(text)!)!;
      expect(variants).not.toBeNull();
      expect(variants[0].colors).not.toEqual(variants[1].colors);
      expect(variants[0].label).not.toBe(variants[1].label);
      for (const variant of variants) {
        expect(variant.swatches).toHaveLength(3);
        const color = (role: string) => variant.colors[idOf(role)] ?? base.slots.find((slot) => slot.role === role)!.value!;
        for (const [foreground, surface] of [["main_title_color", "main_background_color"], ["chat_send_icon_color", "chat_send_button_color"], ["passcode_color", "passcode_background_color"]] as const) {
          if (!slots.some((slot) => slot.role === foreground)) continue;
          const original = themeColorContrast(base.slots.find((slot) => slot.role === foreground)!.value!, base.slots.find((slot) => slot.role === surface)!.value!);
          expect(themeColorContrast(color(foreground), color(surface))).toBeGreaterThanOrEqual(Math.min(4.5, original) - 0.05);
        }
      }
    });

  it("직접 고른 색은 바꾸지 않고, 직접 고른 글자색이 읽히는 바탕을 지킨다", () => {
    const { input, idOf, draft, ctx } = fixture();
    const picked = applyDraftCommand(draft, { type: "set-color", slotId: idOf("main_title_color"), value: "#111111" }, ctx).draft;
    const base = input();
    base.slots = base.slots.map((slot) => slot.role === "main_title_color" ? { ...slot, value: "#111111" } : slot);
    const [night] = buildLocalVariants({ ...base, pinned: new Set(["main_title_color"]) }, { dark: true })!;
    expect(night.colors[idOf("main_title_color")]).toBeUndefined();
    expect(night.colors[idOf("main_background_color")]).toBeUndefined();
    const applied = applyDraftCommand(picked, { type: "apply-local-variant", values: { ...night.colors, [idOf("main_title_color")]: "#FFFFFF" }, themeMode: night.themeMode }, ctx).draft;
    expect(applied.colors[idOf("main_title_color")]).toBe("#111111");
    expect(applied.themeMode).toBe("dark");
  });

  it("배경 이미지가 덮는 표면색은 그대로 두고, 글자는 이미지 색에서 읽히게 한다", () => {
    const { input, idOf } = fixture();
    const [variant] = buildLocalVariants(input({ imageSurfaces: { main_background_color: "#202020" } }), { mood: "warm" })!;
    expect(variant.colors[idOf("main_background_color")]).toBeUndefined();
    expect(themeColorContrast(variant.colors[idOf("main_title_color")], "#202020")).toBeGreaterThanOrEqual(1);
  });

  it("말풍선 요청은 다시 그릴 수 있는 말풍선이 있을 때만 시안을 만든다", () => {
    const { input } = fixture();
    expect(buildLocalVariants(input(), { shape: "round" })).toBeNull();
    const bubbles = [{ role: "bubble_me_1" as const, fill: "#FFE08A", borderColor: "#333333", borderWidth: 3, preset: "rounded" as const, radius: 20 }];
    const [a, b] = buildLocalVariants(input({ bubbles }), { shape: "round" })!;
    expect(a.colors).toEqual({});
    expect(a.bubbles!.shape.bubble_me_1!.radius).toBeGreaterThan(20);
    expect(b.bubbles!.shape.bubble_me_1!.preset).toBe("capsule");
    const [soft, thin] = buildLocalVariants(input({ bubbles }), { border: "soft" })!;
    expect(soft.bubbles!.style).not.toEqual(thin.bubbles!.style);
  });

  it.each([
    [2, "#FFE08A", "#333333"],
    [3, "#FFFFFF", "#FFFFFF"],
    [3, "#1F2937", "#1F2937"],
  ])("테두리 없애기는 두 안 모두 두께 %i를 0으로 만들고 면 색으로 구분된다 (%s)", (borderWidth, fill, borderColor) => {
    const { input } = fixture();
    const bubbles = [{ role: "bubble_me_1" as const, fill, borderColor, borderWidth, preset: "rounded" as const, radius: 20 }];
    const variants = buildLocalVariants(input({ bubbles }), parseLocalIntent("테두리 없애줘")!)!;
    const [a, b] = variants.map((variant) => variant.bubbles!.style.bubble_me_1!);
    expect([a.borderWidth, b.borderWidth]).toEqual([0, 0]);
    expect(a.fill).toBe(fill);
    expect(b.fill).not.toBe(a.fill);
    expect(themeColorContrast(getBubbleTextColorForFill(b.fill!), b.fill!)).toBeGreaterThanOrEqual(4.5);
    expect(variants[0].swatches).not.toEqual(variants[1].swatches);
  });

  it("적용한 시안은 실행 취소 한 번으로 원래 초안이 되고, 다시 적용할 수 있다", () => {
    const { input, draft, ctx } = fixture();
    const [night] = buildLocalVariants(input(), { dark: true })!;
    const applied = applyDraftCommand(draft, { type: "apply-local-variant", values: night.colors, themeMode: night.themeMode, colorSeeds: night.colorSeeds }, ctx).draft;
    const restored = applyDraftUndo(applied, createDraftUndo(draft, applied)!);
    expect(restored).toEqual(draft);
    expect(applyDraftUndo(restored, createDraftUndo(applied, restored)!)).toEqual(applied);
  });
});
