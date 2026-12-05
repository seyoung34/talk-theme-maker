import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { animate, type MotionValue } from "motion";
import { selectionPresets } from "@/lib/motion";
vi.mock("motion", async (original) => {
 const actual = await original<typeof import("motion")>();
 return { ...actual, animate: vi.fn((value, target) => { value.jump(target); return { stop: vi.fn() }; }) };
});
import { isLeadingEdge, SelectionIndicator } from "./SelectionIndicator";

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("SelectionIndicator", () => {
  it("animates the leading and trailing edges separately and jumps for reduced motion", () => {
    const animateMock = vi.mocked(animate);
    animateMock.mockClear();
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "animate");
    Object.defineProperty(HTMLElement.prototype, "animate", { configurable: true, value: vi.fn() });
    try {
      vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
        const x = this.dataset.item === "b" ? 60 : 0;
        const width = this.dataset.item ? 40 : 100;
        return { x, y: 0, left: x, right: x + width, top: 0, bottom: 32, width, height: 32, toJSON: () => ({}) };
      });
      const view = (active: string) => <div><SelectionIndicator activeKey={active} /><button data-item="a" data-indicator-active={active === "a" ? "" : undefined}>A</button><button data-item="b" data-indicator-active={active === "b" ? "" : undefined}>B</button></div>;
      const { container, rerender } = render(view("a"));
      expect(animateMock).not.toHaveBeenCalled();
      rerender(view("b"));
      expect(animateMock).toHaveBeenCalledTimes(2);
      expect(animateMock.mock.calls[0][2]).toMatchObject(selectionPresets.segmented.lead);
      animateMock.mockClear();
      vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({ matches: true }));
      rerender(view("a"));
      expect(container.querySelector("span")?.style.left).toBe("0px");
      expect(animateMock).not.toHaveBeenCalled();
    } finally {
      if (original) Object.defineProperty(HTMLElement.prototype, "animate", original);
      else Reflect.deleteProperty(HTMLElement.prototype, "animate");
    }
  });

  it("defines synchronized segmented springs and distinct tab edges", () => {
    expect(selectionPresets.segmented.lead).toEqual(selectionPresets.segmented.trail);
    expect(selectionPresets.calm.lead).toMatchObject({ stiffness: 340, damping: 32 });
    expect(selectionPresets.tab.lead).toMatchObject({ stiffness: 620, damping: 40 });
    expect(selectionPresets.tab.trail).toMatchObject({ stiffness: 170, damping: 19 });
  });

  it("assigns the forward edge for both vertical and horizontal directions", () => {
    expect(isLeadingEdge("bottom", false, true)).toBe(true);
    expect(isLeadingEdge("top", false, true)).toBe(false);
    expect(isLeadingEdge("top", false, false)).toBe(true);
    expect(isLeadingEdge("bottom", false, false)).toBe(false);
    expect(isLeadingEdge("right", true, false)).toBe(true);
    expect(isLeadingEdge("left", true, false)).toBe(false);
    expect(isLeadingEdge("left", false, false)).toBe(true);
  });

  it("retargets interrupted vertical moves between differently sized rows", () => {

    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
    vi.stubGlobal("ResizeObserver", undefined);
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "animate");
    Object.defineProperty(HTMLElement.prototype, "animate", { configurable: true, value: vi.fn() });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const y = this.dataset.item === "b" ? 50 : this.dataset.item === "c" ? 130 : 0;
      const height = this.dataset.item === "b" ? 60 : this.dataset.item ? 40 : 200;
      return { x: 0, y, left: 0, right: 100, top: y, bottom: y + height, width: 100, height, toJSON: () => ({}) };
    });
    const view = (active: string) => <div><SelectionIndicator activeKey={active} />{["a", "b", "c"].map(id => <button key={id} data-item={id} data-indicator-active={active === id ? "" : undefined}>{id}</button>)}</div>;
    const { container, rerender } = render(view("a"));
    vi.mocked(animate).mockClear();
    rerender(view("c"));
    const top = vi.mocked(animate).mock.calls[0][0] as MotionValue<number>;
    vi.spyOn(top, "getVelocity").mockReturnValue(125);
    rerender(view("b"));
    expect(vi.mocked(animate).mock.calls[2][0]).toBe(top);
    expect(vi.mocked(animate).mock.calls[2][2]).toMatchObject({ velocity: 125 });
    expect(vi.mocked(animate).mock.calls.length).toBeGreaterThan(0);
    expect(container.querySelector("span")?.style.top).toBe("50px");
    expect(container.querySelector("span")?.style.bottom).toBe("90px");
    if (original) Object.defineProperty(HTMLElement.prototype, "animate", original);
    else Reflect.deleteProperty(HTMLElement.prototype, "animate");
  });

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

  it("includes the parent scroll offset when positioning the indicator", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const y = this.dataset.item === "b" ? 80 : 0;
      const height = this.dataset.item ? 40 : 200;
      return { x: 0, y, left: 0, right: 100, top: y, bottom: y + height, width: 100, height, toJSON: () => ({}) };
    });
    const view = (active: string) => <div><SelectionIndicator activeKey={active} /><button data-item="a" data-indicator-active={active === "a" ? "" : undefined}>A</button><button data-item="b" data-indicator-active={active === "b" ? "" : undefined}>B</button></div>;
    const { container, rerender } = render(view("a"));
    Object.defineProperty(container.firstElementChild!, "scrollTop", { configurable: true, value: 30 });
    rerender(view("b"));
    expect(container.querySelector("span")?.style.top).toBe("110px");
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
