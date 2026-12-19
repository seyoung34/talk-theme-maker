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
  it("accepts tab-icons, profile and lock-screen for selection and confirmation", () => {
    expect(readRevisionBody({ dryRun: true, selectedKind: "tab-icons" })).toEqual({ ok: true, value: { dryRun: true, selectedKind: "tab-icons" } });
    const all = ["character", "partner", "background", "tab-icons", "profile", "lock-screen"];
    expect(readRevisionBody({ dryRun: true, confirmedKinds: all })).toEqual({ ok: true, value: { dryRun: true, confirmedKinds: all } });
    expect(readRevisionBody({ dryRun: true, confirmedKinds: ["profile", "lock-screen"] }).ok).toBe(true);
  });
  it("still rejects unknown kinds in the list", () => expect(readRevisionBody({ dryRun: true, confirmedKinds: ["tab-icons", "main-background"] }).ok).toBe(false));
});

it("accepts positive base manifest revisions and rejects unsafe versions", () => {
 expect(readRevisionBody({ dryRun:true,baseManifestRevision:3 })).toMatchObject({ok:true,value:{baseManifestRevision:3}});
 for(const baseManifestRevision of [0,-1,1.5,"2",Number.MAX_SAFE_INTEGER+1]) expect(readRevisionBody({dryRun:true,baseManifestRevision})).toMatchObject({ok:false});
});
