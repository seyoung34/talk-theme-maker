import type { PreviewRecord } from "@/components/template/userTemplateVisual";
import type { EngineResultManifest } from "@/lib/theme/engineResult/manifest";
import type { ThemePlatform } from "@/lib/theme/types";

export const assetGroups = ["캐릭터", "배경", "말풍선", "프로필·앱 아이콘", "탭 아이콘", "잠금화면"] as const;
type Group = (typeof assetGroups)[number];
export type AssetTile = { key: string; blob: Blob; labels: string[]; roles: string[]; ids: string[]; width?: number; height?: number; group: Group; order: string };

export async function listAdminAssets(manifest: EngineResultManifest, files: ReadonlyMap<string, Blob>, platform: ThemePlatform, record?: PreviewRecord): Promise<AssetTile[]> {
  const tiles = new Map<string, AssetTile>();
  const add = (key: string, blob: Blob, label: string, role: string, id: string, group: Group, order: string, width?: number, height?: number) => {
    const tile = tiles.get(key);
    if (tile) { tile.labels.push(label); tile.roles.push(role); tile.ids.push(id); return; }
    tiles.set(key, { key, blob, labels: [label], roles: [role], ids: [id], width, height, group, order });
  };
  for (const [path, label, role] of [[manifest.bubbles.characterPath, "캐릭터", "character"], [manifest.bubbles.partnerPath, "상대 캐릭터", "partner"]] as const) {
    const asset = manifest.assets.find(item => item.path === path);
    const blob = path && files.get(path);
    if (asset && blob && asset.mediaType !== "application/json") add(asset.sha256, blob, label, role, "—", "캐릭터", role, asset.width, asset.height);
  }
  for (const slot of manifest.slots[platform]) {
    if (slot.status === "bubble-material") {
      const file = record?.uploads[slot.slotId]?.[0]?.file;
      // 조립본이 없으면(조립 실패 등) 일체형은 엔진이 그린 그림을 그대로 보여 준다.
      const path = manifest.bubbles.integrated?.bubbles.find(item => item.role === slot.bubbleRole)?.path;
      const asset = manifest.assets.find(item => item.path === path);
      const original = path ? files.get(path) : undefined;
      if (!file && record && asset && original) add(asset.sha256, original, slot.label, slot.role, slot.slotId, "말풍선", slot.role, asset.width, asset.height);
      if (file) {
        const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
        const key = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
        add(key, file, slot.label, slot.role, slot.slotId, "말풍선", slot.role);
      }
      continue;
    }
    if (!("assetPath" in slot)) continue;
    const asset = manifest.assets.find(item => item.path === slot.assetPath);
    const blob = files.get(slot.assetPath);
    if (!asset || !blob || asset.mediaType === "application/json") continue;
    const group: Group = slot.section === "passcode" ? "잠금화면" : /tab_icon|^tab_/.test(slot.role) ? "탭 아이콘" : /profile|icon/.test(slot.role) ? "프로필·앱 아이콘" : /background/.test(slot.role) ? "배경" : /bubble/.test(slot.role) ? "말풍선" : "캐릭터";
    add(asset.sha256, blob, slot.label, slot.role, slot.slotId, group, slot.role.replace(/_focused|_checked|_selected/g, "~selected"), asset.width, asset.height);
  }
  return [...tiles.values()].sort((a, b) => assetGroups.indexOf(a.group) - assetGroups.indexOf(b.group) || a.order.localeCompare(b.order));
}
