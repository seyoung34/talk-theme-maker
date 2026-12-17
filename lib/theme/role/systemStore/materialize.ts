import { composeRoleDraft, canon, type SystemVariantRow } from "@/lib/theme/role/systemStore/classify";
import { projectDraftToPlatform, type RoleDraft } from "@/lib/theme/role/projection";
import type { SystemStoreIds } from "@/lib/theme/role/systemStore/projection";
import type { ThemePlatform } from "@/lib/theme/types";

type State = { base: RoleDraft; overrides: Record<ThemePlatform, RoleDraft> };
type MapValue = Record<string, unknown>;
type Column = "colors" | "candidate_selections" | "upload_refs" | "bubble_edits";
const obj = (v: unknown): MapValue => v && typeof v === "object" && !Array.isArray(v) ? v as MapValue : {};
const equal = (a: unknown, b: unknown) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

/** Computes sparse patches without mutating inputs. Original IDs remain in untouched raw slots;
 * changed upload slots and their selections are withheld together as pending-upload. */
export function materializeVariants(input: { before: State; after: State; rows: readonly SystemVariantRow[]; ids: Partial<Record<ThemePlatform, SystemStoreIds>> }) {
  const patches: Partial<Record<ThemePlatform, Partial<Record<Column, MapValue>>>> = {};
  const touchedKeys: Partial<Record<ThemePlatform, string[]>> = {};
  const skipped: { platform: ThemePlatform; key: string; reason: string }[] = [];
  for (const platform of ["android", "ios"] as const) {
    const row = input.rows.find(r => r.platform === platform);
    const before = projectDraftToPlatform(composeRoleDraft(input.before.base, input.before.overrides[platform]), platform).draft;
    const after = projectDraftToPlatform(composeRoleDraft(input.after.base, input.after.overrides[platform]), platform).draft;
    const patch: Partial<Record<Column, MapValue>> = {};
    const touched: string[] = [];
    const update = (column: Column, sub: string | undefined, oldMap: MapValue, nextMap: MapValue) => {
      for (const key of new Set([...Object.keys(oldMap), ...Object.keys(nextMap)])) {
        if (equal(oldMap[key], nextMap[key])) continue;
        if (!row) { skipped.push({ platform, key, reason: "missing-variant" }); continue; }
        if (column === "upload_refs" || (column === "candidate_selections" && (!equal(before.remoteUploadRefs[key], after.remoteUploadRefs[key]) || !equal(before.uploads[key], after.uploads[key])))) {
          skipped.push({ platform, key, reason: "pending-upload" }); continue;
        }
        const root = patch[column] ?? { ...obj(row[column]) };
        const target = sub ? { ...obj(root[sub]) } : root;
        const value = nextMap[key];
        if (value === undefined) delete target[key]; else target[key] = value;
        if (sub) root[sub] = target;
        patch[column] = root;
        touched.push(sub ? `${column}.${sub}.${key}` : `${column}.${key}`);
      }
    };
    update("colors", undefined, before.colors, after.colors);
    update("candidate_selections", undefined, before.candidateSelections, after.candidateSelections);
    update("upload_refs", undefined, before.remoteUploadRefs, after.remoteUploadRefs);
    for (const key of new Set([...Object.keys(before.uploads), ...Object.keys(after.uploads)])) if (!equal(before.uploads[key], after.uploads[key]) && !skipped.some(s => s.platform === platform && s.key === key && s.reason === "pending-upload")) skipped.push({ platform, key, reason: "pending-upload" });
    update("bubble_edits", "geometry", before.bubbleGeometry, after.bubbleGeometry);
    update("bubble_edits", "flipX", before.bubbleFlipX, after.bubbleFlipX);
    update("bubble_edits", "bodyStyle", before.bubbleBodyStyle ?? {}, after.bubbleBodyStyle ?? {});
    update("bubble_edits", "designs", before.bubbleDesigns, after.bubbleDesigns);
    const oldRole = composeRoleDraft(input.before.base, input.before.overrides[platform]);
    const newRole = composeRoleDraft(input.after.base, input.after.overrides[platform]);
    if (!equal(oldRole.bubble.legacy, newRole.bubble.legacy)) skipped.push({ platform, key: "bubble.legacy", reason: "unsupported-legacy-edit" });
    if (!equal(oldRole.bubble.decorationSources, newRole.bubble.decorationSources)) skipped.push({ platform, key: "bubble.decorationSources", reason: "pending-upload" });
    if (Object.keys(patch).length) { patches[platform] = patch; touchedKeys[platform] = touched; }
  }
  return { patches, touchedKeys, skipped };
}
