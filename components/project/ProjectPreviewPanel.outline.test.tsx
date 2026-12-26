import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const drawBubble = vi.hoisted(() => vi.fn());
vi.mock("@/lib/theme/preview/bubbleCanvas", async (original) => ({ ...(await original<object>()), drawBubble }));

import { createThemeProjectAnalysis } from "@/lib/theme/project/diagnostics";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import { sampleMessages } from "@/components/preview/factory/chatroom/layout";
import { ProjectPreviewPanel } from "./ProjectPreviewPanel";

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(new Proxy({ measureText: (text: string) => ({ width: text.length * 30 }) }, {
    get: (target, key) => Reflect.get(target, key) ?? vi.fn(),
    set: (target, key, value) => Reflect.set(target, key, value),
  }) as never);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("외곽선을 끄면 프리뷰 루트와 말풍선 캔버스가 함께 숨기고, 켜면 되돌린다", async () => {
  const template = getThemeTemplate("basic");
  const slots = getThemeSlots("android").filter((slot) => slot.role.startsWith("bubble_"));
  const analysis = createThemeProjectAnalysis(template, "android", [], {}, {}, {});
  const panel = (visible?: boolean) => <ProjectPreviewPanel analysis={analysis} activeSection="chatroom" template={template} templateId="basic" slots={slots} colors={{}} selections={{}} bubbleEdits={{}} selectedSlotId={slots[0].id} onSelectSlot={vi.fn()} showSelectionOutline={visible} />;
  // 마지막으로 그린 장면만 본다. 이전 props로 예약된 그리기가 먼저 끼어들 수 있다.
  const anySelected = () => drawBubble.mock.calls.slice(-sampleMessages.length).some(([, options]) => options.selected);

  const view = render(panel());
  const root = view.container.querySelector("aside")!;
  await waitFor(() => expect(anySelected()).toBe(true));
  expect(root.hasAttribute("data-selection-outline")).toBe(false);

  drawBubble.mockClear();
  view.rerender(panel(false));
  await waitFor(() => { expect(drawBubble).toHaveBeenCalled(); expect(anySelected()).toBe(false); });
  expect(root.dataset.selectionOutline).toBe("off");

  view.rerender(panel(true));
  await waitFor(() => expect(anySelected()).toBe(true));
});
