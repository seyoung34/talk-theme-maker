// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { createPromptParticles, startPromptParticles } from "./promptParticles";

const rect = { left: 20, top: 30, width: 100, height: 120 };
describe("prompt pixels", () => {
  it("uses distinct template fallback palettes with 160 bounded small particles", () => {
    const a = createPromptParticles({ rect }, "paper", () => .5);
    const b = createPromptParticles({ rect }, "pixel", () => .5);
    expect(a).toHaveLength(160);
    expect(a[0].color).not.toBe(b[0].color);
    expect(a.every(p => p.radius >= 1 && p.radius <= 2 && p.delay + p.duration <= 440)).toBe(true);
  });
  it("samples real image RGB and safely falls back for security failures", () => {
    const image = document.createElement("img");
    Object.defineProperties(image, { complete: { value: true }, naturalWidth: { value: 64 } });
    const data = new Uint8ClampedArray(64 * 64 * 4);
    for (let i = 0; i < data.length; i += 4) data.set([80, 100, 120, 255], i);
    const mock = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage: vi.fn(), getImageData: () => ({ data }) } as unknown as CanvasRenderingContext2D);
    expect(createPromptParticles({ rect, image }, "paper")[0].color).toBe("rgb(80,100,120)");
    mock.mockImplementation(() => { throw new Error("SecurityError"); });
    expect(createPromptParticles({ rect, image }, "paper")).toHaveLength(160);
    mock.mockRestore();
  });
  it("removes the overlay and cancels its independent frame idempotently", () => {
    const cancel = vi.spyOn(window, "cancelAnimationFrame");
    const stop = startPromptParticles({ rect }, "paper", () => undefined);
    expect(document.querySelectorAll(".tt-prompt-particles")).toHaveLength(1);
    stop(); stop();
    expect(document.querySelector(".tt-prompt-particles")).toBeNull();
    expect(cancel).toHaveBeenCalled();
    cancel.mockRestore();
  });
});
