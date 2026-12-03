import { describe, expect, it } from "vitest";
import { chipForSlot, unsupportedTargetGuide } from "./editTargets";
describe("edit targets", () => {
  const ai = { hasPartnerImage: false, integrated: false };
  const slot = (role: string, kind = "image") => ({ id: "slot", role, kind });
  it("maps bubbles and partner fallback", () => {
    expect(chipForSlot(slot("bubble_you_1"), ai)).toMatchObject({ target: "character" });
    expect(chipForSlot(slot("bubble_you_2"), { ...ai, hasPartnerImage: true })).toMatchObject({ target: "partner" });
    expect(chipForSlot(slot("bubble_me_1"), { ...ai, integrated: true })).toMatchObject({ target: "bubble", kind: "unsupported" });
    expect(chipForSlot(slot("chat_background"), ai)).toMatchObject({ target: "background" });
  });
  it.each(["main_background", "tab_icon_now_focused", "theme_icon", "profile_image_full_3", "passcode_indicator_4_checked"])("explains unsupported %s", (role) => expect(chipForSlot(slot(role), ai).kind).toBe("unsupported"));
  it("keeps colors directly editable", () => expect(chipForSlot(slot("passcode_color", "color"), ai).kind).toBe("direct"));
  it("explains engine unsupported responses", () => expect(unsupportedTargetGuide("bubble")).toContain("한 그림"));
});
