import { expect, it } from "vitest";
import fixture from "@/lib/theme/engineResult/fixtures/fake-provider-result.json";
import type { EngineResultManifest } from "@/lib/theme/engineResult/manifest";
import { listAdminAssets } from "./aiResultAssets";

it("orders groups, merges identical bytes, and selects platform slots", async () => {
  const manifest = fixture as EngineResultManifest;
  const files = new Map(manifest.assets.map(asset => [asset.path, new Blob([asset.path])]));
  const android = await listAdminAssets(manifest, files, "android");
  const ios = await listAdminAssets(manifest, files, "ios");
  expect(android[0].group).toBe("캐릭터");
  expect(android[0].labels).toContain("상대 캐릭터");
  expect(android.some(tile => tile.ids.some(id => id.startsWith("ios-")))).toBe(false);
  expect(ios.some(tile => tile.ids.some(id => id.startsWith("android-")))).toBe(false);
  const lock = android.find(tile => tile.labels.some(label => label.includes("암호 표시 1 기본")));
  expect(lock?.labels.length).toBeGreaterThan(1);
});

const bubbleRoles = ["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"] as const;
const integratedResult = () => {
  const base = fixture as EngineResultManifest;
  const assets = bubbleRoles.map(role => ({ path: `integrated/${role}.png`, kind: "integrated" as const, mediaType: "image/png" as const, bytes: 1, sha256: role, width: 40, height: 30 }));
  const manifest: EngineResultManifest = { ...base, assets: [...base.assets, ...assets], bubbles: { ...base.bubbles, mode: "integrated", integrated: { assetPath: "integrated/sheet.png", bubbles: bubbleRoles.map(role => ({ role, path: `integrated/${role}.png`, geometryPath: `integrated/${role}.json` })) } } };
  return { manifest, files: new Map(manifest.assets.map(asset => [asset.path, new Blob([asset.path])])) };
};

it("shows assembled bubbles, and falls back to the integrated originals", async () => {
  const { manifest, files } = integratedResult();
  const bubbles = async (record?: Parameters<typeof listAdminAssets>[3]) =>
    (await listAdminAssets(manifest, files, "android", record)).filter(tile => tile.group === "말풍선");
  expect(await bubbles()).toHaveLength(0);
  expect((await bubbles({ uploads: {} } as never)).map(tile => tile.key)).toEqual([...bubbleRoles]);
  const file = new File(["assembled"], "bubble.png");
  const assembled = await bubbles({ uploads: { "android-bubble-me-1": [{ file }] } } as never);
  expect(assembled).toHaveLength(4);
  expect(assembled[0].blob).toBe(file);
});

it("keeps each normal and selected pair adjacent", async () => {
  const manifest = fixture as EngineResultManifest;
  const files = new Map(manifest.assets.map(asset => [asset.path, new Blob([asset.path])]));
  const tabs = (await listAdminAssets(manifest, files, "android")).filter(tile => tile.group === "탭 아이콘");
  for (let i = 0; i < tabs.length; i += 2) expect(tabs[i + 1].roles[0]).toBe(`${tabs[i].roles[0]}_focused`);
});
