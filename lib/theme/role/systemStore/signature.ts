import { canon, type SystemVariantRow } from "@/lib/theme/role/systemStore/classify";

/** SHA-256 over the JSON canonical form of exactly the five content fields. */
export async function computeVariantSig(row: SystemVariantRow): Promise<string> {
  const content = canon({ base_template_id: row.base_template_id ?? null, colors: row.colors ?? null,
    candidate_selections: row.candidate_selections ?? null, bubble_edits: row.bubble_edits ?? null, upload_refs: row.upload_refs ?? null });
  const bytes = new TextEncoder().encode(JSON.stringify(content));
  const hash = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function isRoleDraftFresh(bundle: { id: string; role_draft?: unknown; role_draft_schema?: number | null; role_draft_sigs?: unknown }, variants: readonly SystemVariantRow[]): Promise<boolean> {
  if (!bundle.role_draft || bundle.role_draft_schema !== 1 || !bundle.role_draft_sigs || typeof bundle.role_draft_sigs !== "object" || Array.isArray(bundle.role_draft_sigs)) return false;
  const sigs = bundle.role_draft_sigs as Record<string, unknown>;
  const rows = new Map<string, SystemVariantRow>();
  for (const row of variants) {
    if (row.bundle_id !== bundle.id || (row.platform !== "android" && row.platform !== "ios") || rows.has(row.platform)) return false;
    rows.set(row.platform, row);
  }
  if (!rows.size) return false;
  for (const platform of ["android", "ios"]) {
    const row = rows.get(platform);
    if (row ? sigs[platform] !== await computeVariantSig(row) : sigs[platform] !== null) return false;
  }
  return true;
}
