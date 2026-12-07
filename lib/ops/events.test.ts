import { describe, expect, it } from "vitest";
import {
  createOpsEvent,
  deterministicOpsEventId,
  sanitizeDetails,
} from "@/lib/ops/events";

describe("ops events", () => {
  it("deduplicates repeated generation limits per subject and 15 minute window", () => {
    const event = (scope: string, subject: string, occurredAt: string, eventId: string) => createOpsEvent({
      type: "generation.limit_reached", severity: "P2", source: "billing", summary: "limit", eventId, occurredAt,
      details: { limitScope: scope, limitSubject: subject },
    });
    const first = event("user_daily", "user-a", "2026-12-07T00:01:00Z", "request-1");
    const repeated = event("user_daily", "user-a", "2026-12-07T00:14:00Z", "request-2");
    expect(first.eventId).toBe(repeated.eventId);
    expect(first.dedupeKey).toBe(repeated.dedupeKey);
    expect(first.eventId).toBe(first.dedupeKey);
    expect(event("user_daily", "user-b", "2026-12-07T00:01:00Z", "request-3").eventId).not.toBe(first.eventId);
    expect(event("user_daily", "user-a", "2026-12-07T00:15:00Z", "request-4").eventId).not.toBe(first.eventId);
    expect(event("global_daily", "global", "2026-12-07T00:01:00Z", "user-a-request").eventId)
      .toBe(event("global_daily", "global", "2026-12-07T00:02:00Z", "user-b-request").eventId);
  });
  it("creates deterministic IDs for terminal events", () => {
    expect(deterministicOpsEventId("export.failed", "android", "job-1", "builder_failed"))
      .toBe("export.failed:android:job-1:builder_failed");
  });

  it("removes sensitive fields and redacts values before persistence", () => {
    expect(sanitizeDetails({
      email: "owner@example.com",
      customer: "010-1234-5678",
      errorCode: "builder_failed",
      signedUrl: "https://storage.example/download?token=secret",
      platform: "android",
    })).toEqual({ customer: "[redacted-phone]", errorCode: "builder_failed", platform: "android" });
  });

  it("only accepts an internal admin path", () => {
    const event = createOpsEvent({
      eventId: "event-1",
      type: "runtime.health_failed",
      severity: "P1",
      source: "runtime",
      summary: "Health check failed",
      details: { dependency: "supabase" },
      adminPath: "https://attacker.example/collect",
    });
    expect(event.adminPath).toBeUndefined();
  });

  it("rejects unsupported enum values at event construction time", () => {
    expect(() => createOpsEvent({
      eventId: "event-2",
      type: "runtime.unknown" as never,
      severity: "P1",
      source: "runtime",
      summary: "Health check failed",
    })).toThrow("invalid_ops_event_type");
  });
});
