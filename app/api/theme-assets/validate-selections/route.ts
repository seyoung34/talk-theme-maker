import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createEdgeRegistryStore } from "@/lib/theme/assetCatalog/edgeRegistryStore";
import { groupRolesByAssetId, readCatalogAssetAccess } from "@/lib/theme/assetCatalog/workerResolve";
import { isCatalogAssetAllowedForExport } from "@/lib/theme/assetCatalog/exportAccess";
import { getThemeSlots } from "@/lib/theme/templates";

export async function POST(request: Request) {
  const invalid = () => NextResponse.json({ error: "invalid_request" }, { status: 400 });
  let body;
  try {
    body = await request.json();
  } catch {
    return invalid();
  }
  if (!body || typeof body !== "object" || !Array.isArray(body.items) || body.items.length > 500 || !["android", "ios"].includes(body.platform)) return invalid();
  const slots = getThemeSlots(body.platform);
  const items: { slotId: string; assetId: string }[] = body.items;
  if (items.some((item) => !item || typeof item !== "object" || typeof item.slotId !== "string" || !slots.some((slot) => slot.id === item.slotId) || typeof item.assetId !== "string" || !/^(admin:|tpl:).{1,200}$/.test(item.assetId))) return invalid();
  const client = await createClient();
  const { data } = await client.auth.getUser();
  const store = createEdgeRegistryStore();
  // export와 동일하게 tpl: 접두를 뗀 uploadEntryIds로 사용자별 템플릿 멤버십을 읽는다.
  const access = await readCatalogAssetAccess(store, items.map((item) => ({ selection: { kind: "catalog" as const, assetId: item.assetId, revision: 1, variantKey: "canonical" } })), data.user?.id);
  const allowed = (item: typeof items[number]) => {
    const record = access.get(item.assetId);
    return Boolean(record && isCatalogAssetAllowedForExport({ access: record, platform: body.platform, resourceRole: slots.find((slot) => slot.id === item.slotId)!.role }));
  };
  const deniedAdminIds = items.filter((item) => item.assetId.startsWith("admin:") && !allowed(item)).map((item) => item.assetId);
  if (deniedAdminIds.length) {
    const records = await store.findTemplateAssetExportAccess({ uploadEntryIds: [], catalogAssetIds: deniedAdminIds, userId: data.user?.id });
    for (const [id, rolesByPlatform] of groupRolesByAssetId(records)) access.set(id, { kind: "template", rolesByPlatform });
  }
  return NextResponse.json({ denied: items.filter((item) => !allowed(item)) });
}
