import type { EngineResultManifest } from "@/lib/theme/engineResult/manifest";
import type { ThemePlatform } from "@/lib/theme/types";

/** Materials are not rendered bubbles: only display resolved slot or integrated assets. */
export function aiGalleryImages(manifest: EngineResultManifest | undefined, stagedFileUrls: ReadonlyMap<string, string>, platform: ThemePlatform): Record<string, string> {
    const images: Record<string, string> = {};
    if (!manifest) return images;
    for (const slot of manifest.slots[platform]) {
      if (slot.status === "generated" || slot.status === "kit" || slot.status === "code-background") {
        const url = stagedFileUrls.get(slot.assetPath);
        if (url && !images[slot.role]) images[slot.role] = url;
      }
    }
    const bubbles = manifest.bubbles;
    if (bubbles.integrated?.bubbles) {
      for (const item of bubbles.integrated.bubbles) {
        const url = stagedFileUrls.get(item.path);
        if (url) images[item.role] ??= url;
      }
    }
    return images;
}
