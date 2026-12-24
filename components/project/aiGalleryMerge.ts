import type { EngineResultManifest } from "@/lib/theme/engineResult/manifest";
import type { ThemePlatform } from "@/lib/theme/types";

/**
 * 같은 이미지를 쓰는 role 쌍은 갤러리에서 한 칸으로 보여 준다. 고정 병합이 아니라 매번 이미지 동일성으로 판단하므로,
 * 엔진이 서로 다른 그림을 만들기 시작하면 자동으로 두 칸이 된다.
 * `derived`: 같은 원본을 크기·크롭만 다르게 렌더하는 쌍이라 sha256이 달라도 픽셀 비교를 한다.
 */
export const GALLERY_MERGE_PAIRS = [
  { roles: ["main_background", "chat_background"], label: "메인/채팅 배경", derived: false },
  { roles: ["profile_image_1", "theme_icon"], label: "프로필/테마 아이콘", derived: true },
] as const;

export type GalleryItem = { role: string; mergedLabel?: string };

/** `roles` 순서를 지키며, 두 role이 모두 있고 같은 그림이면 앞 role 하나로 합친다. */
export function mergeGalleryItems(roles: readonly string[], isSame: (a: string, b: string) => boolean): GalleryItem[] {
  const merged = new Map<string, string>();
  const dropped = new Set<string>();
  for (const { roles: [first, second], label } of GALLERY_MERGE_PAIRS) {
    if (roles.includes(first) && roles.includes(second) && isSame(first, second)) {
      merged.set(first, label);
      dropped.add(second);
    }
  }
  return roles.filter((role) => !dropped.has(role)).map((role) => ({ role, mergedLabel: merged.get(role) }));
}

/** role → 매니페스트 에셋의 내용 식별자(sha256·바이트 수). */
export function galleryAssetHashes(manifest: EngineResultManifest | undefined, platform: ThemePlatform): Record<string, string> {
  const assets = new Map((manifest?.assets ?? []).map((asset) => [asset.path, `${asset.sha256}:${asset.bytes}`]));
  const hashes: Record<string, string> = {};
  for (const slot of manifest?.slots?.[platform] ?? []) {
    const hash = "assetPath" in slot ? assets.get(slot.assetPath) : undefined;
    if (hash) hashes[slot.role] ??= hash;
  }
  return hashes;
}
