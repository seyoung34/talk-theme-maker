import { describe, expect, it } from "vitest";
import { applyEditToStored } from "./applyEdit";
import { composeRoleDraft } from "./classify";
import { buildSystemRoleDraft } from "./draft";
import { materializeVariants } from "./materialize";
import { bundleOf, makeRow, squareGeometry } from "./testFixtures";

describe("applyEditToStored", () => {
  it.each(["android", "ios"] as const)("materializes split colors on %s despite a shared selection", active => {
    const rows = (["android", "ios"] as const).map(platform => makeRow(platform, {
      colors: { main_title_color: platform === "android" ? "#FF112233" : "#FF445566" },
      selections: { main_title_color: "base" },
    }));
    const before = buildSystemRoleDraft(bundleOf(), rows).draft;
    const editorBaseline = composeRoleDraft(before.base, before.overrides[active]);
    const editorRoleDraft = structuredClone(editorBaseline);
    editorRoleDraft.colors.main_title_color = "#FFABCDEF";
    editorRoleDraft.selections.main_title_color = "auto-color:main-palette-v2";
    for (const propagateRoles of [[], ["main_title_color"]]) {
      const { after } = applyEditToStored({ before, editorBaseline, editorRoleDraft, active, propagateRoles });
      const { patches } = materializeVariants({ before, after, rows, ids: before.ids });
      expect(Object.keys(patches)).toEqual(propagateRoles.length ? ["android", "ios"] : [active]);
      for (const patch of Object.values(patches)) expect(Object.values(patch.colors!)).toContain("#FFABCDEF");
    }
  });
  const rows = [makeRow("android", { colors: { main_title_color: "#FF010203" }, geometry: { bubble_me_1: squareGeometry }, images: { main_background: [{ n: "a", catalog: { assetId: "asset" }, size: 10 }] } }), makeRow("ios", { colors: { main_title_color: "#FF010203" }, geometry: { bubble_me_1: squareGeometry } })];
  const before = buildSystemRoleDraft(bundleOf(), rows).draft;
  const baseline = composeRoleDraft(before.base, before.overrides.android);
  const apply = (draft: typeof baseline, state = before) => applyEditToStored({ before: state, editorBaseline: baseline, editorRoleDraft: draft, active: "android" });
  it("keeps untouched states as materialization no-ops", () => {
    for (let n = 0; n < 20; n++) {
      const state = structuredClone(before);
      state.base.colors.main_title_color = `#FF${n.toString(16).padStart(6, "0")}`;
      const editor = composeRoleDraft(state.base, state.overrides.android);
      const result = applyEditToStored({ before: state, editorBaseline: editor, editorRoleDraft: editor, active: "android" });
      expect(result.after).toEqual({ base: state.base, overrides: state.overrides });
      expect(materializeVariants({ before: state, after: result.after, rows, ids: state.ids })).toEqual({ patches: {}, touchedKeys: {}, skipped: [] });
    }
  });
  it("applies shared edits to both platforms and is idempotent", () => {
    const edit = structuredClone(baseline);
    edit.colors.main_title_color = "#FFABCDEF";
    const result = apply(edit);
    expect(result.changes).toEqual(expect.arrayContaining([{ platform: "android", role: "main_title_color" }, { platform: "ios", role: "main_title_color" }]));
    expect(result.after.overrides).toEqual(before.overrides);
    const { patches } = materializeVariants({ before, after: result.after, rows, ids: before.ids });
    expect(Object.keys(patches)).toEqual(["android", "ios"]);
    expect(applyEditToStored({ before: result.after, editorBaseline: baseline, editorRoleDraft: edit, active: "android" }).after).toEqual(result.after);
  });
  it("keeps kind-mismatched edits on the active platform", () => {
    const edit = structuredClone(baseline);
    edit.bubble.flipX.bubble_me_1 = true;
    const result = applyEditToStored({ before, editorBaseline: baseline, editorRoleDraft: edit, active: "android", propagateRoles: ["bubble_me_1"] });
    expect(result.changes).toEqual([{ platform: "android", role: "bubble_me_1" }]);
    expect(result.after.overrides.ios).toEqual(before.overrides.ios);
    const { patches } = materializeVariants({ before, after: result.after, rows, ids: before.ids });
    expect(Object.keys(patches)).toEqual(["android"]);
  });
  it("ignores files hydrated from unchanged remote refs", () => {
    const edit = structuredClone(baseline);
    const ref = edit.remoteUploadRefs.main_background![0];
    edit.uploads.main_background = [{ id: ref.id, file: new File(["x"], "x.png") }];
    expect(apply(edit).changes).toEqual([]);
    expect(apply(edit).after).toEqual({ base: before.base, overrides: before.overrides });
  });
  it("writes newly customized shared roles on an empty bundle to base so both platforms receive them", () => {
    const emptyRows = [makeRow("android"), makeRow("ios")];
    const emptyBefore = buildSystemRoleDraft(bundleOf(), emptyRows).draft;
    const emptyBaseline = composeRoleDraft(emptyBefore.base, emptyBefore.overrides.android);
    const edit = structuredClone(emptyBaseline);
    edit.colors.chat_background_color = "#FF224466";
    edit.uploads.main_background = [{ id: "main_background:upload:1", file: new File(["x"], "coin_1.png", { type: "image/png" }) }];
    edit.selections.main_background = "main_background:upload:1";
    const result = applyEditToStored({ before: emptyBefore, editorBaseline: emptyBaseline, editorRoleDraft: edit, active: "android" });
    expect(result.after.base.colors.chat_background_color).toBe("#FF224466");
    expect(result.after.base.uploads.main_background?.[0]?.file?.name).toBe("coin_1.png");
    expect(result.changes).toEqual(expect.arrayContaining([
      { platform: "android", role: "chat_background_color" },
      { platform: "ios", role: "chat_background_color" },
      { platform: "android", role: "main_background" },
      { platform: "ios", role: "main_background" },
    ]));
  });
});
