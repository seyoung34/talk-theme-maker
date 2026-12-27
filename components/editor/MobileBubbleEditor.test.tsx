import { loadNinePatchBlob, exportNinePatch } from "@/lib/theme/android/ninepatch";
import { afterEach, describe, expect, it, vi } from "vitest";
import { bubbleSourceFileName, getBubbleEditorFitScale } from "@/components/editor/MobileBubbleEditor";

describe("MobileBubbleEditor fit scale", () => {
  it("fits a small artwork into the measured desktop stage", () => {
    expect(getBubbleEditorFitScale(501, 371, 121, 87)).toBeCloseTo((371 - 64) / 87);
  });

  it("does not calculate a scale before the stage has been measured", () => {
    expect(getBubbleEditorFitScale(0, 0, 121, 87)).toBe(1);
  });

  it("shrinks artwork that is larger than the available stage", () => {
    expect(getBubbleEditorFitScale(300, 300, 1200, 600)).toBeCloseTo((300 - 64) / 1200);
  });
});

describe("bubble source artwork", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([
    ["/bubble.png?target=slot.9.png", undefined, 132, 108],
    ["/basic/bubble.9.png?v=1", undefined, 134, 110],
    ["/signed/id", "upload.png", 132, 108],
    ["/signed/id", "upload.9.png", 134, 110],
  ] as const)("reads %s (%s) without cropping artwork", async (url, name, width, height) => {
    vi.stubGlobal("createImageBitmap", async () => ({ width, height, close: vi.fn() }));
    const getImageData = vi.fn((_x: number, _y: number, w: number, h: number) => {
      const data = new Uint8ClampedArray(w * h * 4);
      data[5 * 4 + 3] = 255;
      return { data };
    });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      getImageData, drawImage: vi.fn(), clearRect: vi.fn(), fillRect: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    const asset = await loadNinePatchBlob(new Blob(), bubbleSourceFileName(url, name), "me");
    expect(asset.innerCanvas).toMatchObject({ width: 132, height: 108 });
    expect(getImageData).toHaveBeenCalledTimes(width === 134 ? 4 : 0);
    if (width === 134) expect(asset.markers.top).toEqual({ start: 5, end: 6 });
    expect(exportNinePatch(asset)).toMatchObject({ width: 134, height: 110 });
  });
});
