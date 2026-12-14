import { render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatroomPreview } from "./ChatroomPreview";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import { createThemeProjectAnalysis } from "@/lib/theme/project/diagnostics";

const image = { complete: true, naturalWidth: 100, naturalHeight: 100 } as HTMLImageElement;
const loadImage = vi.hoisted(() => vi.fn());
vi.mock("@/components/preview/previewResourceUtils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/preview/previewResourceUtils")>()),
  loadCrossOriginImage: loadImage,
}));

describe("chat profile preview", () => {
  afterEach(() => vi.restoreAllMocks());
  it("reloads the same profile URL after switching platforms", async () => {
    loadImage.mockReset().mockResolvedValue(image);
    const drawImage = vi.fn();
    const ctx = new Proxy({ drawImage, measureText: () => ({ width: 100 }) }, { get: (target, key) => Reflect.get(target, key) ?? vi.fn(), set: (target, key, value) => Reflect.set(target, key, value) });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as never);
    const template = getThemeTemplate("basic");
    const props = (platform: "ios" | "android") => {
      const slots = getThemeSlots(platform).filter((slot) => slot.role === "profile_image_1");
      return { platform, slots, analysis: createThemeProjectAnalysis(template, platform, slots, {}, {}, {}), template, templateId: "basic" as const, colors: {}, selections: {}, bubbleEdits: {} };
    };
    const { rerender } = render(<ChatroomPreview {...props("ios")} />);
    await waitFor(() => expect(drawImage).toHaveBeenCalledWith(image, expect.any(Number), expect.any(Number), expect.any(Number), expect.any(Number)));
    drawImage.mockClear();
    rerender(<ChatroomPreview {...props("android")} />);
    await waitFor(() => expect(loadImage).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(drawImage).toHaveBeenCalledWith(image, expect.any(Number), expect.any(Number), expect.any(Number), expect.any(Number)));
  });
});
