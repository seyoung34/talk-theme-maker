import { expect, it } from "vitest";
import type { EngineResultManifest } from "@/lib/theme/engineResult/manifest";
import { aiGalleryImages } from "./aiGalleryImages";
it("never substitutes character materials for first or grouped bubbles", () => {
 const manifest = { slots: { ios: [], android: [] }, bubbles: { characterPath: "character.png", partnerPath: "partner.png" } } as unknown as EngineResultManifest;
 expect(aiGalleryImages(manifest, new Map([["character.png", "character-url"], ["partner.png", "partner-url"]]), "ios")).toEqual({});
});
it("keeps grouped bubble assets distinct and selects the active platform", () => {
 const slots = (prefix: string) => ["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"].map(role => ({ role, status: "generated", assetPath: `${prefix}-${role}` }));
 const manifest = { slots: { ios: slots("ios"), android: slots("android") }, bubbles: {} } as unknown as EngineResultManifest;
 const urls = new Map([...slots("ios"), ...slots("android")].map(slot => [slot.assetPath, `url-${slot.assetPath}`]));
 expect(aiGalleryImages(manifest, urls, "android")).toEqual(Object.fromEntries(slots("android").map(slot => [slot.role, `url-${slot.assetPath}`])));
});
