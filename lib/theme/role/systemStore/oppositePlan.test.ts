import { describe, expect, it } from "vitest";
import { createEmptyRoleDraft } from "@/lib/theme/role/projection";
import { roleToSlot } from "@/lib/theme/role/registry";
import { planOppositeWrite, type OppositePlanInput } from "./oppositePlan";

const role = "main_background_color" as const;
const a = roleToSlot(role, "android")!.id;
const b = roleToSlot(role, "ios")!.id;
function fixture(): OppositePlanInput {
  const current = createEmptyRoleDraft();
  current.colors[role] = "#222222";
  return {
    active: { id: "a", bundle_id: "bundle", platform: "android", base_template_id: "basic", colors: { [a]: "#111111" } },
    opposite: { id: "b", bundle_id: "bundle", platform: "ios", base_template_id: "basic", colors: { [b]: "#111111", untouched: { x: [1, 2] } }, candidate_selections: { untouched: "same" }, bubble_edits: { markers: { untouched: 3 } }, upload_refs: { untouched: [{ id: "fixed", storagePath: "system-templates/b/revisions/old/file" }] } },
    current, edited: [{ role, bucket: "colors" }], oppositeId: "b", revisionId: "r",
  };
}

describe("planOppositeWrite", () => {
  it("patches only the edited slot and preserves untouched raw values", () => {
    const input = fixture();
    const before = JSON.stringify(input.opposite);
    const result = planOppositeWrite(input);
    expect(result.updates).toEqual({ colors: { [b]: "#222222", untouched: { x: [1, 2] } } });
    expect(JSON.stringify(input.opposite)).toBe(before);
    expect(result.skipped).toEqual([]);
  });
  it("reports a conflict without overwriting it", () => {
    const input = fixture();
    input.opposite!.colors = { [b]: "#333333" };
    const result = planOppositeWrite(input);
    expect(result.updates).toEqual({});
    expect(result.skipped).toContainEqual({ role, reason: "conflict" });
  });
  it.each(["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2", "tab_background_image"] as const)(
    "skips the kind-mismatched role %s even when it has an image to write",
    (imageRole) => {
      const input = fixture();
      input.edited = [{ role: imageRole, bucket: "image" }];
      input.current.remoteUploadRefs[imageRole] = [{ id: `${imageRole}:upload:1`, fileName: "image.png", mimeType: "image/png", size: 1, storagePath: "system-templates/a/image.png" }];
      const result = planOppositeWrite(input);
      expect(result.skipped).toContainEqual({ role: imageRole, reason: "skip-kind" });
      expect(result.updates).toEqual({});
      expect(result.uploads).toEqual([]);
    },
  );
  it.each(["designs", "geometry"] as const)("reports the excluded %s bucket", (bucket) => {
    const input = fixture();
    input.edited = [{ role: "main_background", bucket }];
    const result = planOppositeWrite(input);
    expect(result.skipped).toContainEqual({ role: "main_background", reason: "skip-kind" });
    expect(result.updates).toEqual({});
  });
  it("refuses to write when opposite refs point into active storage", () => {
    const input = fixture();
    input.opposite!.upload_refs = { unknown: [{ id: "x", imageEdit: { originalStoragePath: "system-templates/a/revisions/x" } }] };
    const result = planOppositeWrite(input);
    expect(result.updates).toEqual({});
    expect(result.skipped).toContainEqual({ role: "*", reason: "active-prefix-reference" });
  });
  it.each([
    { storagePath: "system-templates/third/revisions/x" },
    { catalogMetadata: { legacyStoragePath: "system-templates/third/revisions/x" } },
    { imageEdit: { originalStoragePath: "system-templates/third/revisions/x" } },
  ])("refuses writes for a foreign path in an opposite ref: %j", (ref) => {
    const input = fixture();
    input.opposite!.upload_refs = { unknown: [{ id: "x", ...ref }] };
    const result = planOppositeWrite(input);
    expect(result.updates).toEqual({});
    expect(result.uploads).toEqual([]);
    expect(result.skipped).toContainEqual({ role: "*", reason: "foreign-prefix-reference" });
  });
  it("requires explicit confirmation before creating a published variant", () => {
    const input = fixture(); input.opposite = null; input.published = true;
    const result = planOppositeWrite(input);
    expect(result.create).toBeNull();
    expect(result.skipped).toContainEqual({ role: "*", reason: "confirm-create" });
  });
  it("projects shared values when creation is confirmed", () => {
    const input = fixture(); input.opposite = null; input.published = true; input.confirmCreate = true; input.edited = [];
    const result = planOppositeWrite(input);
    expect(result.create?.colors).toEqual({ [b]: "#222222" });
    expect(result.updates).toEqual({});
  });
  it("does not update when nothing is edited", () => {
    const input = fixture(); input.edited = [];
    expect(planOppositeWrite(input).updates).toEqual({});
  });
  it("plans image copies under the opposite owner and gates their role", () => {
    const input = fixture();
    const imageRole = "main_background" as const;
    const slot = roleToSlot(imageRole, "ios")!.id;
    input.edited = [{ role: imageRole, bucket: "image" }];
    input.current.remoteUploadRefs[imageRole] = [{ id: `${imageRole}:upload:1`, fileName: "pic.png", mimeType: "image/png", size: 5, storagePath: "system-templates/a/old/pic.png" }];
    input.current.selections[imageRole] = `${imageRole}:upload:1`;
    const result = planOppositeWrite(input);
    expect(result.pendingUploadRoles).toEqual([imageRole]);
    expect(result.uploads[0]?.toPath).toBe(`system-templates/b/revisions/r/${slot}/${slot}-upload-1-pic.png`);
    expect(result.uploads[0]?.from).toBe("system-templates/a/old/pic.png");
    expect(result.updates.upload_refs?.[slot]).toEqual([result.uploads[0]?.refDraft]);
  });
});
