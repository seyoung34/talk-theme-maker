// @vitest-environment happy-dom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useSameArtwork } from "./useSameArtwork";

const decodes: { url: string; resolve: () => void }[] = [];
let tainted = false;

/** 가운데에 사각형이 있는 96px 타일. 어떤 URL이든 같은 그림이다. */
function pixels() {
  const data = new Uint8ClampedArray(96 * 96 * 4).fill(255);
  for (let y = 20; y < 76; y++) for (let x = 20; x < 76; x++) data.set([0, 0, 0, 255], (y * 96 + x) * 4);
  return { data, width: 96, height: 96 };
}

beforeEach(() => {
  decodes.length = 0;
  tainted = false;
  vi.stubGlobal("Image", class {
    src = "";
    decode() { return new Promise<void>((resolve) => decodes.push({ url: this.src, resolve })); }
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    fillRect: () => {},
    drawImage: () => {},
    getImageData: () => { if (tainted) throw new DOMException("tainted", "SecurityError"); return pixels(); },
  } as unknown as CanvasRenderingContext2D);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const settle = () => act(async () => { decodes.splice(0).forEach((d) => d.resolve()); });

it("reports the same artwork after reading both images", async () => {
  const hook = renderHook(() => useSameArtwork("a", "b"));
  expect(hook.result.current).toBe(false);
  await settle();
  expect(hook.result.current).toBe(true);
});

it("skips decoding when the URL or hash already matches", () => {
  expect(renderHook(() => useSameArtwork("a", "a")).result.current).toBe(true);
  expect(renderHook(() => useSameArtwork("a", "b", true)).result.current).toBe(true);
  expect(decodes).toHaveLength(0);
});

it("stays false when the canvas is tainted", async () => {
  tainted = true;
  const hook = renderHook(() => useSameArtwork("a", "b"));
  await settle();
  expect(hook.result.current).toBe(false);
});

it("ignores a comparison that finishes after the job changed", async () => {
  const hook = renderHook(({ a, b }) => useSameArtwork(a, b), { initialProps: { a: "a", b: "b" } });
  const stale = decodes.splice(0);
  hook.rerender({ a: "c", b: "d" });
  await act(async () => { stale.forEach((d) => d.resolve()); });
  expect(hook.result.current).toBe(false);
});
