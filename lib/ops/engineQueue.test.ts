import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  fetch: vi.fn(),
  enqueue: vi.fn(),
  notify: vi.fn(),
}));
vi.mock("@/lib/theme/server/aiEngineProxy", () => ({
  getEngineConfig: () => ({ baseUrl: "https://engine.invalid" }),
  getEngineHeaders: async () => ({}),
  fetchEngine: m.fetch,
  readEngineJson: (r: Response) => r.json(),
}));
vi.mock("./repository", () => ({ enqueueOpsEvent: m.enqueue }));
vi.mock("./dispatcher", () => ({ scheduleOpsEvent: m.notify }));
import { observeEngineQueue } from "./engineQueue";
beforeEach(() => vi.clearAllMocks());
it("enqueues P1 even with no active jobs when health says paused", async () => {
  m.fetch.mockResolvedValue(Response.json({ ok: true, queue: { paused: true }, activeJobs: 0, storage: {} }));
  expect(await observeEngineQueue()).toBe("paused");
  expect(m.enqueue).toHaveBeenCalledWith(
    expect.objectContaining({ type: "engine.queue_paused", severity: "P1" }),
  );
});
it("keeps unknown and unavailable health distinct from healthy", async () => {
  m.fetch.mockResolvedValue(Response.json({}));
  expect(await observeEngineQueue()).toBe("unknown");
  m.fetch.mockRejectedValue(new Error("timeout"));
  expect(await observeEngineQueue()).toBe("unavailable");
  expect(m.enqueue).not.toHaveBeenCalled();
});
it("alerts when paused health uses HTTP 503", async () => {
  m.fetch.mockResolvedValue(Response.json({ ok: true, queue: { paused: true }, activeJobs: 0, storage: {} }, { status: 503 }));
  expect(await observeEngineQueue()).toBe("paused");
  expect(m.enqueue).toHaveBeenCalledWith(expect.objectContaining({ type: "engine.queue_paused", severity: "P1" }));
});

it("treats engine intake=paused as paused even when the queue is running", async () => {
  m.fetch.mockResolvedValue(Response.json({ ok: true, intake: "paused", queue: { paused: false }, activeJobs: 0, storage: {} }, { status: 503 }));
  expect(await observeEngineQueue()).toBe("paused");
  expect(m.enqueue).toHaveBeenCalledWith(expect.objectContaining({ type: "engine.queue_paused" }));
});

it("prefers paused boolean over legacy status", async () => {
  m.fetch.mockResolvedValue(Response.json({ queue: { paused: false, status: "paused" } }));
  expect(await observeEngineQueue()).toBe("available");
  expect(m.enqueue).not.toHaveBeenCalled();
});
