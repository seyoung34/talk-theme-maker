import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ProjectPreviewPanel } from "./ProjectPreviewPanel";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import { createThemeProjectAnalysis } from "@/lib/theme/project/diagnostics";

const ctx = new Proxy({ measureText: (text: string) => ({ width: text.length * 30 }) }, {
  get: (target, key) => Reflect.get(target, key) ?? vi.fn(),
  set: (target, key, value) => Reflect.set(target, key, value),
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function panel(activeSection: "main" | "chatroom", readOnly: boolean) {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as never);
  const template = getThemeTemplate("basic");
  const slots = getThemeSlots("android");
  const analysis = createThemeProjectAnalysis(template, "android", [], {}, {}, {});
  return render(<ProjectPreviewPanel analysis={analysis} activeSection={activeSection} template={template} templateId="basic" slots={slots} colors={{}} selections={{}} bubbleEdits={{}} onSelectSlot={() => {}} deviceFrame readOnly={readOnly} />).container;
}

it("removes bubble editing and disables chrome in the read-only chatroom", async () => {
  const editable = panel("chatroom", false);
  await waitFor(() => expect(editable.querySelector("[data-message-index]")).not.toBeNull());
  cleanup();
  const view = panel("chatroom", true);
  await waitFor(() => expect(view.querySelector("canvas")!.height).toBeGreaterThan(300));
  expect(view.querySelector("[data-message-index]")).toBeNull();
  expect(view.querySelector('[aria-label="채팅방 배경 선택"]')).toBeNull();
  expect(view.querySelector('[aria-label="이전 화면"]')!.closest("[inert]")).not.toBeNull();
  expect(view.querySelector(".chatroom-scroll")!.closest("[inert]")).toBeNull();
});

it("makes the list screens inert only when read-only", () => {
  expect(panel("main", false).querySelector("[data-preview-screen] [inert]")).toBeNull();
  cleanup();
  expect(panel("main", true).querySelector("[data-preview-screen] > [inert]")).not.toBeNull();
});
