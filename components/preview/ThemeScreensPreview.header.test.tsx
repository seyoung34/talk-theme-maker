import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ThemeScreensPreview } from "./factory/ThemeScreensPreview";
import { createThemeProjectAnalysis } from "@/lib/theme/project/diagnostics";
import { getInitialSlotCandidateSelections } from "@/lib/theme/project/state";
import { previewLabels } from "@/lib/theme/systemTemplates/previewScreenData";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import type { ThemePlatform, ThemeResourceRole } from "@/lib/theme/types";

afterEach(cleanup);
it.each(["main_background", "main_background_color"])("highlights iOS header for %s and selects its independent color", role => {
  const template = getThemeTemplate("basic");
  const slots = getThemeSlots("ios");
  const selections = getInitialSlotCandidateSelections(slots, "basic", template);
  const analysis = createThemeProjectAnalysis(template, "ios", slots, {}, {}, selections);
  const onSelectSlot = vi.fn();
  render(<ThemeScreensPreview analysis={analysis} section="tabs" slots={slots} selectedSlotId={slots.find(slot => slot.role === role)!.id} colors={{}} selections={selections} template={template} templateId="basic" onSelectSlot={onSelectSlot} />);
  const header = screen.getByText("전체").parentElement!.parentElement!;
  expect(header.className).toContain("ring-2 ring-inset");
  fireEvent.click(header);
  expect(onSelectSlot).toHaveBeenCalledWith(slots.find(slot => slot.role === "main_background_color")!.id);
});

function renderScreen(platform: ThemePlatform, section: "main" | "tabs" | "more", colorsByRole: Partial<Record<ThemeResourceRole, string>> = {}, selectedRole?: ThemeResourceRole, withImage = false) {
  const template = getThemeTemplate("basic");
  const slots = getThemeSlots(platform);
  const idOf = (role: ThemeResourceRole) => slots.find((slot) => slot.role === role)!.id;
  const colors = Object.fromEntries(Object.entries(colorsByRole).map(([role, color]) => [idOf(role as ThemeResourceRole), color]));
  const selections = getInitialSlotCandidateSelections(slots, "basic", template);
  const image = idOf("main_background");
  if (withImage) selections[image] = `${image}:upload:1`;
  const uploads = withImage ? { [image]: [{ id: `${image}:upload:1`, source: "user" as const, file: new File([new Uint8Array(4)], "bg.png", { type: "image/png" }) }] } : {};
  const analysis = createThemeProjectAnalysis(template, platform, slots, uploads, colors, selections);
  const onSelectSlot = vi.fn();
  render(<ThemeScreensPreview analysis={analysis} section={section} slots={slots} selectedSlotId={selectedRole && idOf(selectedRole)} colors={colors} selections={selections} template={template} templateId="basic" onSelectSlot={onSelectSlot} />);
  return { onSelectSlot, idOf };
}

it.each([["ios", "main"], ["ios", "more"], ["android", "main"], ["android", "more"]] as const)("%s %s 화면의 섹션 제목은 자기 색을 쓰고 자기 슬롯을 고른다", (platform, section) => {
  const { onSelectSlot, idOf } = renderScreen(platform, section, { main_section_title_color: "#FFCC00", main_description_color: "#123456" }, "main_section_title_color");
  const title = screen.getByText(section === "main" ? previewLabels.updates : "게임플레이");
  expect(title.style.color || title.closest("button")!.style.color).toBe("#FFCC00");
  expect(title.closest("button")!.className).toContain("ring");
  fireEvent.click(title);
  if (section === "main") fireEvent.click(screen.getByText(previewLabels.birthdays));
  expect(onSelectSlot.mock.calls.every(([id]) => id === idOf("main_section_title_color"))).toBe(true);
});

const probe = { main_title_color: "#AA0001", main_header_foreground_color: "#AA0002", main_background_color: "#AA0003" } as const;
const androidProbe = { ...probe, main_header_color: "#AA0004" } as const;
const colorOf = (element: Element) => (element as HTMLElement).style.color;

it("iOS 친구 탭 상단은 이름 색을 쓰고 이름 슬롯을 고른다", () => {
  const { onSelectSlot, idOf } = renderScreen("ios", "main", probe, "main_title_color");
  const header = document.querySelector("svg.lucide-search")!.closest("button")!;
  expect(colorOf(header.querySelector("strong")!)).toBe(probe.main_title_color);
  expect(colorOf(header.querySelector("svg")!.parentElement!)).toBe(probe.main_title_color);
  expect(header.className).toContain("ring-2");
  fireEvent.click(header);
  expect(onSelectSlot.mock.calls).toEqual([[idOf("main_title_color")]]);
});

it("iOS 채팅 탭은 제목만 헤더 글자색이고 아이콘은 이름 색이다", () => {
  const { onSelectSlot, idOf } = renderScreen("ios", "tabs", probe);
  const header = document.querySelector("button svg.lucide-search")!.closest("button")!;
  const icons = header.querySelector("svg")!.parentElement!;
  expect(colorOf(header.querySelector("strong")!)).toBe(probe.main_header_foreground_color);
  expect(colorOf(icons)).toBe(probe.main_title_color);
  fireEvent.click(icons);
  fireEvent.click(header);
  expect(onSelectSlot.mock.calls).toEqual([[idOf("main_title_color")], [idOf("main_header_foreground_color")]]);
});

it.each(["main", "tabs"] as const)("Android %s 화면은 맨 위에 메인 배경색, 칩 줄에 헤더 배경색을 깐다", (section) => {
  const { onSelectSlot, idOf } = renderScreen("android", section, androidProbe, "main_background_color");
  const header = document.querySelector("svg.lucide-search")!.closest("button")!;
  expect(header.style.backgroundColor).toBe(probe.main_background_color);
  expect(header.className).toContain("ring-2");
  expect(colorOf(header.querySelector("strong")!)).toBe(probe.main_header_foreground_color);
  fireEvent.click(header);
  expect(onSelectSlot.mock.calls).toEqual([[idOf("main_background_color")]]);

  const chipRow = section === "main" ? screen.getByText(previewLabels.recommend).parentElement! : screen.getByText("전체").parentElement!.parentElement!;
  expect(chipRow.style.backgroundColor).toBe(androidProbe.main_header_color);
  fireEvent.click(chipRow);
  expect(onSelectSlot).toHaveBeenLastCalledWith(idOf("main_header_color"));
});

it.each(["ios", "android"] as const)("%s 더보기의 선택된 칩은 글자색인 메인 배경색을 고른다", (platform) => {
  const { onSelectSlot, idOf } = renderScreen(platform, "more", probe, "main_background_color");
  const chip = screen.getByText("홈");
  expect(colorOf(chip)).toBe(probe.main_background_color);
  expect(chip.className).toContain("ring-2");
  fireEvent.click(chip);
  expect(onSelectSlot.mock.calls).toEqual([[idOf("main_background_color")]]);
});

it.each(["main", "tabs", "more"] as const)("Android %s 화면은 배경 이미지가 있으면 맨 위에 이미지가 비친다", async (section) => {
  renderScreen("android", section, androidProbe, undefined, true);
  const header = document.querySelector("svg.lucide-search")!.closest("button")!;
  if (section === "more") {
    await waitFor(() => expect(header.style.backgroundImage).toContain("url("));
    return;
  }
  await waitFor(() => expect(header.style.backgroundColor).toBe(""));
  expect(header.closest<HTMLElement>('[role="button"]')!.style.backgroundImage).toContain("url(");
});
