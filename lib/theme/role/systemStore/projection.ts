import type { ThemeDraft } from "@/lib/theme/project/draft";
import { projectDraftToPlatform, type RoleDraft } from "@/lib/theme/role/projection";
import type { ThemePlatform } from "@/lib/theme/types";

/** Original IDs indexed by platform slot and ref position, independent of role ID translation. */
export type SystemStoreIds = {
  selections: Record<string, string>;
  remoteUploadRefs: Record<string, string[]>;
};

export function captureSystemStoreIds(view: ThemeDraft, projected: ThemeDraft): SystemStoreIds {
  return {
    selections: Object.fromEntries(Object.entries(view.candidateSelections).filter(([slot, id]) => id !== undefined && projected.candidateSelections[slot] !== undefined)) as Record<string, string>,
    remoteUploadRefs: Object.fromEntries(Object.entries(view.remoteUploadRefs).filter(([slot]) => projected.remoteUploadRefs[slot] !== undefined).map(([slot, refs]) => [slot, (refs ?? []).map((ref) => ref.id)])),
  };
}

export function projectSystemStoreDraft(draft: RoleDraft, platform: ThemePlatform, ids: SystemStoreIds): ThemeDraft {
  const view = projectDraftToPlatform(draft, platform).draft;
  for (const [slot, id] of Object.entries(ids.selections)) {
    if (view.candidateSelections[slot] === undefined) throw new Error(`System store selection metadata does not match ${slot}`);
    view.candidateSelections[slot] = id;
  }
  for (const [slot, originals] of Object.entries(ids.remoteUploadRefs)) {
    const refs = view.remoteUploadRefs[slot];
    if (!refs || refs.length !== originals.length) throw new Error(`System store ID metadata does not match ${slot}`);
    view.remoteUploadRefs[slot] = refs.map((ref, index) => ({ ...ref, id: originals[index] }));
  }
  return view;
}
