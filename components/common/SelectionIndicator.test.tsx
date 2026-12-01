import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SelectionIndicator } from "./SelectionIndicator";

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("SelectionIndicator", () => {
  it("measures the selected item before showing the indicator and follows selection", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const x = this.dataset.item === "b" ? 60 : 0;
      const width = this.dataset.item ? 40 : 100;
      return { x, y: 0, left: x, right: x + width, top: 0, bottom: 32, width, height: 32, toJSON: () => ({}) };
    });
    const view = (active: string) => <div><SelectionIndicator activeKey={active} /><button data-item="a" data-indicator-active={active === "a" ? "" : undefined}>A</button><button data-item="b" data-indicator-active={active === "b" ? "" : undefined}>B</button></div>;
    const { container, rerender } = render(view("a"));
    const parent = container.firstElementChild!;
    expect(parent.hasAttribute("data-indicator-ready")).toBe(true);
    expect(parent.querySelector("span")?.getAttribute("aria-hidden")).toBe("true");
    expect(parent.querySelector("span")?.style.left).toBe("0px");
    rerender(view("b"));
    expect(parent.querySelector('[data-indicator-active]')?.textContent).toBe("B");
  });

  it("jumps to the target under reduced motion", async () => {
    vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({ matches: true }));
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const x = this.dataset.item === "b" ? 60 : 0;
      const width = this.dataset.item ? 40 : 100;
      return { x, y: 0, left: x, right: x + width, top: 0, bottom: 32, width, height: 32, toJSON: () => ({}) };
    });
    const view = (active: string) => <div><SelectionIndicator activeKey={active} /><button data-item="a" data-indicator-active={active === "a" ? "" : undefined}>A</button><button data-item="b" data-indicator-active={active === "b" ? "" : undefined}>B</button></div>;
    const { container, rerender } = render(view("a"));
    rerender(view("b"));
    await waitFor(() => expect(container.querySelector("span")?.style.left).toBe("60px"));
  });
});
