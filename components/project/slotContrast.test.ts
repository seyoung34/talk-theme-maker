import { describe, expect, it } from "vitest";
import { applyAutoColorRecommendations, buildAutoColorRecommendations } from "@/components/project/autoColorRecommendations";
import { buildSlotContrastWarnings, getContrastBackground, getMinimumContrastRatio, getSlotContrastWarning } from "@/components/project/slotContrast";
import { ensureThemeColorContrast, themeColorContrast } from "@/lib/theme/color";
import { getInitialSlotCandidateSelections, getResolvedColor } from "@/lib/theme/project/state";
import type { ImageColorPalette } from "@/lib/theme/colorPalette";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import { darkRoleColor } from "@/lib/theme/themeMode";

/**
 * 읽지 않음 숫자는 채팅방 배경 위에 직접 그려진다. 배경과 거의 같은 색을 직접 지정하면
 * 글자가 묻히므로, 다른 4.5:1 대비 슬롯과 같은 기준으로 경고가 떠야 한다.
 */
describe("getSlotContrastWarning - chat_unread_count_color", () => {
  const platform = "ios";
  const slots = getThemeSlots(platform);
  const templateId = "basic";
  const template = getThemeTemplate(templateId);
  const selections = getInitialSlotCandidateSelections(slots, templateId, template);
  const unread = slots.find((slot) => slot.role === "chat_unread_count_color")!;
  const chatBackground = slots.find((slot) => slot.role === "chat_background_color")!;

  function context(colors: Record<string, string | undefined>) {
    return { platform, slots, colors, selections, templateId, template, imageColorPalette: null } as const;
  }

  it("배경과 글자색이 거의 같으면 4.5:1 기준으로 경고한다", () => {
    const colors = { [chatBackground.id]: "#1F2937", [unread.id]: "#20293A" };
    const warning = getSlotContrastWarning(unread, context(colors));
    expect(warning).not.toBeNull();
    expect(warning!.minimumRatio).toBe(4.5);
    expect(warning!.backgroundLabel).toBe("채팅방 배경");
  });

  it("충분히 대비되는 색에는 경고가 없다", () => {
    const colors = { [chatBackground.id]: "#1F2937", [unread.id]: "#FFFFFF" };
    expect(getSlotContrastWarning(unread, context(colors))).toBeNull();
  });

  it("buildSlotContrastWarnings에도 반영된다", () => {
    const colors = { [chatBackground.id]: "#1F2937", [unread.id]: "#20293A" };
    const warnings = buildSlotContrastWarnings(context(colors));
    expect(warnings[unread.id]).toBeDefined();
  });
});

describe("getSlotContrastWarning - chat bubble text", () => {
  const platform = "android";
  const slots = getThemeSlots(platform);
  const templateId = "basic";
  const template = getThemeTemplate(templateId);
  const selections = getInitialSlotCandidateSelections(slots, templateId, template);
  const bubbleMe = slots.find((slot) => slot.role === "chat_bubble_me_color")!;

  it("분석된 말풍선 표면을 기준으로 대비를 경고한다", () => {
    const warning = getSlotContrastWarning(bubbleMe, {
      platform,
      slots,
      colors: { [bubbleMe.id]: "#FFFFFF" },
      selections,
      templateId,
      template,
      imageColorPalette: null,
      effectiveBackgrounds: { [bubbleMe.role]: "#FFFFFF" },
    });

    expect(warning).not.toBeNull();
    expect(warning!.backgroundLabel).toBe("내 말풍선 표면");
    expect(warning!.minimumRatio).toBe(4.5);
  });

  it("표면 분석 결과와 충분히 대비되면 경고하지 않는다", () => {
    expect(getSlotContrastWarning(bubbleMe, {
      platform,
      slots,
      colors: { [bubbleMe.id]: "#FFFFFF" },
      selections,
      templateId,
      template,
      imageColorPalette: null,
      effectiveBackgrounds: { [bubbleMe.role]: "#202020" },
    })).toBeNull();
  });
});

describe("getSlotContrastWarning - send button pair", () => {
  const platform = "android";
  const slots = getThemeSlots(platform);
  const templateId = "basic";
  const template = getThemeTemplate(templateId);
  const selections = getInitialSlotCandidateSelections(slots, templateId, template);
  const sendButton = slots.find((slot) => slot.role === "chat_send_button_color")!;
  const sendIcon = slots.find((slot) => slot.role === "chat_send_icon_color")!;

  it("전송 버튼 배경은 입력창이 아니라 전송 아이콘과 비교한다", () => {
    const warning = getSlotContrastWarning(sendButton, {
      platform,
      slots,
      colors: { [sendButton.id]: "#FFFFFF", [sendIcon.id]: "#FFFFFF" },
      selections,
      templateId,
      template,
      imageColorPalette: null,
    });

    expect(warning).not.toBeNull();
    expect(warning!.backgroundLabel).toBe("전송 아이콘");
  });

  it("전송 아이콘도 버튼 배경과 충분히 대비되면 경고하지 않는다", () => {
    const warning = getSlotContrastWarning(sendIcon, {
      platform,
      slots,
      colors: { [sendButton.id]: "#1F2937", [sendIcon.id]: "#FFFFFF" },
      selections,
      templateId,
      template,
      imageColorPalette: null,
    });

    expect(warning).toBeNull();
  });
});

describe("getSlotContrastWarning - 고정 칩 배경", () => {
  const templateId = "basic";
  const template = getThemeTemplate(templateId);

  function warningFor(platform: "android" | "ios", role: "main_title_color" | "main_background_color" | "main_header_foreground_color", title: string, background: string) {
    const slots = getThemeSlots(platform);
    const find = (target: string) => slots.find((slot) => slot.role === target)!;
    return getSlotContrastWarning(find(role), {
      platform,
      slots,
      colors: { [find("main_title_color").id]: title, [find("main_header_foreground_color").id]: title, [find("main_background_color").id]: background },
      selections: getInitialSlotCandidateSelections(slots, templateId, template),
      templateId,
      template,
      imageColorPalette: null,
    });
  }

  it("어두운 테마의 밝은 이름 색은 #F5F5F5 위에서 안 보인다고 알리고 절충 회색을 권한다", () => {
    const warning = warningFor("android", "main_title_color", "#F5F6F7", "#111214");
    expect(warning).toMatchObject({ background: "#F5F5F5", minimumRatio: 3, suggestedColor: "#72777C" });
    expect(warning!.message).toContain("#F5F5F5");
  });

  it("절충 회색은 메인 배경 4.5:1 경고만 남고 더 바꿀 색을 권하지 않는다", () => {
    const warning = warningFor("android", "main_title_color", "#72777C", "#111214");
    expect(warning).toMatchObject({ backgroundLabel: "메인 배경", suggestedColor: null });
  });

  it("밝은 테마의 어두운 이름 색은 경고하지 않는다", () => {
    expect(warningFor("android", "main_title_color", "#1F2937", "#FFFFFF")).toBeNull();
    expect(warningFor("android", "main_background_color", "#1F2937", "#FFFFFF")).toBeNull();
  });

  it("어두운 배경색은 #191919 선택 칩 주의를 띄우되 자동 변경은 권하지 않는다", () => {
    expect(warningFor("android", "main_background_color", "#F5F6F7", "#111214")).toMatchObject({ background: "#191919", suggestedColor: null, severity: "info" });
  });

  it.each([
    ["#3A3E44", "#FFFFFF", null],
    ["#5C6066", "#FFFFFF", null],
    ["#5C6066", "#5C6066", "#FFFFFF"],
    ["#111214", "#FFFFFF", "#72777C"],
  ])("배경 %s 위 이름색 %s의 추천색은 %s", (background, title, suggestedColor) => {
    expect(warningFor("android", "main_title_color", title, background)).toMatchObject({ suggestedColor });
  });

  it.each([
    ["main_title_color", "iOS 선물하기 배경"],
    ["main_header_foreground_color", "iOS 비선택 칩 배경"],
  ] as const)("iOS의 밝은 %s은 #F5F5F5 위에서 안 보인다고 알리고 절충 회색을 권한다", (role, backgroundLabel) => {
    expect(warningFor("ios", role, "#F5F6F7", "#111214")).toMatchObject({ background: "#F5F5F5", backgroundLabel, minimumRatio: 3, suggestedColor: "#72777C" });
  });

  it("iOS의 어두운 배경색은 선택 칩 참고 안내만 띄운다", () => {
    expect(warningFor("ios", "main_background_color", "#F5F6F7", "#111214")).toMatchObject({ background: "#191919", suggestedColor: null, severity: "info" });
  });

  it.each(["main_title_color", "main_header_foreground_color"] as const)("iOS %s 추천색은 중간 밝기 배경에서 배경 대비를 3:1 아래로 깎지 않는다", (role) => {
    expect(warningFor("ios", role, "#FFFFFF", "#5C6066")).toMatchObject({ suggestedColor: null });
    expect(warningFor("ios", role, "#5C6066", "#5C6066")).toMatchObject({ suggestedColor: "#FFFFFF" });
  });

  it("Android 헤더 글자색에는 고정 칩 배경 규칙을 적용하지 않는다", () => {
    const warning = warningFor("android", "main_header_foreground_color", "#F5F6F7", "#111214");
    expect(warning?.background).not.toBe("#F5F5F5");
  });
});

describe("실기기에서 확인한 배경과 비교한다", () => {
  const template = getThemeTemplate("basic");
  const contextOf = (platform: "android" | "ios", colorsByRole: Record<string, string>) => {
    const slots = getThemeSlots(platform);
    const find = (role: string) => slots.find((slot) => slot.role === role)!;
    const colors = Object.fromEntries(Object.entries(colorsByRole).map(([role, color]) => [find(role).id, color]));
    return { find, context: { platform, slots, colors, selections: getInitialSlotCandidateSelections(slots, "basic", template), templateId: "basic" as const, template, imageColorPalette: null } };
  };

  it("Android 헤더 글자는 칩 줄 색이 아니라 메인 배경색과 비교한다", () => {
    const hidden = contextOf("android", { main_header_foreground_color: "#FFFFFF", main_header_color: "#000000", main_background_color: "#FFFFFF" });
    expect(getSlotContrastWarning(hidden.find("main_header_foreground_color"), hidden.context)).toMatchObject({ background: "#FFFFFF", backgroundLabel: "메인 배경" });
    const readable = contextOf("android", { main_header_foreground_color: "#FFFFFF", main_header_color: "#FFFFFF", main_background_color: "#000000" });
    expect(getSlotContrastWarning(readable.find("main_header_foreground_color"), readable.context)).toBeNull();
  });

  it("iOS 상단 탭 텍스트는 경고하지 않지만 추천 색에서는 글자색으로 남는다", () => {
    const { find, context } = contextOf("ios", { tab_text_color: "#FFFFFF", tab_background: "#FFFFFF" });
    expect(getSlotContrastWarning(find("tab_text_color"), context)).toBeNull();
    expect(getMinimumContrastRatio("tab_text_color")).toBe(3);
  });
});

/** 손대지 않은(또는 몇 색만 직접 고른) 상태를 편집기의 자동색 계산으로 만든다. `image`는 올린 메인 배경 이미지의 색이다. */
function autoState(platform: "android" | "ios", manual: Record<string, string> = {}, themeMode?: "dark", image: ImageColorPalette | null = null) {
  const slots = getThemeSlots(platform);
  const template = getThemeTemplate("basic");
  const selections = getInitialSlotCandidateSelections(slots, "basic", template);
  for (const id of Object.keys(manual)) selections[id] = `${id}:base`;
  const palettes = { mainActive: Boolean(image), main: image, chatActive: false, chat: null, passcodeActive: false, passcode: null, bubbleMe: null, bubbleYou: null };
  let colors: Record<string, string | undefined> = manual;
  for (let pass = 0; pass < 4; pass += 1) {
    const values = { slots, template, templateId: "basic" as const, colors, candidateSelections: selections, themeMode };
    colors = applyAutoColorRecommendations(slots, colors, selections, buildAutoColorRecommendations(values, palettes));
  }
  const context = { platform, slots, colors, selections, templateId: "basic" as const, template, imageColorPalette: image };
  const slot = (role: string) => slots.find((candidate) => candidate.role === role)!;
  const color = (role: string) => getResolvedColor(slot(role), colors, selections, "basic", template, slots)!;
  return { context, slot, color };
}

describe("자동 상태의 대비 경고", () => {
  it.each(["android", "ios"] as const)("%s 기본 라이트 상태에는 경고가 없다", (platform) => {
    const { context } = autoState(platform);
    expect(buildSlotContrastWarnings(context)).toEqual({});
  });

  it("다크 Android에서 칩 줄 색만 밝게 바꿔도 헤더 글자는 메인 배경에 맞춘다", () => {
    const chipRow = getThemeSlots("android").find((slot) => slot.role === "main_header_color")!.id;
    const background = getThemeSlots("android").find((slot) => slot.role === "main_background_color")!.id;
    const { context, slot, color } = autoState("android", { [chipRow]: "#FFFFFF", [background]: "#181A20" }, "dark");
    expect(color("main_header_foreground_color").toUpperCase()).toBe("#FFFFFF");
    expect(getSlotContrastWarning(slot("main_header_foreground_color"), context)).toBeNull();
  });

  it.each([undefined, "dark"] as const)("Android 이미지 테마(%s)의 헤더 글자는 평균색이 아니라 이미지 상단에 맞춘다", (themeMode) => {
    const image = { representative: "#E8E8E8", average: "#E8E8E8", top: "#101820", bottom: "#E8E8E8", accent: "#336699" };
    const { context, slot, color } = autoState("android", {}, themeMode, image);
    expect(color("main_header_foreground_color").toUpperCase()).toBe("#FFFFFF");
    expect(getContrastBackground("main_header_foreground_color", context).color).toBe("#101820");
    expect(getSlotContrastWarning(slot("main_header_foreground_color"), context)).toBeNull();
  });

  it.each(["notification_name_color", "direct_share_name_color"])("iOS %s은 어두운 배경에서 읽히는 색을 따른다", (role) => {
    const background = getThemeSlots("ios").find((slot) => slot.role === "main_background_color")!.id;
    const { context, slot, color } = autoState("ios", { [background]: "#111214" });
    expect(color(role).toUpperCase()).toBe("#FFFFFF");
    expect(getSlotContrastWarning(slot(role), context)).toBeNull();
  });

  it.each([
    ["notification_name_color", "알림 배경"],
    ["direct_share_name_color", "전달 완료 배경"],
  ])("직접 고른 iOS %s은 유지하고 안 보이면 경고한다", (role, backgroundLabel) => {
    const slots = getThemeSlots("ios");
    const id = slots.find((slot) => slot.role === role)!.id;
    const background = slots.find((slot) => slot.role === "main_background_color")!.id;
    const { context, slot, color } = autoState("ios", { [background]: "#111214", [id]: "#111111" });
    expect(color(role)).toBe("#111111");
    expect(getSlotContrastWarning(slot(role), context)).toMatchObject({ backgroundLabel, minimumRatio: 3 });
  });

  it.each(["#111214", "#16261E", "#121A2B", "#5C6066"])("다크 %s의 강조색은 더보기 배경에서 3:1을 넘는다", (main) => {
    for (const platform of ["android", "ios"] as const) {
      const background = getThemeSlots(platform).find((slot) => slot.role === "main_background_color")!.id;
      const { context, slot, color } = autoState(platform, { [background]: main }, "dark");
      expect(themeColorContrast(color("feature_primary_color"), color("main_body_secondary_cell_color"))).toBeGreaterThanOrEqual(3);
      expect(getSlotContrastWarning(slot("feature_primary_color"), context)).toBeNull();
    }
  });

  it("다크의 배지·버튼 색은 더보기 배경 보정을 받지 않는다", () => {
    const surfaces = { main: "#111214", header: "#111214", tab: "#111214", chat: "#111214", input: "#111214", passcode: "#111214", accent: "#333A55", top: "#111214" };
    const badge = ensureThemeColorContrast(surfaces.accent, surfaces.main, 3);
    for (const role of ["direct_share_button_color", "tab_light_banner_badge_background_color", "tab_banner_badge_background_color"]) {
      expect(darkRoleColor(role, surfaces)).toBe(badge);
    }
    expect(darkRoleColor("feature_primary_color", surfaces)).not.toBe(badge);
  });
});

describe("대비 맞춤 버튼 가드", () => {
  const slots = getThemeSlots("android");
  const template = getThemeTemplate("basic");
  const find = (role: string) => slots.find((slot) => slot.role === role)!;

  function warningFor(role: string, colors: Record<string, string>) {
    return getSlotContrastWarning(find(role), {
      platform: "android",
      slots,
      colors: Object.fromEntries(Object.entries(colors).map(([key, value]) => [find(key).id, value])),
      selections: getInitialSlotCandidateSelections(slots, "basic", template),
      templateId: "basic",
      template,
      imageColorPalette: null,
    });
  }

  it.each(["#FFFFFF", "#ffffff"])("추천색이 현재 색 %s과 같으면 버튼을 숨긴다", (current) => {
    const warning = warningFor("passcode_color", { passcode_background_color: "#7A8088", passcode_color: current });
    expect(warning).toMatchObject({ suggestedColor: null });
  });

  it("표시된 배경의 대비를 낮추는 색은 권하지 않는다", () => {
    const warning = warningFor("main_title_color", { main_background_color: "#7A8088", main_title_color: "#FFFFFF" });
    expect(warning).toMatchObject({ backgroundLabel: "메인 배경", suggestedColor: null });
  });

  it("대비가 올라가는 색은 계속 권한다", () => {
    const warning = warningFor("passcode_color", { passcode_background_color: "#111214", passcode_color: "#222222" });
    expect(warning!.suggestedColor).not.toBeNull();
  });
});
