import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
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

function mountControlled(density: "desktop" | "compact", slot = background, initial = "#FFFFFF", accent?: string) {
  const handle: { setValue: (value: string) => void } = { setValue: () => undefined };
  function Host({ slotKey }: { slotKey: string }) {
    const [value, setValue] = useState(initial);
    handle.setValue = setValue;
    const colors = { [slot.id]: value };
    const context: PaletteContext = { platform: "android", slots, colors, selections, templateId: "basic", template, imageColorPalette: null, themeMode: "light", imageBackedRoles: [], colorSeeds: accent ? { accent } : undefined };
    const candidates = buildSlotCandidates(slot, {}, colors, selections, "basic", template, slots);
    return <ColorPalettePanel key={slotKey} slot={slot} value={value} candidates={candidates} context={context} density={density}
      onPick={(color) => setValue(color)} onApplyTone={(pick: TonePick) => setValue(pick.color)} />;
  }
  const view = render(<Host slotKey="a" />);
  return { handle, rerenderWithKey: (slotKey: string) => view.rerender(<Host slotKey={slotKey} />) };
}
const labels = () => swatches().map((item) => item.getAttribute("aria-label"));

it("모바일 내 테마는 두 그룹을 열두 칸으로 접고 더 보기로 나머지를 보여준다", () => {
  mountControlled("compact", background, "#D4EBF9", "#3366CC");
  expect(screen.getByText("테마에서 쓰는 색")).toBeTruthy();
  expect(screen.getByText("어울리는 색")).toBeTruthy();
  expect(swatches().length).toBeLessThanOrEqual(12);
  const count = swatches().length;
  fireEvent.click(screen.getByRole("button", { name: "더 보기" }));
  expect(swatches().length).toBeGreaterThan(count);
});

it("내 테마는 한 번 클릭한 직후와 두 번 클릭한 직후 모두 순서가 같다", () => {
  mountControlled("desktop", background, "#D4EBF9");
  const before = labels();
  fireEvent.click(swatches()[3]);
  expect(labels()).toEqual(before);
  fireEvent.click(swatches()[1]);
  expect(labels()).toEqual(before);
});

it("목록 밖 색을 HEX·피커로 넣어도 내 테마·추천 색 견본이 밀리지 않는다", () => {
  const { handle } = mountControlled("desktop", background, "#D4EBF9");
  const theme = labels();
  act(() => handle.setValue("#123456"));
  expect(labels()).toEqual(theme);
  open("추천 색");
  open("지금 색");
  const recommended = labels();
  act(() => handle.setValue("#654321"));
  expect(labels()).toEqual(recommended);
  act(() => handle.setValue("#ABCDEF"));
  expect(labels()).toEqual(recommended);
});

it("같은 슬롯이라도 투명도가 바뀌면 대비 안내가 새 값으로 갱신된다", () => {
  const { handle } = mountControlled("compact", title, "#1F2937");
  open("추천 색");
  expect(screen.queryByText(/투명도를 높여 주세요/)).toBeNull();
  act(() => handle.setValue("#101F2937"));
  expect(screen.getByText(/투명도를 높여 주세요/)).toBeTruthy();
  act(() => handle.setValue("#FF1F2937"));
  expect(screen.queryByText(/투명도를 높여 주세요/)).toBeNull();
});

it("내 테마에서도 투명도가 낮아 후보가 없으면 이유를 안내한다", () => {
  const { handle } = mountControlled("compact", title, "#1F2937");
  expect(screen.queryByText(/현재 배경과 투명도에 맞는 색이 없어요/)).toBeNull();
  act(() => handle.setValue("#101F2937"));
  expect(screen.getByText(/현재 배경과 투명도에 맞는 색이 없어요/)).toBeTruthy();
});

it("탭을 다시 열거나 슬롯이 바뀌면 최신 색으로 팔레트를 새로 만든다", () => {
  const { handle, rerenderWithKey } = mountControlled("desktop", background, "#D4EBF9");
  open("추천 색");
  open("지금 색");
  const first = labels();
  act(() => handle.setValue("#123456"));
  expect(labels()).toEqual(first);
  open("무채색");
  open("추천 색");
  open("지금 색");
  expect(labels()).not.toEqual(first);
  const reopened = labels();
  rerenderWithKey("b");
  open("추천 색");
  open("지금 색");
  expect(labels()).toEqual(reopened);
});

it("다른 슬롯의 색이 밖에서 바뀌면 내 테마가 갱신되고, 이 슬롯의 색 편집에는 고정된다", () => {
  let setOther: (value: string) => void = () => undefined;
  let setOwn: (value: string) => void = () => undefined;
  function Host() {
    const [own, setOwnState] = useState("#D4EBF9");
    const [other, setOtherState] = useState("#AA0000");
    setOther = setOtherState;
    setOwn = setOwnState;
    const colors = { [background.id]: own, [title.id]: other };
    const context: PaletteContext = { platform: "android", slots, colors, selections, templateId: "basic", template, imageColorPalette: null, themeMode: "light", imageBackedRoles: [] };
    const candidates = buildSlotCandidates(background, {}, colors, selections, "basic", template, slots);
    return <ColorPalettePanel slot={background} value={own} candidates={candidates} context={context} density="desktop" onPick={setOwnState} onApplyTone={(pick: TonePick) => setOwnState(pick.color)} />;
  }
  render(<Host />);
  expect(labels()).toContain("#AA0000");
  act(() => setOwn("#123456"));
  expect(labels()).toContain("#AA0000");
  expect(labels()).not.toContain("#123456");
  act(() => setOther("#00AA55"));
  expect(labels()).toContain("#00AA55");
  expect(labels()).not.toContain("#AA0000");
});
