import { afterEach, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import AiHistoryList from "./AiHistoryList";
afterEach(() => vi.unstubAllGlobals());
it("shows a dated legacy fallback and keeps its resume link", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ items: [{
    jobId: "job", engineJobId: "engine", concept: "", titleKo: null,
    createdAt: "2026-12-07T00:00:00Z", status: "settled", cleanupState: null,
  }], nextCursor: null })));
  render(<AiHistoryList />);
  expect(await screen.findByText("이전 AI 테마")).toBeTruthy();
  expect(screen.getByRole("link", { name: "이어서 편집" }).getAttribute("href")).toBe("/edit?aiJob=engine");
  expect(screen.getByText(/2026.*12.*7/)).toBeTruthy();
});
it("defers thumbnail loading", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ items: [{
    jobId: "job", engineJobId: "engine", concept: "", titleKo: null, thumbnailUrl: "/api/ai/jobs/engine/files/a.png",
    createdAt: "2026-12-07T00:00:00Z", status: "settled", cleanupState: null,
  }], nextCursor: null })));
  const { container } = render(<AiHistoryList />);
  await screen.findAllByRole("link", { name: "이어서 편집" });
  const image = container.querySelector("img")!;
  expect(image.getAttribute("loading")).toBe("lazy");
  expect(image.getAttribute("decoding")).toBe("async");
});
