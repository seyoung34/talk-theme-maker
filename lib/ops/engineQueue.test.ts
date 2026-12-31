import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { EngineIncident } from "./engineIncident";
const m = vi.hoisted(() => ({
  fetch: vi.fn(),
  enqueue: vi.fn(),
  notify: vi.fn(),
  statuses: vi.fn(),
  enabled: vi.fn(),
  stored: null as unknown,
  outbox: [] as unknown[],
  version: 0,
  conflict: null as null | (() => void),
}));
vi.mock("@/lib/theme/server/aiEngineProxy", () => ({
  getEngineConfig: () => ({ baseUrl: "https://engine.invalid" }),
  getEngineHeaders: async () => ({}),
  fetchEngine: m.fetch,
  readEngineJson: (r: Response) => r.json(),
}));
vi.mock("./repository", () => ({
  enqueueOpsEvent: m.enqueue,
  getOpsDeliveries: async (ids: string[]) => m.statuses(ids),
  isAiGenerationEnabled: m.enabled,
  loadEngineIncident: async () => ({ incident: m.stored as EngineIncident | null, outbox: m.outbox, version: String(m.version) }),
  saveEngineIncident: async (incident: unknown, outbox: unknown[], version: string) => {
    m.conflict?.();
    if (version !== String(m.version)) return false;
    m.stored = incident;
    m.outbox = outbox;
    m.version += 1;
    return true;
  },
}));
vi.mock("./dispatcher", () => ({ scheduleOpsEvent: m.notify }));
import { observeEngineQueue } from "./engineQueue";

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ now: new Date("2027-01-01T00:00:00Z"), toFake: ["Date"] });
  m.stored = null;
  m.outbox = [];
  m.conflict = null;
  deliveries("sent");
  m.enabled.mockResolvedValue(true);
});
afterEach(() => vi.useRealTimers());

const deliveries = (status: string) => m.statuses.mockImplementation((ids: string[]) => ids.map((eventId) => ({ eventId, status })));
const tick = async () => {
  vi.advanceTimersByTime(5 * 60_000);
  await observeEngineQueue();
};

const health = (body: unknown, status = 200) => m.fetch.mockImplementation(async () => Response.json(body, { status }));
const healthy = () => health({ ok: true, intake: "open", queue: { paused: false } });
/** DB처럼 event_id가 같으면 한 건이다. 재발행은 따로 확인한다. */
const sent = () => [...new Map(m.enqueue.mock.calls.map(([event]) => [event.eventId, event])).values()]
  .map((event) => [event.severity, event.details.phase, event.details.reason]);

it("enqueues P1 even with no active jobs when a legacy engine says paused", async () => {
  health({ ok: true, queue: { paused: true }, activeJobs: 0, storage: {} });
  expect(await observeEngineQueue()).toBe("paused");
  expect(sent()).toEqual([["P1", "failure", "unknown"]]);
});

it("keeps unknown and unavailable health distinct from healthy", async () => {
  health({});
  expect(await observeEngineQueue()).toBe("unknown");
  m.fetch.mockRejectedValue(new Error("timeout"));
  expect(await observeEngineQueue()).toBe("unavailable");
  expect(m.enqueue).not.toHaveBeenCalled();
});

it("alerts when paused health uses HTTP 503", async () => {
  health({ ok: true, queue: { paused: true } }, 503);
  expect(await observeEngineQueue()).toBe("paused");
  expect(sent()).toHaveLength(1);
});

it("treats a legacy intake=paused as P1 even when the queue is running", async () => {
  health({ ok: true, intake: "paused", queue: { paused: false } });
  expect(await observeEngineQueue()).toBe("paused");
  expect(sent()).toEqual([["P1", "failure", "unknown"]]);
});

it("reads the intake reason from the top level and the queue reason from queue", async () => {
  health({ intake: "paused", pauseReason: "deploy", resumeAt: "2027-01-01T00:10:00Z", queue: { paused: false } });
  await observeEngineQueue();
  expect(sent()).toEqual([["P3", "planned", "deploy"]]);
  m.stored = null;
  m.outbox = [];
  m.enqueue.mockClear();
  health({ intake: "open", queue: { paused: true, pauseReason: "usage_limit" } }, 503);
  await observeEngineQueue();
  expect(sent()).toEqual([["P1", "failure", "usage_limit"]]);
});

it("prefers paused boolean over legacy status", async () => {
  health({ intake: "open", queue: { paused: false, status: "paused" } });
  expect(await observeEngineQueue()).toBe("available");
  expect(m.enqueue).not.toHaveBeenCalled();
});

async function pauseThenHealthy(healthyTicks: number) {
  health({ queue: { paused: true } });
  await observeEngineQueue();
  healthy();
  for (let count = 0; count < healthyTicks; count += 1) await tick();
}

it("sends one recovery after two healthy observations and closes the incident", async () => {
  await pauseThenHealthy(3);
  expect(sent().map(([, phase]) => phase)).toEqual(["failure", "recovered"]);
  expect(m.stored).toBeNull();
});

it("holds recovery until a pause alert has actually been delivered", async () => {
  deliveries("pending");
  await pauseThenHealthy(8);
  expect(sent()).toHaveLength(1);
  deliveries("sent");
  await tick();
  expect(sent()).toHaveLength(2);
});

it("closes silently when every delivery is dead-lettered", async () => {
  deliveries("dead_letter");
  await pauseThenHealthy(2);
  expect(sent()).toHaveLength(1);
  expect(m.stored).toBeNull();
});

it("does not report recovery while the admin kill switch is off", async () => {
  m.enabled.mockResolvedValue(false);
  await pauseThenHealthy(3);
  expect(sent()).toHaveLength(1);
});

it("keeps the health result when incident storage fails", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  m.statuses.mockImplementation(() => { throw new Error("db"); });
  health({ queue: { paused: true } });
  await observeEngineQueue();
  expect(await observeEngineQueue()).toBe("paused");
  expect(error).toHaveBeenCalled();
});

it.each([
  ["missing", undefined],
  ["unknown", "unknown"],
  ["an unexpected value", "draining"],
])("does not recover when intake is %s", async (_, intake) => {
  health({ queue: { paused: true } });
  await observeEngineQueue();
  health({ ok: true, intake, queue: { paused: false } });
  await tick();
  await tick();
  expect(await observeEngineQueue()).toBe("unknown");
  expect(sent()).toHaveLength(1);
  expect(m.stored).toMatchObject({ healthy: 0 });
});

it("publishes nothing when another observer saved the incident first", async () => {
  health({ queue: { paused: true } });
  await observeEngineQueue();
  const winner = m.stored;
  m.stored = null;
  m.outbox = [];
  m.enqueue.mockClear();
  // 첫 저장 직전에 다른 관측이 같은 사건을 저장한다.
  m.conflict = () => { m.conflict = null; m.stored = winner; m.version += 1; };
  await observeEngineQueue();
  expect(m.enqueue).not.toHaveBeenCalled();
  expect(m.stored).toMatchObject({ startedAt: "2027-01-01T00:00:00.000Z" });
});

it("recomputes a healthy observation that lost to a new pause", async () => {
  await pauseThenHealthy(1);
  const paused = { ...(m.stored as EngineIncident), healthy: 0, healthySince: null };
  m.enqueue.mockClear();
  m.conflict = () => { m.conflict = null; m.stored = paused; m.version += 1; };
  await tick();
  expect(m.enqueue).not.toHaveBeenCalled();
  expect(m.stored).toMatchObject({ healthy: 1 });
});

it("gives up without publishing after repeated conflicts", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  m.conflict = () => { m.version += 1; };
  health({ queue: { paused: true } });
  await observeEngineQueue();
  expect(m.enqueue).not.toHaveBeenCalled();
  expect(warn).toHaveBeenCalled();
});

it("replays a saved alert whose publish failed, with the same event id", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  m.enqueue.mockRejectedValueOnce(new Error("db"));
  health({ queue: { paused: true } });
  await observeEngineQueue();
  await tick();
  const ids = m.enqueue.mock.calls.map(([event]) => event.eventId);
  expect(ids).toHaveLength(2);
  expect(ids[1]).toBe(ids[0]);
  expect(m.outbox).toEqual([]);
});

it("remembers a delivered alert after its id is pushed out", async () => {
  health({ queue: { paused: true } });
  await observeEngineQueue();
  await tick();
  m.stored = { ...(m.stored as EngineIncident), alertIds: ["later-1", "later-2"] };
  deliveries("dead_letter");
  healthy();
  await tick();
  await tick();
  expect(sent().map(([, phase]) => phase)).toEqual(["failure", "recovered"]);
});

it.each([
  ["no delivery rows", () => []],
  ["only some delivery rows", (ids: string[]) => ids.slice(0, 1).map((eventId) => ({ eventId, status: "dead_letter" }))],
])("keeps the incident open with %s", async (_, rows) => {
  m.statuses.mockImplementation(rows);
  health({ queue: { paused: true } });
  await observeEngineQueue();
  m.stored = { ...(m.stored as EngineIncident), alertIds: [...(m.stored as EngineIncident).alertIds, "not-yet-created"] };
  healthy();
  await tick();
  await tick();
  expect(m.stored).not.toBeNull();
  expect(sent()).toHaveLength(1);
});
