import { describe, expect, it } from "vitest";
import { getListSlots, splitSlotsByLevel } from "@/components/project/slotListModel";
import { getThemeSlots } from "@/lib/theme/templates";

const slots = getThemeSlots("android");

describe("slotListModel", () => {
  it("배경 짝의 색상 슬롯만 목록에서 뺀다", () => {
    const image = slots.find((slot) => slot.role === "chat_background")!;
    const pairColor = slots.find((slot) => slot.role === "chat_background_color")!;
    const other = slots.find((slot) => slot.kind === "color" && !["main_background_color", "chat_background_color", "passcode_background_color", "tab_background"].includes(slot.role))!;
    const listed = getListSlots([image, pairColor, other], slots);
    expect(listed).toEqual([image, other]);
  });

  it("고급 옵션을 기본 슬롯과 나눈다", () => {
    const advanced = slots.find((slot) => slot.optionLevel === "advanced");
    const basic = slots.find((slot) => slot.optionLevel !== "advanced")!;
    expect(advanced).toBeDefined();
    const { basicSlots, advancedSlots } = splitSlotsByLevel([basic, advanced!]);
    expect(basicSlots).toEqual([basic]);
    expect(advancedSlots).toEqual([advanced]);
  });
});
