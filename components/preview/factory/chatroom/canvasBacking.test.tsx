import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatroomPreview } from "@/components/preview/factory/ChatroomPreview";
import { drawBubble } from "@/lib/theme/preview/bubbleCanvas";
import type { BubbleAsset } from "@/lib/theme/types";
import { createThemeProjectAnalysis } from "@/lib/theme/project/diagnostics";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import { getChatCanvasBacking, toDevicePixels } from "./canvasBacking";

describe("getChatCanvasBacking", () => {
  it("측정한 기기 픽셀 크기를 그대로 쓰고 배율은 1080 기준이다", () => {
    expect(getChatCanvasBacking({ width: 540, height: 1501 }, 3000)).toEqual({ width: 540, height: 1501, scale: 0.5 });
  });

  it("내용 높이가 막 바뀌어 측정값이 낡았으면 계산한 높이를 쓴다", () => {
    expect(getChatCanvasBacking({ width: 540, height: 1500 }, 4000).height).toBe(2000);
  });

  it("측정 전에는 논리 크기, 아주 긴 캔버스는 넓이 상한 안으로 그린다", () => {
    expect(getChatCanvasBacking(null, 3180)).toEqual({ width: 1080, height: 3180, scale: 1 });
    const long = getChatCanvasBacking({ width: 1170, height: 43333 }, 40000);
    expect(long.width * long.height).toBeLessThanOrEqual(16_777_216);
  });
});

it("기기 픽셀 상자는 CSS 크기 × 배율과 맞을 때만 쓴다", () => {
  expect(toDevicePixels(335.69, 1.25, 419)).toBe(419);
  expect(toDevicePixels(335.69, 1.25, 335)).toBe(420);
  expect(toDevicePixels(335.69, 2)).toBe(671);
});

describe("배율이 걸린 캔버스의 9-slice", () => {
  const markers = { top: { start: 10, end: 20 }, left: { start: 10, end: 20 }, right: { start: 5, end: 25 }, bottom: { start: 5, end: 25 } };
  const inner = { width: 30, height: 30 };
  const asset = { name: "a.9.png", innerCanvas: inner, fullCanvas: inner, markers } as unknown as BubbleAsset;
  const draw = (scale: number) => {
    const layerDraw = vi.fn();
    const mainDraw = vi.fn();
    const context = (drawImage: unknown, extra: object = {}) => new Proxy({ drawImage, measureText: () => ({ width: 10 }), ...extra }, {
      get: (target, key) => Reflect.get(target, key) ?? vi.fn(),
      set: (target, key, value) => Reflect.set(target, key, value),
    }) as never;
    const spy = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context(layerDraw));
    drawBubble(context(mainDraw, { getTransform: () => ({ a: scale }) }), { asset, platform: "android", x: 44, y: 62, width: 200, height: 100, text: "", fill: "", textColor: "" });
    spy.mockRestore();
    return { layerDraw, mainDraw };
  };

  it("조각은 배율 없는 레이어에 합성하고 본 캔버스에는 한 번만 그린다", () => {
    const { layerDraw, mainDraw } = draw(0.31);
    expect(layerDraw).toHaveBeenCalledTimes(9);
    expect(mainDraw).toHaveBeenCalledExactlyOnceWith(expect.any(HTMLCanvasElement), 44, 62, 200, 100);
  });

  it("배율이 없으면 바로 그린다", () => {
    const { layerDraw, mainDraw } = draw(1);
    expect(layerDraw).not.toHaveBeenCalled();
    expect(mainDraw).toHaveBeenCalledTimes(9);
  });
});

describe("채팅방 캔버스 크기", () => {
  let resize: (width: number, height: number) => void = () => {};
  const setTransform = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback: (entries: unknown[]) => void) {
        resize = (width, height) => callback([{ contentRect: { width, height }, devicePixelContentBoxSize: [{ inlineSize: width, blockSize: height }] }]);
      }
      observe() {}
      disconnect() {}
    });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, setTransform, measureText: (text: string) => ({ width: text.length * 30 }) }, {
        get: (target, key) => Reflect.get(target, key) ?? vi.fn(),
        set: (target, key, value) => Reflect.set(target, key, value),
      }) as never;
    });
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it("폭이 바뀌면 다시 그리고, 관계없는 리렌더는 백킹 크기를 건드리지 않는다", () => {
    const template = getThemeTemplate("basic");
    const slots = getThemeSlots("android").filter((slot) => slot.role.startsWith("bubble_"));
    const props = { platform: "android" as const, slots, analysis: createThemeProjectAnalysis(template, "android", [], {}, {}, {}), template, templateId: "basic" as const, colors: {}, selections: {}, bubbleEdits: {}, messageTexts: {}, compactScrollEnd: true };
    const view = render(<ChatroomPreview {...props} />);
    const canvas = view.container.querySelector("canvas")!;
    expect(canvas.width).toBe(1080);

    act(() => resize(432, 1));
    expect(canvas.width).toBe(432);
    expect(setTransform).toHaveBeenLastCalledWith(0.4, 0, 0, 0.4, 0, 0);

    // 크기 속성에 다시 쓰면 같은 값이라도 캔버스가 지워진다.
    const write = vi.spyOn(canvas, "width", "set");
    const setAttribute = vi.spyOn(canvas, "setAttribute");
    view.rerender(<ChatroomPreview {...props} onSelectSlot={() => {}} />);
    expect(write).not.toHaveBeenCalled();
    expect(setAttribute).not.toHaveBeenCalled();
  });
});
