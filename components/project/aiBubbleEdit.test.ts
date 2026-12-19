import { expect, it, vi } from "vitest";
import { openAiBubbleEditor } from "./aiBubbleEdit";
import type { MobileSheetSnap } from "./MobileEditSheet";
it.each(["collapsed", "half", "full"] as MobileSheetSnap[])("opens bubble fallback while preserving an expanded %s sheet", initial => {
  let snap = initial;
  const slots = [{ role: "chat_background" }, { role: "bubble_you_2" }];
  const selectSlot = vi.fn(), setMode = vi.fn(), clearPreview = vi.fn();
  openAiBubbleEditor({ slots, selectSlot, setMode, clearPreview, setSnap: value => { snap = typeof value === "function" ? value(snap) : value; } });
  expect(selectSlot).toHaveBeenCalledWith(slots[1]);
  expect(setMode).toHaveBeenCalledWith("edit");
  expect(clearPreview).toHaveBeenCalledOnce();
  expect(snap).toBe(initial === "collapsed" ? "half" : initial);
});
it("prefers the first own bubble and tolerates no bubble slot", () => {
  const selectSlot = vi.fn();
  const context = { selectSlot, setMode: vi.fn(), clearPreview: vi.fn(), setSnap: vi.fn() };
  const slots = [{ role: "bubble_you_1" }, { role: "bubble_me_1" }];
  openAiBubbleEditor({ ...context, slots });
  expect(selectSlot).toHaveBeenCalledWith(slots[1]);
  selectSlot.mockClear();
  openAiBubbleEditor({ ...context, slots: [{ role: "other" }] });
  expect(selectSlot).not.toHaveBeenCalled();
});
it("prefers the explicitly requested bubble role over bubble_me_1", () => {
  const selectSlot = vi.fn();
  const slots = [{ role: "bubble_me_1" }, { role: "bubble_you_2" }];
  openAiBubbleEditor({ slots, preferredRole: "bubble_you_2", selectSlot, setMode: vi.fn(), clearPreview: vi.fn(), setSnap: vi.fn() });
  expect(selectSlot).toHaveBeenCalledWith(slots[1]);
});
