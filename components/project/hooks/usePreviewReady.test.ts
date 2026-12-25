// @vitest-environment happy-dom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePreviewReady } from "@/components/project/hooks/usePreviewReady";

let frames: FrameRequestCallback[] = [];
const decode = vi.fn<(src: string) => Promise<void>>();
const nextFrame = () => act(async () => { const run = frames; frames = []; for (const callback of run) callback(0); });
const flush = () => act(async () => { for (let i = 0; i < 10; i += 1) await Promise.resolve(); });

beforeEach(() => {
  frames = [];
  decode.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => frames.push(callback));
  vi.stubGlobal("cancelAnimationFrame", () => { frames = []; });
  vi.stubGlobal("Image", class { src = ""; decode() { return decode(this.src); } });
});
afterEach(() => vi.unstubAllGlobals());

function setup(tops: number[], sceneSettled = true) {
  const frame = document.createElement("div");
  frame.innerHTML = `<span style="background-image: url('https://x.test/a.png')"></span><span style="background-image: url('https://x.test/a.png')"></span>`;
  let index = 0;
  frame.getBoundingClientRect = () => new DOMRect(10, tops[Math.min(index++, tops.length - 1)], 300, 650);
  const onReady = vi.fn();
  const view = renderHook((props: { sceneSettled: boolean }) => usePreviewReady({ frameRef: { current: frame }, section: "chatroom", platform: "ios", onReady, ...props }), { initialProps: { sceneSettled } });
  return { frame, onReady, view };
}

describe("usePreviewReady", () => {
  it("장면이 정해지기 전에는 재지 않는다", async () => {
    const { onReady, view } = setup([0], false);
    await flush();
    expect(frames).toHaveLength(0);
    view.rerender({ sceneSettled: true });
    await flush();
    for (let i = 0; i < 3; i += 1) await nextFrame();
    expect(onReady).toHaveBeenCalledOnce();
  });

  it("이미지 디코드가 끝나고 rect가 연속 두 번 멈춘 뒤 한 번만 알린다", async () => {
    let finish = () => {};
    decode.mockImplementation(() => new Promise<void>((resolve) => { finish = resolve; }));
    const { frame, onReady, view } = setup([14, 6, 6.2, 9, 9, 9.4]);
    await flush();
    expect(decode).toHaveBeenCalledOnce();
    expect(frames).toHaveLength(0);
    finish();
    await flush();
    for (let i = 0; i < 5; i += 1) await nextFrame();
    expect(onReady).not.toHaveBeenCalled();
    await nextFrame();
    expect(onReady.mock.calls[0][0]).toMatchObject({ section: "chatroom", platform: "ios", frame, failedImages: 0 });
    view.rerender({ sceneSettled: false });
    view.rerender({ sceneSettled: true });
    await flush();
    for (let i = 0; i < 4; i += 1) await nextFrame();
    expect(onReady).toHaveBeenCalledOnce();
  });

  it("받지 못한 이미지는 대체 완료로 센다", async () => {
    decode.mockRejectedValue(new Error("broken"));
    const { onReady } = setup([0]);
    await flush();
    for (let i = 0; i < 3; i += 1) await nextFrame();
    expect(onReady.mock.calls[0][0].failedImages).toBe(1);
  });

  it("측정 중 사라지면 알리지 않는다", async () => {
    const { onReady, view } = setup([0]);
    await flush();
    await nextFrame();
    view.unmount();
    for (let i = 0; i < 3; i += 1) await nextFrame();
    expect(onReady).not.toHaveBeenCalled();
  });
});
