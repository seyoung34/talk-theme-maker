import { composeRoleDraft, type SystemVariantRow } from "./classify";
import { projectDraftToPlatform, type RoleDraft } from "@/lib/theme/role/projection";
import { baseCandidateId } from "@/lib/theme/role/ownedId";
import type { RemoteUploadEntry } from "@/lib/theme/systemTemplates/types";
import type { ThemePlatform } from "@/lib/theme/types";
import { ownedUploadId, referenceGuard, refPaths, storagePart, variantPrefix } from "./uploadGuards";

type State = { base: RoleDraft; overrides: Record<ThemePlatform, RoleDraft> };
type Upload = { from: string | File; toPath: string; id: string; refDraft: RemoteUploadEntry; publishCatalog: boolean };
export type PendingUploadPlan = { platform: ThemePlatform; slot: string; uploads: Upload[]; refs: RemoteUploadEntry[]; selection: string | undefined };

/** Plans only. Apply each role's refs and selection together after all its uploads succeed. */
export function planPendingUploads(input: { after: State; skipped: readonly { platform: ThemePlatform; key: string; reason: string }[]; rows: readonly SystemVariantRow[]; active: ThemePlatform; revisionId: string }) {
  const plans: PendingUploadPlan[] = [];
  const rejected: { platform: ThemePlatform; key: string; reason: string }[] = [];
  const seen = new Set<string>();
  for (const pending of input.skipped) {
    if (pending.reason !== "pending-upload") continue;
    const { platform, key: slot } = pending;
    const unique = `${platform}:${slot}`;
    if (seen.has(unique)) continue;
    seen.add(unique);
    const reject = (reason: string) => rejected.push({ platform, key: slot, reason });
    const row = input.rows.find(r => r.platform === platform);
    const active = input.rows.find(r => r.platform === input.active);
    if (!row) { reject("missing-variant"); continue; }
    const rawRefs = row.upload_refs && typeof row.upload_refs === "object" ? row.upload_refs as Record<string, unknown> : {};
    const guard = referenceGuard(rawRefs, row.id, platform === input.active ? undefined : active?.id);
    if (guard) { reject(guard); continue; }
    const draft = projectDraftToPlatform(composeRoleDraft(input.after.base, input.after.overrides[platform]), platform).draft;
    if (slot === "bubble.decorationSources") { reject("unsupported-decoration-sources"); continue; }
    const files = draft.uploads[slot] ?? [];
    const remote = draft.remoteUploadRefs[slot] ?? [];
    const sources = [...remote.map(ref => ({ ref, file: files.find(f => f.id === ref.id) })), ...files.filter(f => !remote.some(ref => ref.id === f.id)).map(file => ({ ref: undefined, file }))];
    const refs: RemoteUploadEntry[] = [];
    const uploads: Upload[] = [];
    let error: string | undefined;
    for (const { ref, file } of sources) {
      const id = ownedUploadId(file?.id ?? ref!.id, platform, slot);
      if (!id) { error = "invalid-upload-id"; break; }
      // An unchanged ref already owned by this variant needs no copy or catalog publication.
      if (!file && ref && refPaths(ref).length > 0 && refPaths(ref).every(path => path.startsWith(variantPrefix(row.id)))) { refs.push({ ...ref, id }); continue; }
      if (!file && ref?.catalog && refPaths(ref).length === 0 && !ref.catalog.assetId.startsWith("tpl:")) { refs.push({ ...ref, id }); continue; }
      const from = file?.file ?? ref?.storagePath ?? ref?.catalogMetadata?.legacyStoragePath;
      if (!from) { error = "upload-source-unavailable"; break; }
      const name = file?.file?.name ?? ref?.fileName ?? "asset";
      const prefix = `${variantPrefix(row.id)}revisions/${storagePart(input.revisionId)}/${storagePart(slot)}/${storagePart(id)}`;
      const toPath = `${prefix}-${storagePart(name)}`;
      const refDraft: RemoteUploadEntry = { id, fileName: name, mimeType: file?.file?.type || ref?.mimeType || "application/octet-stream", size: file?.file?.size ?? ref?.size ?? 0, storagePath: toPath };
      const edit = file?.imageEdit ?? ref?.imageEdit;
      if (edit) {
        const original = file?.imageEdit?.originalFile ?? ref?.imageEdit?.originalStoragePath;
        if (!original) { error = "upload-source-unavailable"; break; }
        const originalPath = `${prefix}-original-${storagePart(edit.originalName)}`;
        refDraft.imageEdit = { originalName: edit.originalName, originalSize: edit.originalSize, originalStoragePath: originalPath, editedAt: edit.editedAt, state: edit.state, ...(edit.target ? { target: edit.target } : {}) };
        uploads.push({ from: original, toPath: originalPath, id, refDraft, publishCatalog: false });
      }
      uploads.push({ from, toPath, id, refDraft, publishCatalog: true });
      refs.push(refDraft);
    }
    const selection = draft.candidateSelections[slot];
    if (!error && selection && selection !== baseCandidateId(slot) && !refs.some(ref => ref.id === selection)) error = "unknown-candidate";
    if (error) { reject(error); continue; }
    plans.push({ platform, slot, uploads, refs, selection });
  }
  return { plans, rejected };
}
