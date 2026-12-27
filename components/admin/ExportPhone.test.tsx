import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ExportPhone from "./ExportPhone";
import type { ExportPreviewCache } from "@/lib/admin/exportPreviewCache";
import type { ExportRow } from "@/lib/admin/exportHistory";

const panel = vi.fn();
vi.mock("@/components/project/ProjectPreviewPanel", () => ({
  ProjectPreviewPanel: (props: Record<string, unknown>) => { panel(props); return <div data-testid="panel" />; },
}));
afterEach(cleanup);

it("feeds the parsed export to the editor preview in read-only mode and pages screens", async () => {
  const bubbleEdits = { bubble_me_1: {} };
  const preview = { analysis: { summary: { platform: "android" }, files: [], resources: [] }, colors: {}, bubbleEdits };
  const cache = { cancelExcept: () => {}, load: () => Promise.resolve(preview) } as unknown as ExportPreviewCache;
  const change = vi.fn();
  render(<ExportPhone row={{ id: "a", platform: "android" } as ExportRow} cache={cache} scene="main" onSceneChange={change} />);
  await screen.findByTestId("panel");
  expect(panel).toHaveBeenLastCalledWith(expect.objectContaining({ bubbleEdits, activeSection: "main", deviceFrame: true, readOnly: true, hideContrastWarning: true }));
  fireEvent.click(screen.getByRole("button", { name: "이전 화면" }));
  expect(change).toHaveBeenLastCalledWith("more");
  fireEvent.click(screen.getByRole("button", { name: "다음 화면" }));
  expect(change).toHaveBeenLastCalledWith("tabs");
  fireEvent.click(screen.getByRole("button", { name: "잠금화면" }));
  expect(change).toHaveBeenLastCalledWith("passcode");
});
