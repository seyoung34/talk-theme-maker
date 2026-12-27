import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ExportHistory } from "./ExportHistory";

vi.mock("next/dynamic", () => ({ default: () => () => null }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("moves between previewable rows with buttons, arrows and swipes", async () => {
  const rows = ["First", "Skipped", "Last"].map((id, i) => ({
    id, export_name: id, created_at: "2026-01-01", previewable: i !== 1,
  }));
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(rows)));
  render(<ExportHistory />);
  fireEvent.click(await screen.findByText("First"));
  const dialog = screen.getByRole("dialog");
  fireEvent.click(screen.getByText("다음 →"));
  expect(screen.getByRole("heading").textContent).toBe("Last");
  fireEvent.keyDown(dialog, { key: "ArrowLeft" });
  expect(screen.getByRole("heading").textContent).toBe("First");
  fireEvent.keyDown(dialog, { key: "ArrowRight" });
  expect(screen.getByRole("heading").textContent).toBe("Last");
  fireEvent.touchStart(dialog, { touches: [{ clientX: 10, clientY: 10 }] });
  fireEvent.touchEnd(dialog, { changedTouches: [{ clientX: 150, clientY: 20 }] });
  expect(screen.getByRole("heading").textContent).toBe("First");
});
