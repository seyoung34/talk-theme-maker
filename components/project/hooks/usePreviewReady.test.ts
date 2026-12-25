// @vitest-environment happy-dom
import { act, renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { previewReadyDeadlineMs, usePreviewReady } from "@/components/project/hooks/usePreviewReady";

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
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

function setup(tops: number[], sceneSettled = true, strict = false) {
  const frame = document.createElement("div");
  frame.innerHTML = `<span style="background-image: url('https://x.test/a.png')"></span><span style="background-image: url('https://x.test/a.png')"></span>`;
  let index = 0;
  frame.getBoundingClientRect = () => new DOMRect(10, tops[Math.min(index++, tops.length - 1)], 300, 650);
  const onReady = vi.fn();
  const onUnsettled = vi.fn();
  const view = renderHook((props: { sceneSettled: boolean }) => usePreviewReady({ frameRef: { current: frame }, section: "chatroom", platform: "ios", onReady, onUnsettled, ...props }), { initialProps: { sceneSettled }, wrapper: strict ? StrictMode : undefined });
  return { frame, onReady, onUnsettled, view };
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

  const useClock = () => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

  it("디코드가 끝나지 않아도 마운트부터 3초에 한 번 알리고, 늦게 끝난 디코드는 무시한다", async () => {
    useClock();
    let finish = () => {};
    decode.mockImplementation(() => new Promise<void>((resolve) => { finish = resolve; }));
    const { onReady, onUnsettled, view } = setup([0]);
    await pass(previewReadyDeadlineMs - 1);
    expect(onUnsettled).not.toHaveBeenCalled();
    await pass(1);
    expect(onUnsettled.mock.calls).toEqual([["timeout"]]);
    finish();
    await flush();
    for (let i = 0; i < 4; i += 1) await nextFrame();
    view.unmount();
    await flush();
    expect(onReady).not.toHaveBeenCalled();
    expect(onUnsettled).toHaveBeenCalledOnce();
  });

  it("장면이 끝내 정해지지 않아도 같은 기한에 알린다", async () => {
    useClock();
    const { onUnsettled } = setup([0], false);
    await pass(previewReadyDeadlineMs);
    expect(onUnsettled.mock.calls).toEqual([["timeout"]]);
  });

  it("디코드에 쓴 시간도 기한에 들어가고, 계속 움직이면 기한에 끝낸다", async () => {
    useClock();
    let finish = () => {};
    decode.mockImplementation(() => new Promise<void>((resolve) => { finish = resolve; }));
    const { onReady, onUnsettled } = setup(Array.from({ length: 200 }, (_, index) => index * 5));
    await pass(2_000);
    finish();
    await flush();
    for (let i = 0; i < 9; i += 1) { await nextFrame(); await pass(100); }
    expect(onUnsettled).not.toHaveBeenCalled();
    await pass(100);
    expect(onUnsettled.mock.calls).toEqual([["timeout"]]);
    await nextFrame();
    expect(frames).toHaveLength(0);
    expect(onReady).not.toHaveBeenCalled();
  });

  it("준비 전에 사라지면 취소를 알리고, 알린 뒤에 사라지면 더 알리지 않는다", async () => {
    const early = setup([0]);
    early.view.unmount();
    await flush();
    expect(early.onUnsettled.mock.calls).toEqual([["cancelled"]]);
    const done = setup([0]);
    await flush();
    for (let i = 0; i < 3; i += 1) await nextFrame();
    done.view.unmount();
    await flush();
    expect(done.onReady).toHaveBeenCalledOnce();
    expect(done.onUnsettled).not.toHaveBeenCalled();
  });

  it("Strict Mode의 재마운트는 취소로 세지 않는다", async () => {
    const { onReady, onUnsettled } = setup([0], true, true);
    await flush();
    for (let i = 0; i < 4; i += 1) await nextFrame();
    expect(onUnsettled).not.toHaveBeenCalled();
    expect(onReady).toHaveBeenCalledOnce();
  });
});
