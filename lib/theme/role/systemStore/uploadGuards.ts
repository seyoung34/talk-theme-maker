import { candidateIdToRoleKey, candidateIdToSlotId } from "@/lib/theme/role/projection";
import { isOwnCandidate } from "@/lib/theme/role/ownedId";
import { sanitizeStoragePathPart } from "@/lib/theme/remoteAssets";
import type { RemoteUploadEntry } from "@/lib/theme/systemTemplates/types";
import type { ThemePlatform } from "@/lib/theme/types";

export const storagePart = sanitizeStoragePathPart;
export const variantPrefix = (id: string) => `system-templates/${storagePart(id)}/`;
export const refPaths = (ref: RemoteUploadEntry) => [ref.storagePath, ref.catalogMetadata?.legacyStoragePath, ref.imageEdit?.originalStoragePath].filter((x): x is string => !!x);
export function ownedUploadId(id: string, platform: ThemePlatform, slot: string): string | undefined {
  const projected = candidateIdToSlotId(candidateIdToRoleKey(id), platform);
  return isOwnCandidate(slot, projected) ? projected : undefined;
}
export function referenceGuard(refs: Record<string, unknown>, ownerId: string, activeId?: string): "active-prefix-reference" | "foreign-prefix-reference" | undefined {
  const paths = Object.values(refs).flatMap(value => Array.isArray(value) ? value.flatMap(ref => refPaths(ref as RemoteUploadEntry)) : []);
  if (activeId && paths.some(path => path.startsWith(variantPrefix(activeId)))) return "active-prefix-reference";
  if (paths.some(path => !path.startsWith(variantPrefix(ownerId)))) return "foreign-prefix-reference";
}
