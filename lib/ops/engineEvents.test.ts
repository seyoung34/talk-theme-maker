import { expect, it, vi } from "vitest";
vi.mock("./dispatcher", () => ({ scheduleOpsEvent: vi.fn() }));
import { engineAlert } from "./engineEvents";
it.each(["engine.queue_paused", "engine.cost_limit"] as const)(
  "creates bounded P1 %s alerts",
  (type) => {
    const now = new Date("2026-12-07T12:00:00Z");
    const event = engineAlert(type, "global_daily", now);
    expect(event).toMatchObject({
      type,
      severity: "P1",
      source: "runtime",
      adminPath: "/admin/ai",
    });
    expect(
      engineAlert(type, "global_daily", new Date(now.getTime() + 1000)).eventId,
    ).toBe(event.eventId);
    expect(
      engineAlert(type, "global_daily", new Date(now.getTime() + 900000))
        .eventId,
    ).not.toBe(event.eventId);
  },
);
