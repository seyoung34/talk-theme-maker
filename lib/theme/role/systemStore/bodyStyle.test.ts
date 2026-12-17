import { expect, it } from "vitest";
import { classifyBundleVariants, composeRoleDraft } from "./classify";
import { makeRow, bundleOf } from "./testFixtures";
import { applyEditToStored } from "./applyEdit";
import { materializeVariants } from "./materialize";

it("retains side overrides through system classification and materialization", () => {
 const row = makeRow("ios", { raw: { bubble_edits: { bodyStyle: { me: { fill: "#123456", borderWidth: 0 } } } } });
 const classified = classifyBundleVariants({ bundle: bundleOf(), variants: [row] });
 const baseline = composeRoleDraft(classified.base, classified.overrides.ios);
 expect(baseline.bubble.bodyStyle).toEqual({ me: { fill: "#123456", borderWidth: 0 } });
 const editor = { ...baseline, bubble: { ...baseline.bubble, bodyStyle: { you: { fill: "#FFFFFF" } } } };
 const before = { base: classified.base, overrides: classified.overrides };
 const edited = applyEditToStored({ before, editorRoleDraft: editor, editorBaseline: baseline, active: "ios" });
 const materialized = materializeVariants({ before, after: edited.after, rows: [row], ids: classified.ids });
 expect(materialized.patches.ios?.bubble_edits?.bodyStyle).toEqual({ you: { fill: "#FFFFFF" } });
 const reset = applyEditToStored({ before, editorRoleDraft: { ...baseline, bubble: { ...baseline.bubble, bodyStyle: undefined } }, editorBaseline: baseline, active: "ios" });
 expect(composeRoleDraft(reset.after.base, reset.after.overrides.ios).bubble.bodyStyle).toBeUndefined();
});
