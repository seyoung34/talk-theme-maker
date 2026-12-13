import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PasscodeModeControls } from "./PasscodeModeControls";

afterEach(cleanup);

it("uses 44px targets on mobile and preserves desktop sizing", () => {
  const { rerender } = render(<PasscodeModeControls mobile visible mode="number" onChange={vi.fn()} />);
  expect(screen.getByRole("button", { name: "숫자" }).className).toContain("min-h-11 min-w-11");
  expect(screen.getByRole("group", { name: "잠금 방식" })).toHaveClass("flex-col");
  rerender(<PasscodeModeControls visible mode="number" onChange={vi.fn()} />);
  expect(screen.getByRole("button", { name: "숫자" }).className).toContain("min-h-9 min-w-10");
});

it("exposes mode buttons only while visible and reports the selected mode", () => {
  const change = vi.fn();
  const { rerender } = render(<PasscodeModeControls visible mode="number" onChange={change} />);
  expect(screen.getByRole("group", { name: "잠금 방식" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "숫자" }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "패턴" }));
  expect(change).toHaveBeenCalledWith("pattern");
  rerender(<PasscodeModeControls visible={false} mode="pattern" onChange={change} />);
  expect(screen.queryByRole("group", { name: "잠금 방식" })).toBeNull();
});
