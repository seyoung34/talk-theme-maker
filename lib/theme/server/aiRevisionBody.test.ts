import { describe, expect, it } from "vitest";
import { readRevisionBody } from "./aiRevisionBody";
describe("readRevisionBody", () => {
  it("requires a client key and never generates one", () => {
    expect(readRevisionBody({ instruction: "수정" }).ok).toBe(false);
    expect(readRevisionBody({ dryRun: true })).toEqual({ ok: true, value: { dryRun: true } });
  });
  it("trims, deduplicates and strips unknown fields", () => {
    expect(readRevisionBody({ instruction: " 수정 ", confirmedKinds: ["partner", "partner"], idempotencyKey: "rev-test-key", secret: true })).toEqual({ ok: true, value: { instruction: "수정", confirmedKinds: ["partner"], idempotencyKey: "rev-test-key" } });
  });
  it.each([null, [], { dryRun: "true" }, { dryRun: true, instruction: "x".repeat(501) }, { dryRun: true, selectedKind: "bubble" }, { dryRun: true, confirmedKinds: [] }, { idempotencyKey: "bad key" }])("rejects malformed input %j", (raw) => expect(readRevisionBody(raw).ok).toBe(false));
});
