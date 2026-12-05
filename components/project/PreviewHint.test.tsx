import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";
import { PreviewHint } from "./PreviewHint";
beforeEach(() => localStorage.clear());
afterEach(cleanup);
it("dismisses permanently on close and preview interaction", () => {
  const view = render(<PreviewHint />);
  expect(screen.getByRole("status")).toHaveClass("bottom-16");
  fireEvent.click(screen.getByRole("button", { name: "미리보기 힌트 닫기" }));
  expect(screen.queryByRole("status")).toBeNull();
  view.unmount();
  render(<PreviewHint />);
  expect(screen.queryByRole("status")).toBeNull();
  cleanup(); localStorage.clear();
  render(<PreviewHint />);
  fireEvent(document, new Event("tt-preview-interaction"));
  expect(localStorage.getItem("tt:preview-hint:v1")).toBe("dismissed");
});
it("defers to AI results without marking the hint dismissed", () => {
  const view = render(<PreviewHint suppressed />);
  expect(screen.queryByRole("status")).toBeNull();
  view.rerender(<PreviewHint />);
  expect(screen.getByRole("status")).toBeInTheDocument();
});
