import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useSyncExternalStore } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ExportHistory } from "./ExportHistory";

// 지연 로드하는 폰 자리에는 넘겨받은 화면 ID만 그린다.
vi.mock("next/dynamic", () => ({ default: () => ({ scene }: { scene: string }) => <p data-testid="scene">{scene}</p> }));
// Next는 history.replaceState를 useSearchParams에 반영한다. 테스트에서도 같은 연결만 흉내 낸다.
const listeners = new Set<() => void>();
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
    () => window.location.search,
  )),
}));

beforeEach(() => {
  window.history.replaceState(null, "", "/admin/exports?tab=history");
  const replace = window.history.replaceState.bind(window.history);
  vi.spyOn(window.history, "replaceState").mockImplementation((...args) => {
    replace(...args);
    listeners.forEach((listener) => listener());
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const stubRows = (answer: (url: URL) => unknown[]) => {
  const fetchMock = vi.fn(async (input: string) => Response.json(answer(new URL(input, "https://example.org"))));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};
const row = (id: string) => ({ id, export_name: id, created_at: "2026-01-01", previewable: true });

it("keeps platform, status and search in the URL", async () => {
  window.history.replaceState(null, "", "/admin/exports?tab=history&platform=ios&q=abcd");
  const fetchMock = stubRows(() => []);
  render(<ExportHistory />);
  await screen.findByText("해당 내역이 없습니다.");
  expect(fetchMock).toHaveBeenLastCalledWith("/api/admin/exports?platform=ios&status=&q=abcd", expect.anything());
  fireEvent.change(screen.getByLabelText("상태"), { target: { value: "failed" } });
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: " 1234 " } });
  fireEvent.click(screen.getByText("검색"));
  expect(window.location.search).toBe("?tab=history&platform=ios&q=1234&status=failed");
  await waitFor(() => expect(fetchMock).toHaveBeenLastCalledWith("/api/admin/exports?platform=ios&status=failed&q=1234", expect.anything()));
});

it("opens a linked job outside the recent list and clears it from the URL on close", async () => {
  window.history.replaceState(null, "", "/admin/exports?tab=history&job=old-job");
  const fetchMock = stubRows((url) => url.searchParams.get("q") === "old-job" ? [row("old-job")] : [row("recent")]);
  render(<ExportHistory />);
  expect((await screen.findByRole("heading")).textContent).toBe("old-job");
  expect(fetchMock).toHaveBeenLastCalledWith("/api/admin/exports?q=old-job", expect.anything());
  fireEvent.click(screen.getByText("닫기"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(window.location.search).toBe("?tab=history");
});

it("says so when the linked job does not exist", async () => {
  window.history.replaceState(null, "", "/admin/exports?tab=history&job=gone");
  stubRows(() => []);
  render(<ExportHistory />);
  expect((await screen.findByRole("alert")).textContent).toContain("작업을 찾지 못했습니다.");
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("moves files with the compact buttons and screens with arrows and swipes", async () => {
  const rows = ["First", "Skipped", "Last"].map((id, i) => ({
    id, export_name: id, created_at: "2026-01-01", previewable: i !== 1,
  }));
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(rows)));
  render(<ExportHistory />);
  fireEvent.click(await screen.findByText("First"));
  const dialog = screen.getByRole("dialog");
  const scene = () => screen.getByTestId("scene").textContent;
  fireEvent.keyDown(dialog, { key: "ArrowLeft" });
  expect(scene()).toBe("more");
  fireEvent.keyDown(dialog, { key: "ArrowRight" });
  fireEvent.keyDown(dialog, { key: "ArrowRight" });
  expect(scene()).toBe("tabs");
  fireEvent.touchStart(dialog, { touches: [{ clientX: 150, clientY: 10 }] });
  fireEvent.touchEnd(dialog, { changedTouches: [{ clientX: 10, clientY: 20 }] });
  expect(scene()).toBe("chatroom");
  expect(screen.getByRole("heading").textContent).toBe("First");

  fireEvent.click(screen.getByRole("button", { name: "다음 Export" }));
  expect(screen.getByRole("heading").textContent).toBe("Last");
  // 파일을 넘겨도 보던 화면은 남는다.
  expect(scene()).toBe("chatroom");
  fireEvent.click(screen.getByRole("button", { name: "이전 Export" }));
  expect(screen.getByRole("heading").textContent).toBe("First");
});
