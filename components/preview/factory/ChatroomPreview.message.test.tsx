import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatroomPreview } from "./ChatroomPreview";
import { longPressDelayMs } from "./chatroom/useBubblePress";
import { sampleMessages } from "./chatroom/layout";
import { getAutoBubbleSize } from "@/lib/theme/preview/bubbleCanvas";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import { createThemeProjectAnalysis } from "@/lib/theme/project/diagnostics";

const fillText = vi.fn();
const ctx = new Proxy({ fillText, measureText: (text: string) => ({ width: text.length * 30 }) }, {
  get: (target, key) => Reflect.get(target, key) ?? vi.fn(),
  set: (target, key, value) => Reflect.set(target, key, value),
});
const onSelectSlot = vi.fn();

async function renderPreview() {
  const template = getThemeTemplate("basic");
  const slots = getThemeSlots("android").filter((slot) => slot.role.startsWith("bubble_"));
  // 말풍선 파일을 읽지 않고 기본 도형으로 그리게 한다.
  const analysis = createThemeProjectAnalysis(template, "android", [], {}, {}, {});
  const view = render(<ChatroomPreview platform="android" slots={slots} analysis={analysis} template={template} templateId="basic" colors={{}} selections={{}} bubbleEdits={{}} onSelectSlot={onSelectSlot} compactScrollEnd />);
  await waitFor(() => expect(view.container.querySelector("[data-message-index='0']")).not.toBeNull());
  const bubble = (index: number) => view.container.querySelector<HTMLButtonElement>(`[data-message-index='${index}']`)!;
  const canvasHeight = () => view.container.querySelector("canvas")!.height;
  return { ...view, bubble, canvasHeight };
}

const dialog = () => screen.queryByRole("dialog", { name: "미리보기 문구 수정" });
const textbox = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "메시지 내용" });

describe("chat message edit", () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as never);
    onSelectSlot.mockReset();
    fillText.mockReset();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("sizes a bubble by its text", () => {
    const size = (text: string) => getAutoBubbleSize(ctx as never, null, "android", undefined, text);
    const short = size("ㅇㅇ");
    const long = size("가".repeat(200));
    expect(long.width).toBeGreaterThan(short.width);
    expect(long.height).toBeGreaterThan(short.height);
    expect(size("가\n나\n다").height).toBeGreaterThan(short.height);
    expect(size("가\n".repeat(60)).height).toBeGreaterThan(1400);
  });

  it("opens on right click and keeps a plain click as slot selection", async () => {
    const { bubble } = await renderPreview();
    fireEvent.click(bubble(0));
    expect(onSelectSlot).toHaveBeenCalledTimes(1);
    expect(dialog()).toBeNull();
    expect(fireEvent.contextMenu(bubble(0))).toBe(false);
    expect(textbox().value).toBe(sampleMessages[0].text);
  });

  it("leaves emoji-only bubbles alone", async () => {
    const { bubble } = await renderPreview();
    expect(fireEvent.contextMenu(bubble(4))).toBe(true);
    expect(dialog()).toBeNull();
  });

  it("opens on long press without selecting the slot", async () => {
    const { bubble } = await renderPreview();
    vi.useFakeTimers();
    const target = bubble(2);
    fireEvent.pointerDown(target, { button: 0, isPrimary: true, clientX: 10, clientY: 10 });
    act(() => { vi.advanceTimersByTime(longPressDelayMs); });
    expect(dialog()).not.toBeNull();
    fireEvent.pointerUp(target);
    fireEvent.click(target, { detail: 1 });
    expect(onSelectSlot).not.toHaveBeenCalled();
  });

  it("cancels a long press that moves 10px", async () => {
    const { bubble } = await renderPreview();
    vi.useFakeTimers();
    fireEvent.pointerDown(bubble(2), { button: 0, isPrimary: true, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(bubble(2), { clientX: 10, clientY: 20 });
    act(() => { vi.advanceTimersByTime(longPressDelayMs * 2); });
    expect(dialog()).toBeNull();
  });

  it("applies the text, grows the canvas, and restores the default", async () => {
    const { bubble, canvasHeight } = await renderPreview();
    const before = canvasHeight();
    fireEvent.contextMenu(bubble(0));
    expect(screen.queryByRole("button", { name: "기본 문구로" })).toBeNull();
    fireEvent.change(textbox(), { target: { value: "  \n " } });
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "적용" }).disabled).toBe(true);
    fireEvent.change(textbox(), { target: { value: "첫 줄\n".repeat(20) + "끝" } });
    fireEvent.click(screen.getByRole("button", { name: "적용" }));
    expect(dialog()).toBeNull();
    await waitFor(() => expect(canvasHeight()).toBeGreaterThan(before));
    expect(fillText).toHaveBeenCalledWith("끝", expect.any(Number), expect.any(Number));

    fireEvent.contextMenu(bubble(0));
    fireEvent.click(screen.getByRole("button", { name: "기본 문구로" }));
    await waitFor(() => expect(canvasHeight()).toBe(before));
  });
});
