import { describe, expect, it, vi } from "vitest";
import type { createClient } from "@/lib/supabase/client";
import type { PlannedUpload } from "@/lib/theme/systemTemplates/saveRoleAuthority";

const publish = vi.hoisted(() => vi.fn(async () => ({ status: "skipped" })));
vi.mock("@/lib/theme/assetCatalog/shadowPublishClient", () => ({ shadowPublishThemeAsset: publish }));

describe("role authority storage session", () => {
  it("removes obsolete paths only under the owning variant", async () => {
    const { removeObsoleteSystemTemplateStorage } = await import("@/lib/theme/systemTemplates/supabaseRepository");
    const removed: string[] = [];
    const client = { storage: { from: () => ({ remove: async (paths: string[]) => { removed.push(...paths); return { error: null }; } }) } } as unknown as ReturnType<typeof createClient>;
    const ref = (storagePath: string) => ({ id: storagePath, storagePath, fileName: "x", mimeType: "image/png", size: 1 });
    await removeObsoleteSystemTemplateStorage(client, "android", { uploadRefs: { slot: [ref("system-templates/android/old"), ref("system-templates/ios/old")] }, previewMetadata: {} }, {}, {});
    expect(removed).toEqual(["system-templates/android/old"]);
  });
  it("publishes uploads for each variant and discards only tracked paths", async () => {
    const { createRoleAuthorityStorageSession } = await import("@/lib/theme/systemTemplates/supabaseRepository");
    const removed: string[] = [];
    const client = { storage: { from: () => ({ upload: async () => ({ error: null }), remove: async (paths: string[]) => { removed.push(...paths); return { error: null }; } }) } } as unknown as ReturnType<typeof createClient>;
    for (const variant of ["android", "ios"]) {
      const path = `system-templates/${variant}/revisions/one/asset.png`;
      const file = new File(["png"], "asset.png", { type: "image/png" });
      const plan: PlannedUpload = { from: file, toPath: path, id: `${variant}:upload:1`, refDraft: { id: `${variant}:upload:1`, fileName: file.name, mimeType: file.type, size: file.size, storagePath: path }, publishCatalog: true };
      const session = createRoleAuthorityStorageSession(client, variant, "one");
      await session.uploadPlanned([plan]);
      await session.discard();
    }
    expect(publish).toHaveBeenCalledTimes(2);
    expect(removed).toEqual(["system-templates/android/revisions/one/asset.png", "system-templates/ios/revisions/one/asset.png"]);
  });
});
