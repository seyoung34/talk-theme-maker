import { describe, expect, it } from "vitest";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import { getInheritedSourceSlot, getInitialSlotCandidateSelections, slotStatusLabel } from "./state";
import { resolveProjectImageSource, shouldUseDerivedAssetSource } from "./assetSource";
import { getDesktopBackgroundSourcePair } from "@/components/project/projectImporterHelpers";
import { getCandidateCardWidthClass } from "@/components/project/candidateLayout";

const template = getThemeTemplate("basic");
describe("QA round 5 shared sources", () => {
  it.each(["android", "ios"] as const)("normalizes all four background pairs while preserving independent iOS header color on %s", platform => {
    const slots = getThemeSlots(platform);
    for (const [role, colorRole] of [
      ["main_background", "main_background_color"],
      ["chat_background", "chat_background_color"],
      ["passcode_background", "passcode_background_color"],
      ["tab_background_image", "tab_background"],
    ]) {
      const image = slots.find(s => s.role === role)!;
      const color = slots.find(s => s.role === colorRole)!;
      if (platform === "ios" && role === "main_background") expect(getDesktopBackgroundSourcePair(color, slots)).toBeNull();
      else expect(getDesktopBackgroundSourcePair(color, slots)?.imageSlot).toBe(image);
      expect(getDesktopBackgroundSourcePair(image, slots)?.colorSlot).toBe(color);
    }
  });
  it.each(["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"])("inherits %s until explicitly selected", role => {
    const slots = getThemeSlots("ios");
    const base = slots.find(s => s.role === role)!;
    const selected = slots.find(s => s.role === `${role}_selected`)!;
    const selections = getInitialSlotCandidateSelections(slots, "basic", template);
    expect(getInheritedSourceSlot(selected, {}, selections, "basic", template, slots)).toBe(base);
    expect(slotStatusLabel(selected, {}, {}, selections, "basic", template, slots)).toBe("기본 말풍선과 동일(연동)");
    const file = new File(["own"], "own.png");
    const uploads = { [selected.id]: [{ id: "own", file }] };
    expect(getInheritedSourceSlot(selected, uploads, { ...selections, [selected.id]: "own" }, "basic", template, slots)).toBeUndefined();
    expect(resolveProjectImageSource(selected, uploads, { ...selections, [selected.id]: "own" }, "basic", template, slots).upload).toBe(file);
  });
  it("uses AI theme icon for the visible launcher and its export derivatives", () => {
    const slots = getThemeSlots("android");
    const icon = slots.find(s => s.role === "theme_icon")!;
    const launcher = slots.find(s => s.role === "launcher_background")!;
    const file = new File(["icon"], "icon.png");
    const uploads = { [icon.id]: [{ id: "ai-icon", file }] };
    const selections = { ...getInitialSlotCandidateSelections(slots, "basic", template), [icon.id]: "ai-icon" };
    expect(getInheritedSourceSlot(launcher, {}, selections, "basic", template, slots)).toBeUndefined();
    expect(resolveProjectImageSource(launcher, uploads, selections, "basic", template, slots).upload).toBe(file);
    for (const role of ["launcher_icon", "launcher_round", "launcher_foreground"]) {
      const slot = slots.find(s => s.role === role)!;
      expect(shouldUseDerivedAssetSource(slot, uploads, selections, "basic", template, slots)).toBe(true);
      expect(resolveProjectImageSource(slot, uploads, selections, "basic", template, slots).upload).toBe(file);
    }
    expect(getInheritedSourceSlot(launcher, { ...uploads, [launcher.id]: [{ id: "own", file }] }, { ...selections, [launcher.id]: "own" }, "basic", template, slots)).toBeUndefined();
  });
  it("enlarges titleless upload cards without changing named cards", () => {
    expect(getCandidateCardWidthClass("image", true)).toBe("w-[120px] shrink-0");
    expect(getCandidateCardWidthClass("image")).toBe("w-[96px] shrink-0");
  });
});
