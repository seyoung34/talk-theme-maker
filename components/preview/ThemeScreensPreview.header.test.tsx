import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ThemeScreensPreview } from "./factory/ThemeScreensPreview";
import { createThemeProjectAnalysis } from "@/lib/theme/project/diagnostics";
import { getInitialSlotCandidateSelections } from "@/lib/theme/project/state";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";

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
