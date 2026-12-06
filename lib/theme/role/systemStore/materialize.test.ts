import { describe, expect, it } from "vitest";
import { buildSystemRoleDraft } from "@/lib/theme/role/systemStore/draft";
import { materializeVariants } from "@/lib/theme/role/systemStore/materialize";
import { bundleOf, makeRow, slotIdOf, squareGeometry } from "@/lib/theme/role/systemStore/testFixtures";

describe("materializeVariants", () => {
  const rows = [makeRow("android", { colors: { main_title_color: "#FF010203", main_header_color: "#FF111111" }, images: { main_background: [{ n: "a", catalog: { assetId: "asset" }, size: 10 }] } }), makeRow("ios", { colors: { main_title_color: "#FF010203" } })];
  const before = buildSystemRoleDraft(bundleOf(), rows).draft;
  it("backfilled state is a no-op", () => {
    expect(materializeVariants({ before, after: before, rows, ids: before.ids })).toEqual({ patches: {}, touchedKeys: {}, skipped: [] });
  });
  it("patches only the edited color and preserves unrelated raw bytes", () => {
    const after = structuredClone(before);
    after.base.colors.main_title_color = "#FFABCDEF";
    const snapshot = JSON.stringify(rows);
    const result = materializeVariants({ before, after, rows, ids: before.ids });
    for (const platform of ["android", "ios"] as const) {
      const row = rows.find(r => r.platform === platform)!;
      const colors = result.patches[platform]!.colors!;
      const changed = slotIdOf("main_title_color", platform);
      for (const [key, value] of Object.entries(row.colors as Record<string, unknown>)) if (key !== changed) expect(JSON.stringify(colors[key])).toBe(JSON.stringify(value));
      expect(Object.keys(result.patches[platform]!)).toEqual(["colors"]);
    }
    expect(JSON.stringify(rows)).toBe(snapshot);
  });
  it("withholds refs and selection together when an upload changes", () => {
    const after = structuredClone(before);
    const ref = after.overrides.android.remoteUploadRefs.main_background![0];
    ref.storagePath = "system-templates/other/asset";
    after.overrides.android.selections.main_background = ref.id;
    const result = materializeVariants({ before, after, rows, ids: before.ids });
    expect(result.skipped).toContainEqual(expect.objectContaining({ platform: "android", reason: "pending-upload" }));
    expect(result.patches.android?.upload_refs).toBeUndefined();
    expect(result.patches.android?.candidate_selections).toBeUndefined();
  });
  it("keeps every other key and its ordering across varied raw payloads", () => {
    for (let n = 0; n < 25; n++) {
      const varied = structuredClone(rows);
      const colors = varied[0].colors as Record<string, unknown>;
      colors[`unmapped_${n}`] = { nested: [n, `value-${n}`] };
      const after = structuredClone(before);
      after.base.colors.main_title_color = `#FF${n.toString(16).padStart(6, "0")}`;
      const result = materializeVariants({ before, after, rows: varied, ids: before.ids });
      const patched = result.patches.android!.colors!;
      const edited = slotIdOf("main_title_color", "android");
      expect(Object.keys(patched)).toEqual(Object.keys(colors));
      for (const key of Object.keys(colors).filter(k => k !== edited)) expect(JSON.stringify(patched[key])).toBe(JSON.stringify(colors[key]));
      expect(result.patches.android!.upload_refs).toBeUndefined();
    }
  });
  it("writes kind-mismatched bubble edits only to the edited platform", () => {
    const bubbleRows = [makeRow("android", { geometry: { bubble_me_1: squareGeometry } }), makeRow("ios", { geometry: { bubble_me_1: squareGeometry } })];
    const original = buildSystemRoleDraft(bundleOf(), bubbleRows).draft;
    const next = structuredClone(original);
    next.overrides.android.bubble.flipX.bubble_me_1 = true;
    const result = materializeVariants({ before: original, after: next, rows: bubbleRows, ids: original.ids });
    expect(result.patches.android?.bubble_edits).toBeDefined();
    expect(result.patches.ios).toBeUndefined();
  });
  it("preserves other keys in the same bubble edit map", () => {
    const bubbleRows = [makeRow("android", { flipX: { bubble_me_2: true } })];
    const original = buildSystemRoleDraft(bundleOf(), bubbleRows).draft;
    const next = structuredClone(original);
    next.overrides.android.bubble.flipX.bubble_me_1 = true;
    const result = materializeVariants({ before: original, after: next, rows: bubbleRows, ids: original.ids });
    const flip = result.patches.android?.bubble_edits?.flipX as Record<string, unknown>;
    const untouched = slotIdOf("bubble_me_2", "android");
    const edited = slotIdOf("bubble_me_1", "android");
    expect(flip).toEqual({ [untouched]: true, [edited]: true });
    expect(Object.keys(flip)).toEqual([untouched, edited]);
  });
});
