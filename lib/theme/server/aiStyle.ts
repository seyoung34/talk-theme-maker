import { createAdminClient } from "@/lib/supabase/server";
import { serializeStyle } from "@/lib/admin/aiStyles";

export type PublicStyleResult = { ok: true; style: string } | { ok: false; status: 400 | 503; error: string };

/**
 * Reads the published wording of a style for one engine request. Not cached, so publish and rollback apply to the next job.
 * The result is secret: send it to the engine only, and never log the database error (its details may quote the row).
 */
export async function loadPublicStyle(id: string): Promise<PublicStyleResult> {
  const unavailable = { ok: false, status: 503, error: "그림체 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요." } as const;
  try {
    const admin = createAdminClient();
    const card = await admin.from("ai_prompt_templates").select("style_version").eq("style_template_id", id).eq("is_public", true).maybeSingle();
    if (card.error) return unavailable;
    const version = (card.data as { style_version: number | null } | null)?.style_version;
    if (!version) return { ok: false, status: 400, error: "지금은 쓸 수 없는 그림체예요." };
    const row = await admin.from("ai_style_versions").select("definition").eq("style_id", id).eq("version", version).maybeSingle();
    const definition = (row.data as { definition: unknown } | null)?.definition;
    if (row.error || !definition || typeof definition !== "object") return unavailable;
    return { ok: true, style: serializeStyle(id, version, definition) };
  } catch { return unavailable; }
}

/** Removes `artStyleKo` at any depth: older engines put the hidden fixed sentence in it word for word. */
export function withoutArtStyle<T>(value: T): T {
  if (Array.isArray(value)) return value.map(withoutArtStyle) as T;
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== "artStyleKo").map(([key, item]) => [key, withoutArtStyle(item)])) as T;
}
