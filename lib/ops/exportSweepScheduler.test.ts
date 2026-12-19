import { describe, expect, it, vi } from "vitest";
import { dailySummaryCron, runScheduledOps } from "@/lib/ops/exportSweepScheduler";

function createController() {
  return { cron: "*/5 * * * *", scheduledTime: Date.parse("2026-09-01T23:00:00.000Z"), noRetry: vi.fn() };
}

describe("scheduled ops", () => {
  it.each(["http", "network", "body"])("isolates snapshot %s failures from successful daily operations", async (failure) => {
    const fetch = vi.fn(async (request: Request) => {
      if (!request.url.includes("ga4-snapshots")) return new Response(null, { status: 200 });
      if (failure === "network") throw new Error("offline");
      if (failure === "body") return new Response(new ReadableStream({
        start(controller) { controller.error(new Error("body_failed")); },
      }));
      return new Response(null, { status: 500 });
    });
    await expect(runScheduledOps({ ...createController(), cron: dailySummaryCron }, {
      OPS_NOTIFICATIONS_DRAIN_TOKEN: "token", WORKER_SELF_REFERENCE: { fetch },
    })).resolves.toMatchObject({ status: "completed" });
    expect(fetch).toHaveBeenCalledTimes(9);
  });

  it("still retries failed daily summaries even when snapshots also fail", async () => {
    const fetch = vi.fn(async (request: Request) =>
      new Response(null, { status: request.url.includes("mode=ga4_correction") ? 200 : 500 }));
    await expect(runScheduledOps({ ...createController(), cron: dailySummaryCron }, {
      OPS_NOTIFICATIONS_DRAIN_TOKEN: "token", WORKER_SELF_REFERENCE: { fetch },
    })).rejects.toThrow("daily_summary_failed_http_500");
    expect(fetch).toHaveBeenCalledTimes(9);
  });

  it("reads each response through EOF without cancelling it, including disabled drain and HTTP failures", async () => {
    const order: string[] = [];
    const cancelled = vi.fn();
    const fetch = vi.fn(async (request: Request) => {
      const drain = request.url.includes("telegram/drain");
      order.push(drain ? "drain" : "sweep");
      return new Response(new ReadableStream({
        start(controller) { controller.enqueue(new TextEncoder().encode(drain ? '{"reason":"disabled"}' : '{"reason":"query_failed"}')); },
        async pull(controller) {
          await Promise.resolve();
          order.push(drain ? "drain_eof" : "sweep_eof");
          controller.close();
        },
        cancel: cancelled,
      }), {status: drain ? 503 : 500});
    });
    await expect(runScheduledOps(createController(), {
      OPS_NOTIFICATIONS_DRAIN_TOKEN: "token", WORKER_SELF_REFERENCE: { fetch },
    })).rejects.toThrow("export_sweep_failed_http_500");
    expect(order).toEqual(["drain", "drain_eof", "sweep", "sweep_eof", "sweep", "sweep_eof"]);
    expect(cancelled).not.toHaveBeenCalled();
  });

  it("reports a body read failure and still runs the next operation", async () => {
    const fetch = vi.fn(async (request: Request) => request.url.includes("telegram/drain")
      ? new Response(new ReadableStream({ start(controller) { controller.error(new Error("stream_failed")); } }))
      : Response.json({scanned:0}));
    await expect(runScheduledOps(createController(), {
      OPS_NOTIFICATIONS_DRAIN_TOKEN: "token", WORKER_SELF_REFERENCE: { fetch },
    })).rejects.toThrow(/telegram_drain_failed_.*stream_failed/);
    expect(fetch).toHaveBeenCalledTimes(3);
  });
  it("does not retry when the scheduler is not configured", async () => {
    const controller = createController();

    await expect(runScheduledOps(controller, {})).resolves.toEqual({
      status: "skipped",
      reason: "configuration_missing",
    });
    expect(controller.noRetry).toHaveBeenCalledOnce();
  });

  it("drains Telegram deliveries and sweeps exports every five minutes", async () => {
    const controller = createController();
    const fetch = vi.fn(async (request: Request) => {
      expect(request.method).toBe("POST");
      expect(request.headers.get("x-ops-notifications-token")).toBe("scheduler-token");
      return new Response(null, { status: 200 });
    });

    await expect(runScheduledOps(controller, {
      OPS_NOTIFICATIONS_DRAIN_TOKEN: " scheduler-token ",
      WORKER_SELF_REFERENCE: { fetch },
    })).resolves.toEqual({
      status: "completed",
      operations: ["telegram_drain", "export_sweep", "generation_sweep"],
    });
    expect(controller.noRetry).not.toHaveBeenCalled();
    expect(fetch.mock.calls.map(([request]) => request.url)).toEqual([
      "https://internal/api/internal/ops/telegram/drain",
      "https://internal/api/internal/ops/export/sweep",
      "https://internal/api/internal/ops/generation/sweep",
    ]);
  });

  it("publishes the delayed GA4 correction and daily summary at 08:00 KST", async () => {
    const controller = {
      cron: dailySummaryCron,
      scheduledTime: Date.parse("2026-09-01T23:00:00.000Z"),
      noRetry: vi.fn(),
    };
    const fetch = vi.fn<(request: Request) => Promise<Response>>(
      async () => new Response(null, { status: 200 }),
    );

    await expect(runScheduledOps(controller, {
      OPS_NOTIFICATIONS_DRAIN_TOKEN: "scheduler-token",
      WORKER_SELF_REFERENCE: { fetch },
    })).resolves.toEqual({
      status: "completed",
      operations: ["ga4_correction", "ga4_correction", "ga4_correction", "ga4_correction", "ga4_correction", "ga4_correction", "ga4_correction", "daily_summary", "ga4_snapshots"],
    });
    expect(fetch.mock.calls.map(([request]) => request.url)).toEqual([
      "https://internal/api/internal/ops/daily-summary?date=2026-08-30&mode=ga4_correction&recover_dead_letter=0",
      "https://internal/api/internal/ops/daily-summary?date=2026-08-29&mode=ga4_correction&recover_dead_letter=0",
      "https://internal/api/internal/ops/daily-summary?date=2026-08-28&mode=ga4_correction&recover_dead_letter=0",
      "https://internal/api/internal/ops/daily-summary?date=2026-08-27&mode=ga4_correction&recover_dead_letter=0",
      "https://internal/api/internal/ops/daily-summary?date=2026-08-26&mode=ga4_correction&recover_dead_letter=0",
      "https://internal/api/internal/ops/daily-summary?date=2026-08-25&mode=ga4_correction&recover_dead_letter=0",
      "https://internal/api/internal/ops/daily-summary?date=2026-08-24&mode=ga4_correction&recover_dead_letter=0",
      "https://internal/api/internal/ops/daily-summary?date=2026-09-01&recover_dead_letter=0",
      "https://internal/api/internal/ops/ga4-snapshots?date=2026-09-01",
    ]);
  });

  it("runs export recovery when Telegram delivery fails before retrying the schedule", async () => {
    const controller = createController();
    const fetch = vi.fn<(request: Request) => Promise<Response>>(async (request) => {
      const status = request.url === "https://internal/api/internal/ops/telegram/drain" ? 503 : 200;
      return new Response(null, { status });
    });

    await expect(runScheduledOps(controller, {
      OPS_NOTIFICATIONS_DRAIN_TOKEN: "scheduler-token",
      WORKER_SELF_REFERENCE: { fetch },
    })).rejects.toThrow("telegram_drain_failed_http_503");
    expect(controller.noRetry).not.toHaveBeenCalled();
    expect(fetch.mock.calls.map(([request]) => request.url)).toEqual([
      "https://internal/api/internal/ops/telegram/drain",
      "https://internal/api/internal/ops/export/sweep",
      "https://internal/api/internal/ops/generation/sweep",
    ]);
  });

  it("treats an intentionally disabled Telegram drain as maintenance no-op", async () => {
    const controller = createController();
    const fetch = vi.fn<(request: Request) => Promise<Response>>(async (request) => {
      if (request.url === "https://internal/api/internal/ops/telegram/drain") {
        return Response.json({ reason: "disabled" }, { status: 503 });
      }
      return new Response(null, { status: 200 });
    });

    await expect(runScheduledOps(controller, {
      OPS_NOTIFICATIONS_DRAIN_TOKEN: "scheduler-token",
      WORKER_SELF_REFERENCE: { fetch },
    })).resolves.toEqual({
      status: "completed",
      operations: ["telegram_drain", "export_sweep", "generation_sweep"],
    });
    expect(fetch.mock.calls.map(([request]) => request.url)).toEqual([
      "https://internal/api/internal/ops/telegram/drain",
      "https://internal/api/internal/ops/export/sweep",
      "https://internal/api/internal/ops/generation/sweep",
    ]);
  });
});
