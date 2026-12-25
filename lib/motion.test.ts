// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { prefersReducedMotion, scrollBehavior, spring } from "@/lib/motion";

function mockReduced(matches: boolean) {
  vi.stubGlobal("matchMedia", vi.fn((query: string) => ({ matches: matches && query.includes("prefers-reduced-motion: reduce"), media: query })));
}

afterEach(() => vi.unstubAllGlobals());

describe("reduced motion helpers", () => {
  it("follows the prefers-reduced-motion setting", () => {
    mockReduced(true);
    expect(prefersReducedMotion()).toBe(true);
    expect(scrollBehavior()).toBe("auto");
    mockReduced(false);
    expect(prefersReducedMotion()).toBe(false);
    expect(scrollBehavior()).toBe("smooth");
  });

  it("treats a missing matchMedia as no preference", () => {
    vi.stubGlobal("matchMedia", undefined);
    expect(prefersReducedMotion()).toBe(false);
  });
});

describe("spring steps", () => {
  it("keeps the numbers the CSS easing tokens in app/tokens.css were generated from", () => {
    expect(spring.quick).toMatchObject({ stiffness: 520, damping: 18 });
    expect(spring.snappy).toMatchObject({ stiffness: 640, damping: 32 });
    expect(spring.panel).toMatchObject({ stiffness: 440, damping: 26 });
    expect(spring.settle).toMatchObject({ stiffness: 340, damping: 32 });
  });
});
