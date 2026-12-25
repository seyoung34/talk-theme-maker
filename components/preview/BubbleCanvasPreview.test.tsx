import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const loadNinePatchBlob = vi.hoisted(() => vi.fn());
const drawBubble = vi.hoisted(() => vi.fn());
vi.mock("@/lib/theme/android/ninepatch", () => ({ loadNinePatchBlob }));
vi.mock("@/lib/theme/preview/bubbleCanvas", () => ({ drawBubble, getAutoBubbleSize: () => ({ width: 10, height: 10 }) }));

import BubbleCanvasPreview from "@/components/preview/BubbleCanvasPreview";

const base = { platform: "android" as const, slot: "me" as const, text: "안녕", textColor: "#000", fillColor: "#fff", scale: 1 };
const asset = { id: "loaded" };

beforeEach(() => {
  drawBubble.mockReset();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ clearRect: vi.fn() } as never);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("BubbleCanvasPreview first draw", () => {
  it("소스를 받는 중의 임시 그림이 아니라 받은 말풍선을 그린 뒤 한 번 알린다", async () => {
    let finish: (value: unknown) => void = () => {};
    loadNinePatchBlob.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const onFirstDraw = vi.fn();
    const props = { ...base, sourceFile: new File(["a"], "slow.png"), onFirstDraw };
    const { rerender } = render(<BubbleCanvasPreview {...props} />);
    await waitFor(() => expect(loadNinePatchBlob).toHaveBeenCalled());
    expect(drawBubble).toHaveBeenCalled();
    expect(onFirstDraw).not.toHaveBeenCalled();
    finish(asset);
    await waitFor(() => expect(onFirstDraw).toHaveBeenCalledWith("drawn"));
    expect(drawBubble.mock.calls.at(-1)![1].asset).toBe(asset);
    rerender(<BubbleCanvasPreview {...props} text="바뀐 글" />);
    await waitFor(() => expect(drawBubble.mock.calls.at(-1)![1].text).toBe("바뀐 글"));
    expect(onFirstDraw).toHaveBeenCalledOnce();
  });

  it("받지 못하거나 소스가 없으면 기본 말풍선을 그린 것으로 알린다", async () => {
    loadNinePatchBlob.mockRejectedValue(new Error("broken"));
    const failed = vi.fn();
    render(<BubbleCanvasPreview {...base} sourceFile={new File(["b"], "broken.png")} onFirstDraw={failed} />);
    const empty = vi.fn();
    render(<BubbleCanvasPreview {...base} onFirstDraw={empty} />);
    await waitFor(() => expect(failed).toHaveBeenCalledWith("fallback"));
    await waitFor(() => expect(empty).toHaveBeenCalledWith("fallback"));
  });
});
