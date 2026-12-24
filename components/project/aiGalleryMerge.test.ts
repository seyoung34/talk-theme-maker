import { expect, it } from "vitest";
import type { EngineResultManifest } from "@/lib/theme/engineResult/manifest";
import { isSameArtwork, type ArtworkPixels } from "./aiArtworkIdentity";
import { galleryAssetHashes, mergeGalleryItems } from "./aiGalleryMerge";

const ROLES = ["main_background", "chat_background", "profile_image_1", "theme_icon", "passcode_background"];

it("merges each pair into one item when the images are the same", () => {
  expect(mergeGalleryItems(ROLES, () => true)).toEqual([
    { role: "main_background", mergedLabel: "메인/채팅 배경" },
    { role: "profile_image_1", mergedLabel: "프로필/테마 아이콘" },
    { role: "passcode_background", mergedLabel: undefined },
  ]);
});

it("splits a pair again when its images differ", () => {
  expect(mergeGalleryItems(ROLES, () => false).map((item) => item.role)).toEqual(ROLES);
  expect(mergeGalleryItems(ROLES, (a) => a === "main_background").map((item) => item.role))
    .toEqual(["main_background", "profile_image_1", "theme_icon", "passcode_background"]);
});

it("identifies assets by content hash, not by path", () => {
  const asset = (path: string, sha256: string) => ({ path, sha256, bytes: 1 });
  const slot = (role: string, assetPath: string) => ({ role, assetPath });
  const manifest = {
    assets: [asset("a.png", "x"), asset("b.png", "x"), asset("c.png", "y")],
    slots: { ios: [slot("main_background", "a.png"), slot("chat_background", "b.png"), slot("theme_icon", "c.png")], android: [] },
  } as unknown as EngineResultManifest;
  const hashes = galleryAssetHashes(manifest, "ios");
  expect(hashes.main_background).toBe(hashes.chat_background);
  expect(hashes.theme_icon).not.toBe(hashes.main_background);
});

/** 흰 바탕에 원 또는 가로 막대를 그린 타일. */
function tile(size: number, fit: number, shape: "circle" | "cross"): ArtworkPixels {
  const data = new Uint8ClampedArray(size * size * 4).fill(255);
  const radius = (size * fit) / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - size / 2, dy = y + 0.5 - size / 2;
      const inside = shape === "circle"
        ? Math.hypot(dx, dy) <= radius
        : Math.max(Math.abs(dx), Math.abs(dy)) <= radius && Math.min(Math.abs(dx), Math.abs(dy)) <= radius / 5;
      if (inside) data.set([60, 40, 30, 255], (y * size + x) * 4);
    }
  }
  return { data, width: size, height: size };
}

it("treats the same art at another size and crop ratio as one image", () => {
  expect(isSameArtwork(tile(96, 0.6, "circle"), tile(96, 0.8, "circle"))).toBe(true);
});

it("keeps different art and blank tiles apart", () => {
  expect(isSameArtwork(tile(96, 0.8, "circle"), tile(96, 0.8, "cross"))).toBe(false);
  expect(isSameArtwork(tile(96, 0, "circle"), tile(96, 0, "circle"))).toBe(false);
});
