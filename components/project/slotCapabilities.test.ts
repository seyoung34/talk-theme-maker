import { describe, expect, it } from "vitest";
import { getSlotCapabilities } from "@/components/project/slotCapabilities";
import { getThemeSlots } from "@/lib/theme/templates";

const androidSlots = getThemeSlots("android");
const iosSlots = getThemeSlots("ios");
const bySlot = (slots: typeof androidSlots, role: string) => slots.find((slot) => slot.role === role)!;

describe("getSlotCapabilities", () => {
  it.each(["main_background", "chat_background", "passcode_background", "tab_background_image"])("%s: 배경 짝 이미지는 라벨 접미사를 떼고 색상 슬롯과 짝이다", (role) => {
    const image = bySlot(androidSlots, role);
    const caps = getSlotCapabilities(image, androidSlots);
    expect(caps.kind).toBe("image");
    expect(caps.backgroundPair?.imageSlot).toBe(image);
    expect(caps.backgroundPair?.colorSlot.kind).toBe("color");
    expect(caps.displayLabel).toBe(image.label.replace(/ 이미지$/, ""));
    expect(caps.hiddenInList).toBe(false);
  });

  it("배경 짝의 색상 슬롯은 목록에서 숨기고 같은 짝을 가리킨다", () => {
    const image = bySlot(androidSlots, "chat_background");
    const color = bySlot(androidSlots, "chat_background_color");
    const caps = getSlotCapabilities(color, androidSlots);
    expect(caps.kind).toBe("color");
    expect(caps.hiddenInList).toBe(true);
    expect(caps.backgroundPair).toEqual({ imageSlot: image, colorSlot: color });
  });

  it("iOS 메인 배경색은 헤더를 겸하므로 짝이 없고 목록에 남는다", () => {
    const caps = getSlotCapabilities(bySlot(iosSlots, "main_background_color"), iosSlots);
    expect(caps.backgroundPair).toBeNull();
    expect(caps.hiddenInList).toBe(false);
  });

  it("배경 이미지 role만 색상 자동 맞춤 안내를 일으킨다", () => {
    expect(getSlotCapabilities(bySlot(androidSlots, "main_background"), androidSlots).triggersBackgroundAutoColorNotice).toBe(true);
    expect(getSlotCapabilities(bySlot(androidSlots, "tab_background_image"), androidSlots).triggersBackgroundAutoColorNotice).toBe(false);
    expect(getSlotCapabilities(bySlot(androidSlots, "tab_icon_friends"), androidSlots).triggersBackgroundAutoColorNotice).toBe(false);
  });

  it("탭 아이콘은 일반/선택됨 배지를 갖고 그룹 단위 컨텍스트 키를 쓴다", () => {
    const normal = getSlotCapabilities(bySlot(androidSlots, "tab_icon_friends"), androidSlots);
    const focused = androidSlots.filter((slot) => slot.role.startsWith("tab_icon_") && slot.role.endsWith("_focused"));
    expect(normal.badge).toBe("일반");
    expect(focused.length).toBeGreaterThan(0);
    expect(getSlotCapabilities(focused[0], androidSlots).badge).toBe("선택됨");
    expect(normal.candidateContextKey).toBe(bySlot(androidSlots, "tab_icon_friends").group === "icons" ? "icons" : bySlot(androidSlots, "tab_icon_friends").id);
    const other = androidSlots.find((slot) => slot.role.startsWith("tab_icon_") && slot.role !== "tab_icon_friends" && slot.group === "icons");
    if (other) expect(getSlotCapabilities(other, androidSlots).candidateContextKey).toBe("icons");
  });

  it("말풍선 슬롯은 쌍·면·변형을 선언한다", () => {
    const me1 = getSlotCapabilities(bySlot(androidSlots, "bubble_me_1"), androidSlots);
    expect(me1).toMatchObject({ isBubble: true, bubbleSlot: "me", bubbleVariant: "first", pairedBubbleRole: "bubble_me_2", editableInBubbleEditor: true });
    expect(getSlotCapabilities(bySlot(androidSlots, "bubble_you_2"), androidSlots)).toMatchObject({ bubbleSlot: "you", bubbleVariant: "group", pairedBubbleRole: "bubble_you_1" });
    expect(getSlotCapabilities(bySlot(androidSlots, "main_background"), androidSlots)).toMatchObject({ isBubble: false, bubbleSlot: null, bubbleVariant: null });
  });

  it("스플래시 합성은 Android 스플래시 두 슬롯만 연다", () => {
    expect(getSlotCapabilities(bySlot(androidSlots, "splash"), androidSlots).canComposeSplash).toBe(true);
    expect(getSlotCapabilities(bySlot(androidSlots, "splash_landscape"), androidSlots).canComposeSplash).toBe(true);
    expect(getSlotCapabilities(bySlot(androidSlots, "main_background"), androidSlots).canComposeSplash).toBe(false);
  });

  it("후보 배치는 wallpaper/color/image로 선언한다", () => {
    expect(getSlotCapabilities(bySlot(androidSlots, "main_background"), androidSlots).candidateLayout).toBe("wallpaper");
    expect(getSlotCapabilities(bySlot(androidSlots, "chat_background_color"), androidSlots).candidateLayout).toBe("color");
  });
});
