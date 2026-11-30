import { canon, type SystemVariantRow } from "@/lib/theme/role/systemStore/classify";

/** SHA-256 over the JSON canonical form of exactly the five content fields. */
export async function computeVariantSig(row: SystemVariantRow): Promise<string> {
  const content = canon({ base_template_id: row.base_template_id ?? null, colors: row.colors ?? null,
    candidate_selections: row.candidate_selections ?? null, bubble_edits: row.bubble_edits ?? null, upload_refs: row.upload_refs ?? null });
  const bytes = new TextEncoder().encode(JSON.stringify(content));
  const hash = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
