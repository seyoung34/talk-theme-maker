import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { addRecentColor } from "@/components/project/color-picker/recentColors";
import { buildSlotCandidates } from "@/components/project/projectModel";
import type { PaletteContext, TonePick } from "@/components/project/slotPalette";
import { getInitialSlotCandidateSelections } from "@/lib/theme/project/state";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import { ColorPalettePanel } from "./ColorPalettePanel";

const slots = getThemeSlots("android");
const template = getThemeTemplate("basic");
const selections = getInitialSlotCandidateSelections(slots, "basic", template);
const background = slots.find((slot) => slot.role === "main_background_color")!;
const title = slots.find((slot) => slot.role === "main_title_color")!;

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

function mount(density: "desktop" | "compact", slot = background, initial = "#FFFFFF") {
  const onPick = vi.fn();
  const onApplyTone = vi.fn();
  function Host() {
    const [value, setValue] = useState(initial);
    const colors = { [slot.id]: value };
    const context: PaletteContext = { platform: "android", slots, colors, selections, templateId: "basic", template, imageColorPalette: null, themeMode: "light", imageBackedRoles: [] };
    const candidates = buildSlotCandidates(slot, {}, colors, selections, "basic", template, slots);
    return <ColorPalettePanel slot={slot} value={value} candidates={candidates} context={context} density={density}
      onPick={(color) => { setValue(color); onPick(color); }}
      onApplyTone={(pick: TonePick) => { setValue(pick.color); onApplyTone(pick); }} />;
  }
  render(<Host />);
  return { onPick, onApplyTone };
}
const open = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const swatches = () => screen.getAllByRole("button").filter((button) => /#[0-9A-F]{6}$/.test(button.getAttribute("aria-label") ?? ""));

it.each(["desktop", "compact"] as const)("%s: 탭은 같고 내 테마·무채색은 이 슬롯만 바꾼다", (density) => {
  const { onPick, onApplyTone } = mount(density);
  expect(within(screen.getByRole("group", { name: "팔레트 종류" })).getAllByRole("button").map((tab) => tab.textContent)).toEqual(["내 테마", "추천 색", "무채색"]);
  expect(swatches().length).toBeLessThanOrEqual(density === "compact" ? 12 : 18);
  open("무채색");
  expect(swatches()).toHaveLength(12);
  fireEvent.click(swatches()[3]);
  expect(onPick).toHaveBeenCalledOnce();
  expect(onApplyTone).not.toHaveBeenCalled();
});

it("추천 색은 계열과 단계를 읽어 주고 톤으로 적용하며, 고른 칸을 표시한다", () => {
  const { onPick, onApplyTone } = mount("compact");
  open("추천 색");
  open("핑크");
  const swatch = screen.getByRole("button", { name: "핑크, 3단계, #FFDEE6" });
  fireEvent.click(swatch);
  expect(onApplyTone).toHaveBeenCalledWith({ color: "#FFDEE6", family: "pink", seedColor: "#FFFFFF", step: 2 });
  expect(onPick).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "핑크, 3단계, #FFDEE6" })).toHaveAttribute("aria-pressed", "true");
  expect(swatches().filter((item) => item.getAttribute("aria-pressed") === "true")).toHaveLength(1);
});

it("고른 계열은 다른 슬롯에서도 유지된다", () => {
  mount("compact");
  open("추천 색");
  open("민트");
  cleanup();
  mount("compact", title, "#1F2937");
  open("추천 색");
  expect(screen.getByRole("button", { name: "민트" })).toHaveAttribute("aria-pressed", "true");
});

it("지금 색 계열은 연달아 골라도 견본이 흔들리지 않는다", () => {
  mount("desktop", background, "#D4EBF9");
  open("추천 색");
  open("지금 색");
  const before = swatches().map((item) => item.getAttribute("aria-label"));
  fireEvent.click(swatches()[5]);
  fireEvent.click(swatches()[0]);
  expect(swatches().map((item) => item.getAttribute("aria-label"))).toEqual(before);
});

it("최근 사용은 데스크톱에만 보이고 이 슬롯만 바꾼다", () => {
  addRecentColor("#ABCDEF");
  mount("compact");
  open("추천 색");
  expect(screen.queryByRole("group", { name: "최근 사용" })).toBeNull();
  cleanup();
  const { onPick, onApplyTone } = mount("desktop");
  open("추천 색");
  fireEvent.click(within(screen.getByRole("group", { name: "최근 사용" })).getByRole("button", { name: "#ABCDEF" }));
  expect(onPick).toHaveBeenCalledWith("#ABCDEF");
  expect(onApplyTone).not.toHaveBeenCalled();
});

it("너무 투명한 글자는 투명도를 높이라고 안내한다", () => {
  mount("compact", title, "#101F2937");
  open("추천 색");
  expect(screen.getByText(/투명도를 높여 주세요/)).toBeTruthy();
});

it("내 테마·무채색은 같은 슬롯에서 색을 골라도 견본 순서가 유지된다", () => {
  mount("desktop", background, "#D4EBF9");
  const before = swatches().map((item) => item.getAttribute("aria-label")?.replace(/^.*, /, ""));
  fireEvent.click(swatches()[Math.min(3, swatches().length - 1)]);
  fireEvent.click(swatches()[0]);
  expect(swatches().map((item) => item.getAttribute("aria-label"))).toEqual(before.map((color) => color));
  open("무채색");
  const neutral = swatches().map((item) => item.getAttribute("aria-label"));
  fireEvent.click(swatches()[5]);
  fireEvent.click(swatches()[1]);
  expect(swatches().map((item) => item.getAttribute("aria-label"))).toEqual(neutral);
});

it("추천 색은 같은 슬롯에서 톤을 골라도 목록이 재계산되지 않는다", () => {
  mount("desktop", title, "#1F2937");
  open("추천 색");
  const before = swatches().map((item) => item.getAttribute("aria-label"));
  fireEvent.click(swatches()[2]);
  fireEvent.click(swatches()[4]);
  expect(swatches().map((item) => item.getAttribute("aria-label"))).toEqual(before);
});
