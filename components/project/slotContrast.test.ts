import { describe, expect, it } from "vitest";
import { buildSlotContrastWarnings, getSlotContrastWarning } from "@/components/project/slotContrast";
import { getInitialSlotCandidateSelections } from "@/lib/theme/project/state";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";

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
