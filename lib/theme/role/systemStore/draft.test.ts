import { describe, expect, it } from "vitest";
import { buildSystemRoleDraft } from "./draft";
import { composeRoleDraft, classifyBundleVariants } from "./classify";
import { projectSystemStoreDraft } from "./projection";
import { computeVariantSig, isRoleDraftFresh } from "./signature";
import { makeRow } from "./testFixtures";

describe("system role drafts", () => {
  it("preserves projection and input across synthetic variants", () => {
    for (let n = 0; n < 20; n++) {
      const bundle = { id: "bundle-1" };
      const variants = [makeRow("android", { colors: { main_title_color: `#FF${n.toString(16).padStart(6, "0")}` } }), makeRow("ios")];
      const before = JSON.stringify(variants);
      const result = buildSystemRoleDraft(bundle, variants);
      const audit = classifyBundleVariants({ bundle, variants });
      for (const platform of ["android", "ios"] as const) {
        expect(audit.roundTrip[platform]?.ok).toBe(true);
        expect(projectSystemStoreDraft(composeRoleDraft(result.draft.base, result.draft.overrides[platform]), platform, result.draft.ids[platform]!)).toEqual(projectSystemStoreDraft(composeRoleDraft(audit.base, audit.overrides[platform]), platform, audit.ids[platform]!));
      }
      expect(JSON.stringify(variants)).toBe(before);
    }
  });

  it("detects content changes and accepts a single platform", async () => {
    const row = makeRow("android");
    const sig = await computeVariantSig(row);
    const bundle = { id: row.bundle_id, role_draft: { schema: 1 }, role_draft_schema: 1, role_draft_sigs: { android: sig, ios: null } };
    expect(await isRoleDraftFresh(bundle, [row])).toBe(true);
    for (const field of ["base_template_id", "colors", "candidate_selections", "bubble_edits", "upload_refs"] as const) {
      expect(await isRoleDraftFresh(bundle, [{ ...row, [field]: field === "base_template_id" ? "other" : { changed: true } }])).toBe(false);
    }
    expect(await computeVariantSig({ ...row, colors: { a: 1, b: { x: 2, y: 3 } } })).toBe(await computeVariantSig({ ...row, colors: { b: { y: 3, x: 2 }, a: 1 } }));
    expect(buildSystemRoleDraft({ id: row.bundle_id }, [row]).draft.ids.android).toBeDefined();
  });
});
