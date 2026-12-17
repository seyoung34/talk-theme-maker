import { describe, expect, it } from "vitest";
import { chipForSlot, roleLabelKo, unsupportedTargetGuide } from "./editTargets";
describe("edit targets", () => {
  const ai = { hasPartnerImage: false, integrated: false };
  const slot = (role: string, kind = "image") => ({ id: "slot", role, kind });
  it("maps bubbles and partner fallback", () => {
    expect(chipForSlot(slot("bubble_you_1"), ai)).toMatchObject({ target: "character" });
    expect(chipForSlot(slot("bubble_you_2"), { ...ai, hasPartnerImage: true })).toMatchObject({ target: "partner" });
    expect(chipForSlot(slot("bubble_me_1"), { ...ai, integrated: true })).toMatchObject({ target: "bubble", kind: "unsupported" });
    expect(chipForSlot(slot("chat_background"), ai)).toMatchObject({ target: "background" });
  });
  it.each(["main_background", "tab_other"])("explains unsupported %s", (role) => expect(chipForSlot(slot(role), ai).kind).toBe("unsupported"));
  it.each([
    ["tab_icon_now_focused", "tab-icons"], ["tab_icon_friends", "tab-icons"], ["theme_icon", "profile"], ["profile_image_full_3", "profile"],
    ["passcode_indicator_4_checked", "lock-screen"], ["passcode_background", "lock-screen"],
  ])("makes %s editable as %s", (role, target) => expect(chipForSlot(slot(role), ai)).toMatchObject({ kind: "editable", target }));
  it("names roles in Korean", () => {
    expect(roleLabelKo("tab_icon_chats_focused")).toBe("채팅 탭 아이콘 (선택)");
    expect(roleLabelKo("theme_icon")).toBe("테마 아이콘");
    expect(roleLabelKo("passcode_indicator_2_checked")).toBe("잠금 표시 2 (입력됨)");
    expect(roleLabelKo("unknown_role")).toBe("unknown_role");
  });
  it("keeps colors directly editable", () => expect(chipForSlot(slot("passcode_color", "color"), ai).kind).toBe("direct"));
  it("explains engine unsupported responses", () => expect(unsupportedTargetGuide("bubble")).toContain("말풍선 슬롯"));
});
