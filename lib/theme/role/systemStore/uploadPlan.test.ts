import { describe, expect, it } from "vitest";
import { createEmptyRoleDraft } from "@/lib/theme/role/projection";
import { roleToSlot } from "@/lib/theme/role/registry";
import { materializeVariants } from "./materialize";
import { planPendingUploads } from "./uploadPlan";
import type { SystemVariantRow } from "./classify";

const role = "main_background" as const;
const rows: SystemVariantRow[] = ["android", "ios"].map(platform => ({ id: platform === "android" ? "a" : "b", platform: platform as "android" | "ios", bundle_id: "bundle", base_template_id: "basic", upload_refs: {} }));
function fixture() {
  const before = { base: createEmptyRoleDraft(), overrides: { android: createEmptyRoleDraft(), ios: createEmptyRoleDraft() } };
  const after = structuredClone(before);
  const file = new File(["image"], "image.png", { type: "image/png" });
  after.base.uploads[role] = [{ id: `${role}:upload:1`, file }];
  after.base.selections[role] = `${role}:upload:1`;
  const skipped = materializeVariants({ before, after, rows, ids: {} }).skipped;
  return { before, after, skipped, rows, active: "android" as const, revisionId: "revision" };
}
describe("planPendingUploads", () => {
  it("withholds refs and selections together and plans owned uploads for both variants", () => {
    const input = fixture();
    const materialized = materializeVariants({ before: input.before, after: input.after, rows, ids: {} });
    expect(materialized.patches).toEqual({});
    const result = planPendingUploads(input);
    expect(result.rejected).toEqual([]);
    expect(result.plans).toHaveLength(2);
    for (const plan of result.plans) {
      const slot = roleToSlot(role, plan.platform)!.id;
      const id = `${slot}:upload:1`;
      expect(plan.selection).toBe(id);
      expect(plan.refs[0].id).toBe(id);
      expect(plan.uploads[0]).toMatchObject({ id, refDraft: plan.refs[0], publishCatalog: true });
      expect(plan.uploads[0].toPath.startsWith(`system-templates/${plan.platform === "android" ? "a" : "b"}/revisions/revision/`)).toBe(true);
    }
  });
  it("rejects opposite references into active storage, including edit originals", () => {
    const input = fixture();
    input.rows = [rows[0], { ...rows[1], upload_refs: { arbitrary: [{ id: "x", imageEdit: { originalStoragePath: "system-templates/a/old" } }] } }];
    const result = planPendingUploads(input);
    expect(result.rejected).toContainEqual({ platform: "ios", key: roleToSlot(role, "ios")!.id, reason: "active-prefix-reference" });
    expect(result.plans.every(plan => plan.platform !== "ios")).toBe(true);
  });
  it("rejects foreign refs and IDs outside the target slot", () => {
    const input = fixture();
    input.rows = [{ ...rows[0], upload_refs: { x: [{ storagePath: "system-templates/foreign/x" }] } }, rows[1]];
    input.after.base.uploads[role]![0].id = "wrong:upload:1";
    const result = planPendingUploads(input);
    expect(result.rejected.map(x => x.reason)).toEqual(expect.arrayContaining(["foreign-prefix-reference", "invalid-upload-id"]));
    expect(result.plans).toEqual([]);
  });
  it("rejects a selection that is neither the base candidate nor a planned ref", () => {
    const input = fixture();
    input.after.base.selections[role] = `${role}:upload:missing`;
    const result = planPendingUploads(input);
    for (const platform of ["android", "ios"] as const) {
      expect(result.rejected).toContainEqual({ platform, key: roleToSlot(role, platform)!.id, reason: "unknown-candidate" });
      expect(result.plans.some(plan => plan.platform === platform)).toBe(false);
    }
  });
});
