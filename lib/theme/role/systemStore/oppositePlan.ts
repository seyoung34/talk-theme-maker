import { aliasKeyToPlatformRole } from "@/lib/theme/role/aliases";
import { candidateIdToRoleKey, candidateIdToSlotId, platformTranslationRules, projectDraftToPlatform, type RoleDraft } from "@/lib/theme/role/projection";
import { roleToSlot, type CanonicalRole } from "@/lib/theme/role/registry";
import { canon, isKindMismatchRole, type SystemVariantRow } from "@/lib/theme/role/systemStore/classify";
import { sameRemoteUnit } from "@/lib/theme/role/systemVariantMerge";
import { sanitizeStoragePathPart } from "@/lib/theme/remoteAssets";
import { baseCandidateId, isOwnCandidate } from "@/lib/theme/role/ownedId";
import type { RemoteUploadEntry } from "@/lib/theme/systemTemplates/types";
import type { ThemePlatform } from "@/lib/theme/types";

type Bucket = "colors" | "selections" | "image" | "flipX" | "designs" | "geometry";
type Column = "colors" | "candidate_selections" | "upload_refs" | "bubble_edits";
type ObjectMap = Record<string, unknown>;
type Upload = { role: CanonicalRole; from: string | File; toPath: string; refDraft: RemoteUploadEntry };
export type OppositePlan = {
  updates: Partial<Record<Column, ObjectMap>>;
  skipped: { role: string; reason: string }[];
  create?: (SystemVariantRow & { platform: ThemePlatform; preview_metadata: ObjectMap }) | null;
  uploads: Upload[];
  /** These roles' refs and selections must be committed only after all their uploads succeed. */
  pendingUploadRoles: CanonicalRole[];
};
export type OppositePlanInput = {
  /** The raw active row as loaded, before the editor's changes or active save. */
  active: SystemVariantRow;
  opposite: SystemVariantRow | null;
  current: RoleDraft;
  edited: readonly { role: CanonicalRole; bucket: Bucket }[];
  resolutions?: Partial<Record<CanonicalRole, "apply" | "keep">>;
  confirmCreate?: boolean;
  published?: boolean;
  /** Preallocated IDs make the plan deterministic and give uploads their final owner. */
  oppositeId: string;
  revisionId: string;
};

const obj = (v: unknown): ObjectMap => v && typeof v === "object" && !Array.isArray(v) ? v as ObjectMap : {};
const equal = (a: unknown, b: unknown) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const part = sanitizeStoragePathPart;
const pathPrefix = (id: string) => `system-templates/${part(id)}/`;
const paths = (ref: RemoteUploadEntry) => [ref.storagePath, ref.catalogMetadata?.legacyStoragePath, ref.imageEdit?.originalStoragePath].filter((x): x is string => !!x);

/** Pure plan only: the caller must upload before applying any pending role or inserting create. */
export function planOppositeWrite(input: OppositePlanInput): OppositePlan {
  const { active, opposite, current } = input;
  const platform: ThemePlatform = active.platform === "android" ? "ios" : "android";
  const plan: OppositePlan = { updates: {}, skipped: [], uploads: [], pendingUploadRoles: [] };
  const skip = (role: string, reason: string) => { if (!plan.skipped.some(x => x.role === role && x.reason === reason)) plan.skipped.push({ role, reason }); };
  if (!opposite && input.published && !input.confirmCreate) { skip("*", "confirm-create"); plan.create = null; return plan; }
  if (opposite && (opposite.id !== input.oppositeId || opposite.platform !== platform || opposite.bundle_id !== active.bundle_id || opposite.base_template_id !== active.base_template_id)) { skip("*", "variant-mismatch"); return plan; }
  const refs = obj(opposite?.upload_refs);
  if (Object.values(refs).some(value => Array.isArray(value) && value.some(ref => paths(ref as RemoteUploadEntry).some(path => path.startsWith(pathPrefix(active.id)))))) {
    skip("*", "active-prefix-reference"); return plan;
  }
  if (opposite && Object.values(refs).some(value => Array.isArray(value) && value.some(ref => paths(ref as RemoteUploadEntry).some(path => !path.startsWith(pathPrefix(opposite.id)))))) {
    skip("*", "foreign-prefix-reference"); return plan;
  }
  const target = projectDraftToPlatform(current, platform).draft;
  const activePlatform = active.platform as ThemePlatform;
  const edits = opposite ? input.edited : ([...new Set([...Object.keys(current.colors), ...Object.keys(current.selections), ...Object.keys(current.uploads), ...Object.keys(current.remoteUploadRefs), ...Object.keys(current.bubble.flipX)])] as CanonicalRole[]).flatMap(role => (["colors", "image", "flipX"] as Bucket[]).map(bucket => ({ role, bucket })));
  const working: Record<Column, ObjectMap> = { colors: { ...obj(opposite?.colors) }, candidate_selections: { ...obj(opposite?.candidate_selections) }, upload_refs: { ...refs }, bubble_edits: { ...obj(opposite?.bubble_edits) } };
  const changed = new Set<Column>();
  const seenImages = new Set<CanonicalRole>();
  const set = (column: Column, slot: string, value: unknown) => {
    if (equal(working[column][slot], value)) return;
    if (value === undefined) delete working[column][slot]; else working[column][slot] = value;
    changed.add(column);
  };
  for (const { role, bucket } of edits) {
    if (bucket === "designs" || bucket === "geometry" || isKindMismatchRole(role)) { skip(role, "skip-kind"); continue; }
    if (bucket === "colors" && platformTranslationRules.some(rule => rule.role === role && rule.kind !== "derived-at-export")) { skip(role, "skip-rule"); continue; }
    const slot = roleToSlot(aliasKeyToPlatformRole(role, platform), platform);
    const activeSlot = roleToSlot(aliasKeyToPlatformRole(role, activePlatform), activePlatform);
    if (!slot || !activeSlot) { skip(role, "no-slot"); continue; }
    if (bucket === "colors") {
      const before = obj(active.colors)[activeSlot.id], old = working.colors[slot.id], next = target.colors[slot.id];
      if (old !== undefined && !equal(old, before) && !equal(old, next)) { skip(role, "conflict"); continue; }
      set("colors", slot.id, next);
    } else if (bucket === "flipX") {
      const old = obj(working.bubble_edits.flipX)[slot.id], before = obj(obj(active.bubble_edits).flipX)[activeSlot.id], next = target.bubbleFlipX[slot.id];
      if (old !== undefined && !equal(old, before) && !equal(old, next)) { skip(role, "conflict"); continue; }
      if (!equal(old, next)) { const flip = { ...obj(working.bubble_edits.flipX) }; if (next === undefined) delete flip[slot.id]; else flip[slot.id] = next; working.bubble_edits.flipX = flip; changed.add("bubble_edits"); }
    } else if (bucket === "image" || bucket === "selections") {
      // Image and selection are inseparable; do not plan the same role twice.
      if (seenImages.has(role)) continue;
      seenImages.add(role);
      const old = working.upload_refs[slot.id] as RemoteUploadEntry[] | undefined;
      const before = obj(active.upload_refs)[activeSlot.id] as RemoteUploadEntry[] | undefined;
      const desired = target.remoteUploadRefs[slot.id] ?? [];
      const files = target.uploads[slot.id] ?? [];
      if (old?.length && !(before?.length && sameRemoteUnit(old, before)) && !(desired.length && sameRemoteUnit(old, desired))) { skip(role, "conflict"); continue; }
      const selection = target.candidateSelections[slot.id];
      if (!files.length && old?.length && desired.length && sameRemoteUnit(old, desired) && working.candidate_selections[slot.id] === selection) continue;
      const previousSelection = obj(active.candidate_selections)[activeSlot.id];
      const otherSelection = working.candidate_selections[slot.id];
      if (!old?.length && otherSelection !== undefined && candidateIdToRoleKey(String(otherSelection)) !== candidateIdToRoleKey(String(previousSelection)) && otherSelection !== selection) { skip(role, "conflict"); continue; }
      const sources = files.length ? files.map(file => ({ file, ref: desired.find(ref => ref.id === file.id) })) : desired.map(ref => ({ file: undefined, ref }));
      const newRefs: RemoteUploadEntry[] = [];
      const tasks: Upload[] = [];
      let unsafe = false;
      for (const source of sources) {
        const ref = source.ref;
        const id = candidateIdToSlotId(candidateIdToRoleKey(source.file?.id ?? ref!.id), platform);
        if (!isOwnCandidate(slot.id, id)) { unsafe = true; break; }
        const from = source.file?.file ?? ref?.storagePath ?? ref?.catalogMetadata?.legacyStoragePath;
        if (!from && ref?.catalog && !paths(ref).length && !ref.catalog.assetId.startsWith("tpl:")) { newRefs.push({ ...ref, id }); continue; }
        if (!from) { unsafe = true; break; }
        const name = source.file?.file?.name ?? ref?.fileName ?? "asset";
        const toPath = `${pathPrefix(input.oppositeId)}revisions/${part(input.revisionId)}/${part(slot.id)}/${part(id)}-${part(name)}`;
        const refDraft: RemoteUploadEntry = { id, fileName: name, mimeType: source.file?.file?.type || ref?.mimeType || "application/octet-stream", size: source.file?.file?.size ?? ref?.size ?? 0, storagePath: toPath };
        const edit = source.file?.imageEdit ?? ref?.imageEdit;
        if (edit) {
          const original = source.file?.imageEdit?.originalFile ?? ref?.imageEdit?.originalStoragePath;
          if (!original) { unsafe = true; break; }
          const originalPath = `${pathPrefix(input.oppositeId)}revisions/${part(input.revisionId)}/${part(slot.id)}/${part(id)}-original-${part(edit.originalName)}`;
          refDraft.imageEdit = { originalName: edit.originalName, originalSize: edit.originalSize, originalStoragePath: originalPath, editedAt: edit.editedAt, state: edit.state, ...(edit.target ? { target: edit.target } : {}) };
          tasks.push({ role, from: original, toPath: originalPath, refDraft });
        }
        tasks.push({ role, from, toPath, refDraft }); newRefs.push(refDraft);
      }
      if (unsafe) { skip(role, "upload-source-unavailable"); continue; }
      if (selection && selection !== baseCandidateId(slot.id) && !newRefs.some(ref => ref.id === selection)) { skip(role, "unknown-candidate"); continue; }
      set("upload_refs", slot.id, newRefs.length ? newRefs : undefined);
      set("candidate_selections", slot.id, selection);
      if (tasks.length) { plan.uploads.push(...tasks); plan.pendingUploadRoles.push(role); }
    }
  }
  for (const column of changed) plan.updates[column] = working[column];
  if (!opposite) { plan.create = { id: input.oppositeId, bundle_id: active.bundle_id, platform, base_template_id: active.base_template_id, colors: working.colors, candidate_selections: working.candidate_selections, upload_refs: working.upload_refs, bubble_edits: working.bubble_edits, preview_metadata: {} }; plan.updates = {}; }
  return plan;
}
