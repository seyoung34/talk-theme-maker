import { composeRoleDraft, canon, isKindMismatchRole } from "@/lib/theme/role/systemStore/classify";
import type { RoleDraft } from "@/lib/theme/role/projection";
import { rolesVisibleOn, type CanonicalRole } from "@/lib/theme/role/registry";
import { aliasKeyToPlatformRole } from "@/lib/theme/role/aliases";
import type { ThemePlatform } from "@/lib/theme/types";

type State = { base: RoleDraft; overrides: Record<ThemePlatform, RoleDraft> };
type MapValue = Record<string, unknown>;
const platforms = ["android", "ios"] as const;
const maps = (draft: RoleDraft): MapValue[] => [draft.colors, draft.selections, draft.uploads, draft.remoteUploadRefs, draft.bubble.geometry, draft.bubble.flipX, draft.bubble.designs, draft.bubble.decorationSources, draft.bubble.legacy ?? {}] as MapValue[];
const equal = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (typeof File !== "undefined" && (a instanceof File || b instanceof File)) return false;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => equal(v, b[i]));
  if (a && b && typeof a === "object" && typeof b === "object") {
    const left = a as MapValue, right = b as MapValue;
    const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
    return [...keys].every(key => equal(left[key], right[key]));
  }
  return JSON.stringify(canon(a)) === JSON.stringify(canon(b));
};
const copy = (draft: RoleDraft): RoleDraft => ({ ...draft, colors: { ...draft.colors }, selections: { ...draft.selections }, uploads: { ...draft.uploads }, remoteUploadRefs: { ...draft.remoteUploadRefs }, bubble: { ...draft.bubble, geometry: { ...draft.bubble.geometry }, flipX: { ...draft.bubble.flipX }, designs: { ...draft.bubble.designs }, decorationSources: { ...draft.bubble.decorationSources }, legacy: { ...draft.bubble.legacy } } });

/** The required baseline is the merged editor draft fixed at open time. Compare edits
 * against it, and apply only those edits to the latest stored before state. */
export function applyEditToStored({ before, editorRoleDraft, editorBaseline, active, propagateRoles = [] }: { before: State; editorRoleDraft: RoleDraft; editorBaseline: RoleDraft; active: ThemePlatform; propagateRoles?: readonly string[] }) {
  const after: State = { base: copy(before.base), overrides: { android: copy(before.overrides.android), ios: copy(before.overrides.ios) } };
  const oldMaps = maps(editorBaseline);
  const newMaps = maps(editorRoleDraft);
  const storedActive = maps(composeRoleDraft(before.base, before.overrides[active]));
  const baseMaps = maps(after.base);
  const overrideMaps = maps(after.overrides[active]);
  const changed = new Set<string>();
  for (let i = 0; i < newMaps.length; i++) {
    for (const role of new Set([...Object.keys(oldMaps[i]), ...Object.keys(newMaps[i])])) {
      let value = newMaps[i][role];
      let previous = oldMaps[i][role];
      // A hydrated remote image has the same identity, not a new upload.
      if (i === 2) {
        const refs = [...((storedActive[3][role] as { id: string }[] | undefined) ?? []), ...((oldMaps[3][role] as { id: string }[] | undefined) ?? [])];
        const strip = (entries: unknown) => Array.isArray(entries) ? entries.filter((entry: { id: string }) => !refs.some(ref => ref.id === entry.id)) : entries;
        value = strip(value);
        previous = strip(previous);
        if (Array.isArray(previous) && previous.length === 0) previous = undefined;
        if (Array.isArray(value) && value.length === 0) value = undefined;
      }
      if (equal(previous, value)) continue;
      // A shared candidate selection can coexist with two different colors.
      const splitColor = platforms.some(p => Object.hasOwn(before.overrides[p].colors, role));
      const inBase = !(splitColor && i <= 1) && baseMaps.some(map => Object.hasOwn(map, role));
      const inOverrides = platforms.some(p => maps(after.overrides[p]).some(map => Object.hasOwn(map, role)));
      const sharedRole = platforms.every(p => rolesVisibleOn(p).has(aliasKeyToPlatformRole(role as CanonicalRole, p)));
      const propagate = propagateRoles.includes(role) && !isKindMismatchRole(role);
      const writeToBase = (inBase || (sharedRole && !inOverrides)) && !isKindMismatchRole(role);
      const targets = propagate ? [maps(after.overrides.android)[i], maps(after.overrides.ios)[i]] : [writeToBase ? baseMaps[i] : overrideMaps[i]];
      for (const target of targets) {
        if (value === undefined) delete target[role]; else target[role] = value;
      }
      if (propagate) delete baseMaps[i][role];
      changed.add(role);
    }
  }
  // Preserve optional shape where no legacy values exist.
  for (const [draft, original] of [[after.base, before.base], [after.overrides.android, before.overrides.android], [after.overrides.ios, before.overrides.ios]] as const) if (!original.bubble.legacy && !Object.keys(draft.bubble.legacy ?? {}).length) delete draft.bubble.legacy;
  const changes: { platform: ThemePlatform; role: string }[] = [];
  if (!equal(editorBaseline.bubble.bodyStyle, editorRoleDraft.bubble.bodyStyle)) {
    after.overrides[active].bubble.bodyStyle = editorRoleDraft.bubble.bodyStyle;
    changes.push({ platform: active, role: "bubble_me_1" }, { platform: active, role: "bubble_you_1" });
  }
  for (const platform of platforms) {
    const a = maps(composeRoleDraft(before.base, before.overrides[platform]));
    const b = maps(composeRoleDraft(after.base, after.overrides[platform]));
    for (const role of changed) if ((platform === active || rolesVisibleOn(platform).has(aliasKeyToPlatformRole(role as CanonicalRole, platform))) && a.some((map, i) => !equal(map[role], b[i][role]))) changes.push({ platform, role });
  }
  return { after, changes };
}
