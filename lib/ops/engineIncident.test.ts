import { describe, expect, it } from "vitest";
import { advanceIncident, type EngineIncident, type EngineObservation, type PauseSource } from "./engineIncident";

const start = Date.parse("2027-01-01T00:00:00Z");
const at = (minutes: number) => new Date(start + minutes * 60_000);
const paused = (...sources: PauseSource[]): EngineObservation => ({ kind: "paused", sources });

/** 관측을 차례로 먹이고 알림이 나간 (분, 등급, 사유)를 모은다. */
function run(steps: [number, EngineObservation][]) {
  let incident: EngineIncident | null = null;
  const alerts: [number, string, unknown][] = [];
  const recoveries: number[] = [];
  for (const [minutes, observation] of steps) {
    const result = advanceIncident(incident, observation, at(minutes));
    incident = result.incident;
    if (result.alert) alerts.push([minutes, result.alert.severity, result.alert.details.reason]);
    if (result.recovery) recoveries.push(minutes);
  }
  return { alerts, recoveries, incident };
}
const every5 = (until: number, observation: EngineObservation, from = 0): [number, EngineObservation][] =>
  Array.from({ length: Math.floor((until - from) / 5) + 1 }, (_, index) => [from + index * 5, observation]);

describe("pause classification", () => {
  it.each([
    ["a legacy engine without reason", {}, "unknown"],
    ["unknown", { reason: "unknown" }, "unknown"],
    ["an unrecognized reason", { reason: "something" }, "unknown"],
    ["error", { reason: "error" }, "error"],
    ["manual", { reason: "manual" }, "manual"],
    ["provider auth", { reason: "auth", resumeAt: at(60).toISOString() }, "auth"],
    ["an expired deploy", { reason: "deploy", resumeAt: at(-1).toISOString() }, "expired"],
    ["an unreadable resume time", { reason: "maintenance", resumeAt: "soon" }, "expired"],
  ])("treats %s as P1", (_, source, reason) => {
    expect(run([[0, paused(source)]]).alerts).toEqual([[0, "P1", reason]]);
  });

  it.each(["deploy", "maintenance"])("treats a current %s as information", (reason) => {
    for (const resumeAt of [undefined, null, at(10).toISOString()]) {
      expect(run([[0, paused({ reason, resumeAt })]]).alerts).toEqual([[0, "P3", reason]]);
    }
  });

  it("is P1 when any paused source is not planned", () => {
    expect(run([[0, paused({ reason: "deploy" }, { reason: "error" })]]).alerts).toEqual([[0, "P1", "error"]]);
  });

  it("promotes a deploy without resume time at 20 minutes", () => {
    expect(run(every5(25, paused({ reason: "deploy" }))).alerts).toEqual([[0, "P3", "deploy"], [20, "P1", "overdue"]]);
  });

  it("promotes when the resume time passes, not before", () => {
    const source = { reason: "maintenance", resumeAt: at(27).toISOString() };
    expect(run(every5(30, paused(source))).alerts).toEqual([[0, "P3", "maintenance"], [30, "P1", "expired"]]);
  });

  it("promotes an overdue plan even when health cannot be read", () => {
    const steps: [number, EngineObservation][] = [[0, paused({ reason: "deploy" })], ...every5(25, { kind: "unobserved" }, 5)];
    expect(run(steps).alerts).toEqual([[0, "P3", "deploy"], [20, "P1", "overdue"]]);
  });

  it("never lowers an incident that reached P1", () => {
    const { alerts, incident } = run([[0, paused({ reason: "error" })], [5, paused({ reason: "deploy" })]]);
    expect(alerts).toHaveLength(1);
    expect(incident?.level).toBe("p1");
  });
});

it("re-alerts at 30, 60, 120, then every 240 minutes with distinct event ids", () => {
  const { alerts, incident } = run(every5(930, paused({ reason: "error" })));
  expect(alerts.map(([minutes]) => minutes)).toEqual([0, 30, 90, 210, 450, 690, 930]);
  expect(new Set(incident!.alertIds).size).toBe(7);
});

it("does not slip a whole tick when cron fires slightly early", () => {
  expect(run([[0, paused({})], [29.8, paused({})]]).alerts).toHaveLength(2);
});

it("keeps the P1 re-alert clock running while health cannot be read", () => {
  const steps: [number, EngineObservation][] = [[0, paused({ reason: "error" })], ...every5(210, { kind: "unobserved" }, 5)];
  expect(run(steps).alerts.map(([minutes]) => minutes)).toEqual([0, 30, 90, 210]);
});

it("does not count two near-simultaneous healthy observations twice", () => {
  const up: EngineObservation = { kind: "healthy" };
  expect(run([[0, paused({})], [5, up], [5.1, up]]).recoveries).toEqual([]);
});

it("starts a new incident for a pause after two healthy observations", () => {
  const up: EngineObservation = { kind: "healthy" };
  const { alerts } = run([[0, paused({})], [5, up], [10, up], [15, paused({})]]);
  expect(alerts.map(([minutes]) => minutes)).toEqual([0, 15]);
});

describe("recovery", () => {
  const down = paused({ reason: "error" });
  const up: EngineObservation = { kind: "healthy" };

  it("needs two consecutive healthy observations and reports the duration", () => {
    const first = advanceIncident(null, down, at(0));
    const once = advanceIncident(first.incident, up, at(10));
    expect(once.recovery).toBeUndefined();
    const twice = advanceIncident(once.incident, up, at(15));
    expect(twice.recovery).toMatchObject({ severity: "P3", details: { phase: "recovered", elapsedMinutes: 10 } });
  });

  it.each(["unobserved", "blocked"] as const)("resets the healthy streak on %s", (kind) => {
    expect(run([[0, down], [5, up], [10, { kind }], [15, up]]).recoveries).toEqual([]);
  });

  it("keeps one incident across flapping", () => {
    const { alerts, recoveries } = run([[0, down], [5, up], [10, down], [15, up], [20, down]]);
    expect(alerts).toHaveLength(1);
    expect(recoveries).toEqual([]);
  });

  it("does nothing while healthy without an incident", () => {
    expect(run([[0, up], [5, up]])).toEqual({ alerts: [], recoveries: [], incident: null });
  });
});
