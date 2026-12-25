// @vitest-environment happy-dom
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AI_ASSET_CACHE_LIMITS, clearAiAssetCache, openAiAssetCache } from "./assetCache";
import { downloadAiJobResult, loadFixtureEngineResult } from "./client";
import fixture from "./fixtures/fake-provider-result.json";

const session = vi.hoisted(() => ({ userId: "user-a" as string | undefined }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: { getSession: async () => ({ data: { session: session.userId ? { user: { id: session.userId } } : null } }) } }) }));

const limits = { ...AI_ASSET_CACHE_LIMITS };
beforeEach(() => { vi.stubGlobal("indexedDB", new IDBFactory()); session.userId = "user-a"; });
afterEach(() => { Object.assign(AI_ASSET_CACHE_LIMITS, limits); vi.unstubAllGlobals(); });

/** 캐시에 넣으려면 응답 크기가 매니페스트의 `bytes`와 같아야 한다. */
function stubEngine() {
  const bytesByPath = new Map(fixture.assets.map(asset => [asset.path, asset.bytes]));
  const fileCalls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/manifest")) return Response.json(fixture);
    const path = decodeURIComponent(url.split("/files/")[1].split("?")[0]);
    fileCalls.push(path);
    return new Response(new Uint8Array(bytesByPath.get(path) ?? 1), { headers: { "Content-Type": "image/png" } });
  }));
  return fileCalls;
}
const settle = () => new Promise(resolve => setTimeout(resolve, 50));

describe("AI asset cache", () => {
  it("stores only hash keys and binary data after a signed download", async () => {
    const manifest = structuredClone(fixture);
    const signedUrl = "https://storage.googleapis.com/bucket/asset?signature=secret";
    Object.assign(manifest.assets[0], { signedUrl, signedUrlExpiresAt: new Date(Date.now() + 600_000).toISOString() });
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/manifest")) return Response.json(manifest);
      const asset = url === signedUrl ? manifest.assets[0] : manifest.assets.find(a => url.includes(a.path));
      return new Response(new Uint8Array(asset?.bytes ?? 1));
    }));
    await downloadAiJobResult("job");
    await settle();
    const db = await new Promise<IDBDatabase>(resolve => {
      const request = indexedDB.open("talktheme-ai-assets", 1);
      request.onsuccess = () => resolve(request.result);
    });
    for (const store of ["data", "meta"]) {
      const rows = await new Promise<unknown[]>(resolve => {
        const request = db.transaction(store).objectStore(store).getAll();
        request.onsuccess = () => resolve(request.result);
      });
      expect(rows.length).toBeGreaterThan(0);
      expect(JSON.stringify(rows)).not.toContain("signedUrl");
      expect(JSON.stringify(rows)).not.toContain("signature=secret");
      const keys = await new Promise<IDBValidKey[]>(resolve => {
        const request = db.transaction(store).objectStore(store).getAllKeys();
        request.onsuccess = () => resolve(request.result);
      });
      expect(keys.every(key => /^user-a:[a-f0-9]{64}$/.test(String(key)))).toBe(true);
    }
    db.close();
  });

  it("restores every file on reopen without a file request", async () => {
    const fileCalls = stubEngine();
    const first = await downloadAiJobResult("job");
    expect(fileCalls.length).toBeGreaterThan(0);
    await settle();
    fileCalls.length = 0;
    const arrived = vi.fn();
    const second = await downloadAiJobResult("job", { onFile: arrived });
    expect(fileCalls).toEqual([]);
    expect([...second.files.keys()].sort()).toEqual([...first.files.keys()].sort());
    expect(arrived).toHaveBeenCalled();
  });

  it("never shares entries between accounts and ignores the cache when signed out", async () => {
    await (await openAiAssetCache())!.put("sha", new Blob(["a"], { type: "image/png" }));
    session.userId = "user-b";
    expect(await (await openAiAssetCache())!.get("sha")).toBeUndefined();
    session.userId = undefined;
    expect(await openAiAssetCache()).toBeUndefined();
    session.userId = "user-a";
    const blob = await (await openAiAssetCache())!.get("sha");
    expect(blob?.type).toBe("image/png");
    expect(await blob!.text()).toBe("a");
  });

  it("clears on sign-out and drops writes that started before it", async () => {
    const cache = (await openAiAssetCache())!;
    await cache.put("sha", new Blob(["a"]));
    await clearAiAssetCache();
    await cache.put("late", new Blob(["b"]));
    const next = (await openAiAssetCache())!;
    expect(await next.get("sha")).toBeUndefined();
    expect(await next.get("late")).toBeUndefined();
  });

  it("invalidates an open handle when another tab signs out", async () => {
    const cache = (await openAiAssetCache())!;
    await cache.put("sha", new Blob(["a"]));
    vi.resetModules();
    const otherTab = await import("./assetCache");
    await otherTab.clearAiAssetCache();
    // 같은 계정으로 다시 로그인한 탭이 새로 채워도 예전 핸들은 읽지 못한다.
    await (await otherTab.openAiAssetCache())!.put("sha", new Blob(["new"]));
    expect(await cache.get("sha")).toBeUndefined();
    await cache.put("late", new Blob(["b"]));
    expect(await (await otherTab.openAiAssetCache())!.get("late")).toBeUndefined();
  });

  it("invalidates an open handle when the signed-in account changes", async () => {
    const cache = (await openAiAssetCache())!;
    await cache.put("sha", new Blob(["a"]));
    session.userId = "user-b";
    expect(await cache.get("sha")).toBeUndefined();
    await cache.put("late", new Blob(["b"]));
    session.userId = "user-a";
    expect(await (await openAiAssetCache())!.get("late")).toBeUndefined();
  });

  it("evicts the least recently used entries over the count limit", async () => {
    AI_ASSET_CACHE_LIMITS.entries = 2;
    const cache = (await openAiAssetCache())!;
    await cache.put("one", new Blob(["1"]));
    await cache.put("two", new Blob(["2"]));
    await cache.get("one");
    await cache.put("three", new Blob(["3"]));
    expect(await cache.get("two")).toBeUndefined();
    expect(await cache.get("one")).toBeTruthy();
    expect(await cache.get("three")).toBeTruthy();
  });

  it("stays under the byte limit and skips a file larger than it", async () => {
    AI_ASSET_CACHE_LIMITS.bytes = 8;
    const cache = (await openAiAssetCache())!;
    await cache.put("one", new Blob(["12345"]));
    await cache.put("two", new Blob(["12345"]));
    await cache.put("huge", new Blob(["123456789"]));
    expect(await cache.get("one")).toBeUndefined();
    expect(await cache.get("two")).toBeTruthy();
    expect(await cache.get("huge")).toBeUndefined();
  });

  it("falls back silently without IndexedDB or when it refuses to open", async () => {
    vi.stubGlobal("indexedDB", undefined);
    expect(await openAiAssetCache()).toBeUndefined();
    await expect(clearAiAssetCache()).resolves.toBeUndefined();
    vi.stubGlobal("indexedDB", { open: () => { throw new Error("private mode"); } });
    const cache = (await openAiAssetCache())!;
    await expect(cache.put("sha", new Blob(["a"]))).resolves.toBeUndefined();
    expect(await cache.get("sha")).toBeUndefined();
    const fileCalls = stubEngine();
    const result = await downloadAiJobResult("job");
    expect(fileCalls.length).toBeGreaterThan(0);
    expect(result.files.size).toBeGreaterThanOrEqual(loadFixtureEngineResult().files.size);
  });
});

describe("downloadAiJobResult progressive delivery", () => {
  it.each(["ios", "android"] as const)("fetches the %s gallery files first and reports each arrival", async platform => {
    vi.stubGlobal("indexedDB", undefined);
    const fileCalls = stubEngine();
    const arrivals: string[] = [];
    await downloadAiJobResult("job", { priorityPlatform: platform, onFile: ({ paths }) => arrivals.push(...paths) });
    const other = platform === "ios" ? "android" : "ios";
    const paths = (name: "ios" | "android") => fixture.slots[name].flatMap(slot => "assetPath" in slot && slot.assetPath ? [slot.assetPath] : []);
    const shaOf = new Map(fixture.assets.map(asset => [asset.path, asset.sha256]));
    const currentShas = new Set(paths(platform).map(path => shaOf.get(path)));
    const otherOnly = paths(other).filter(path => !currentShas.has(shaOf.get(path)));
    const icons = fixture.slots[platform].filter(slot => slot.role.startsWith("tab_icon_") && "assetPath" in slot).map(slot => shaOf.get((slot as { assetPath: string }).assetPath));
    const order = fileCalls.map(path => shaOf.get(path));
    const lastGallery = Math.max(...icons.map(sha => order.indexOf(sha)));
    const firstOther = Math.min(...otherOnly.map(path => order.indexOf(shaOf.get(path))).filter(index => index >= 0), order.length);
    expect(icons.length).toBeGreaterThan(0);
    expect(lastGallery).toBeLessThan(firstOther);
    expect(new Set(arrivals).size).toBe(arrivals.length);
    expect(arrivals.length).toBeGreaterThanOrEqual(fileCalls.length);
  });

  it("requests no file when the gate rejects", async () => {
    vi.stubGlobal("indexedDB", undefined);
    const fileCalls = stubEngine();
    await expect(downloadAiJobResult("job", { beforeFiles: async () => { throw new Error("declined"); } })).rejects.toThrow("declined");
    expect(fileCalls).toEqual([]);
  });
});
