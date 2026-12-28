import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ColorEditorCore, normalizeRgbHex } from "./ColorEditorCore";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import { setThemeColorRgb } from "@/lib/theme/color";
import type { SlotEditorSharedProps } from "./types";

afterEach(cleanup);
const slots = getThemeSlots("android");
const slot = slots.find(item => item.kind === "color" && item.autoColorRecipe)!;
const value = "#80123456";
function mount(density: "desktop" | "compact") {
  const onChange = vi.fn();
  const common = { slot, platform: "android" as const, value, onChange, isAutoColor: false, canApplyAutoColor: true, canApplyAutoColorToAll: false, autoColorSummary: { linked: 0, total: 0 }, onApplyAutoColor: vi.fn(), onApplyAutoColorToAll: vi.fn(), onRestoreDerivedLink: vi.fn(), palette: null };
  if (density === "desktop") render(<ColorEditorCore {...common} density="desktop" />);
  else {
    const props = { ...common, slots, colors: { [slot.id]: value }, selections: {}, uploads: {}, adminAssets: [], templateId: "basic", template: getThemeTemplate("basic"), onColorChange: onChange, onUnlinkColor: vi.fn() } as unknown as SlotEditorSharedProps;
    render(<ColorEditorCore {...props} slot={slot} density="compact" colorState={{ isAutoColor: false, canApplyAutoColor: true, onApplyAutoColor: vi.fn() }} />);
  }
  return onChange;
}
it.each(["desktop", "compact"] as const)("preserves alpha when committing RGB in %s density", density => {
  const onChange = mount(density);
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value: "#abcdef" } });
  if (density === "compact") {
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.blur(input);
  }
  expect(onChange).toHaveBeenCalledWith(slot, setThemeColorRgb(value, "#ABCDEF"));
});
it("retains desktop validation feedback without committing invalid RGB", () => {
 const onChange = mount("desktop");
 fireEvent.change(screen.getByRole("textbox"), { target: { value: "#123" } });
 expect(screen.getByRole("textbox")).toHaveAttribute("aria-invalid", "true");
 expect(screen.getByRole("alert")).toBeVisible();
 expect(onChange).not.toHaveBeenCalled();
});
it("retains compact silent reset on invalid blur and Enter commit", () => {
 const onChange = mount("compact");
 const input = screen.getByRole("textbox");
 fireEvent.change(input, { target: { value: "#123" } });
 fireEvent.blur(input);
 expect(input).toHaveValue("#123456");
 expect(onChange).not.toHaveBeenCalled();
 fireEvent.change(input, { target: { value: "abcdef" } });
 fireEvent.keyDown(input, { key: "Enter" });
 expect(onChange).toHaveBeenCalledWith(slot, setThemeColorRgb(value, "#ABCDEF"));
});
it("rejects alpha-bearing and malformed hex values", () => {
 expect(normalizeRgbHex(" abcdef ")).toBe("#ABCDEF");
 for (const input of ["#123", "#80123456", "invalid"]) expect(normalizeRgbHex(input)).toBeNull();
});
it.each([["notification_name_color", /새로운 알림/], ["direct_share_name_color", "전달 완료"]] as const)("%s의 미리보기에 고른 색을 보여 준다", (role, text) => {
  const nameSlot = getThemeSlots("ios").find((item) => item.role === role)!;
  render(<ColorEditorCore slot={nameSlot} platform="ios" value="#AB12CD" onChange={vi.fn()} isAutoColor={false} canApplyAutoColor={false} canApplyAutoColorToAll={false} autoColorSummary={{ linked: 0, total: 0 }} onApplyAutoColor={vi.fn()} onApplyAutoColorToAll={vi.fn()} onRestoreDerivedLink={vi.fn()} palette={null} density="desktop" />);
  expect(screen.getByText(text).closest<HTMLElement>("[style]")!.style.color).toBe("#AB12CD");
});
