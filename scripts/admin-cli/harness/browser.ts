import { createClient } from "@/lib/supabase/client";
import {
  saveAdminAssetCandidate,
  type AdminAssetCandidateInput,
} from "@/lib/theme/adminAssets";
import {
  shadowPublishThemeAsset,
  type ShadowPublishOutcome,
} from "@/lib/theme/assetCatalog/shadowPublishClient";
import { themeAssetsBucketName } from "@/lib/theme/remoteAssets";

const db = createClient();
export async function logout() {
  await db.auth.signOut({ scope: "local" });
}
export async function login(credentials: { email: string; password: string }) {
  const { data, error } = await db.auth.signInWithPassword(credentials);
  if (error || !data.user.email) throw Error();
  // The SSR browser client writes cookies into the disposable context.
  const session = await (
    await fetch("/api/session", { cache: "no-store", redirect: "error" })
  ).json();
  if (session.user?.email !== data.user.email) throw Error();
  return { email: data.user.email, admin: session.isAdmin === true };
}
export async function list(kind?: string) {
  const rows = [];
  for (let offset = 0; ; offset += 100) {
    let query = db
      .from("admin_assets")
      .select("id,title,asset_kind,slot_role,platform,enabled,asset_object_id")
      .order("id")
      .range(offset, offset + 99);
    if (kind) query = query.eq("asset_kind", kind);
    const { data, error } = await query;
    if (error) throw Error();
    rows.push(...data);
    if (data.length < 100) return rows;
  }
}
export async function readVisibility(id: string) {
  const { data, error } = await db.from("admin_assets")
    .select("id,title,enabled").eq("id", id).maybeSingle();
  if (error) throw Error();
  return data;
}
export async function writeVisibility({ id, enabled }: { id: string; enabled: boolean }) {
  const { data, error } = await db.from("admin_assets")
    .update({ enabled }).eq("id", id).eq("enabled", !enabled).select("enabled").single();
  if (error || data.enabled !== enabled) throw Error();
}
export async function read(id: string) {
  const { data: row, error } = await db
    .from("admin_assets")
    .select(
      `
 id,slot_role,platform,asset_kind,analysis,bubble_adjustment,title,note,tags,file_name,mime_type,storage_path,asset_object_id,enabled,updated_at,
 admin_asset_targets(asset_id,platform,slot_role,target_kind,priority,enabled),
 admin_asset_bubble_specs(asset_id,android_markers,ios_insets,ios_stretch,geometry),
 admin_asset_variants(id),admin_asset_bubble_designs!admin_asset_bubble_designs_asset_id_fkey(asset_id)
 `,
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw Error();
  if (!row) return null;
  const { data: file } = await db.storage
    .from(themeAssetsBucketName)
    .download(row.storage_path);
  if (!file) throw Error();
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  return { row, base64 };
}
function report(outcome: ShadowPublishOutcome) {
  return {
    status: outcome.status,
    reason: "reason" in outcome ? outcome.reason : undefined,
    previewsSkipped: "previewsSkipped" in outcome && outcome.previewsSkipped,
  };
}
export async function write({
  id,
  input,
  base64,
  fileName,
}: {
  id: string;
  input?: Omit<AdminAssetCandidateInput, "blob">;
  base64: string;
  fileName: string;
}) {
  const blob = new File(
    [Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))],
    fileName,
    { type: "image/png" },
  );
  if (!input)
    return report(
      await shadowPublishThemeAsset({
        kind: "admin",
        sourceId: id,
        variantKey: "canonical",
        canonical: blob,
      }),
    );
  let publication: Promise<ShadowPublishOutcome> | undefined;
  try {
    await saveAdminAssetCandidate({ ...input, blob }, (_, result) => {
      publication = result;
    });
  } catch {
    if (!publication) throw Error();
    return { ...report(await publication), postCommitError: true };
  }
  if (!publication) throw Error();
  return report(await publication);
}
export * from "./templates";
export { planPatch, commitPatch } from "./patch";
