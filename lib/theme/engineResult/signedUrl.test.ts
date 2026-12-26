import { afterEach, expect, it, vi } from "vitest";
import { downloadAiJobResult } from "./client";
import fixture from "./fixtures/fake-provider-result.json";

const cache = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));
vi.mock("./assetCache", () => ({ openAiAssetCache: async () => cache }));
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });
const signedUrl = "https://storage.googleapis.com/bucket/asset?X-Goog-Signature=secret";

function setup(url: unknown = signedUrl, expiry = new Date(Date.now() + 600_000).toISOString(), failure?: number | Error) {
  const manifest = structuredClone(fixture);
  Object.assign(manifest.assets[0], { signedUrl: url, signedUrlExpiresAt: expiry });
  const fetcher = vi.fn(async (input: RequestInfo | URL) => {
    const path = String(input);
    if (path.includes("/manifest")) return Response.json(manifest);
    if (path === signedUrl && failure instanceof Error) throw failure;
    if (path === signedUrl && typeof failure === "number") return new Response(null, { status: failure });
    const asset = path === signedUrl ? manifest.assets[0] : manifest.assets.find(a => path.includes(a.path.split("/").map(encodeURIComponent).join("/")));
    return new Response(new Uint8Array(asset?.bytes ?? 1));
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

it("downloads directly without credentials and exposes only clean manifests and hash/blob cache entries", async () => {
  const fetcher = setup();
  const onFile = vi.fn();
  const result = await downloadAiJobResult("job", { onFile });
  expect(fetcher).toHaveBeenCalledWith(signedUrl, expect.objectContaining({ mode: "cors", credentials: "omit" }));
  expect(fetcher.mock.calls.filter(([url]) => String(url).includes(`/files/${fixture.assets[0].path}`))).toHaveLength(0);
  expect(JSON.stringify(result.manifest)).not.toContain("signedUrl");
  expect(JSON.stringify(onFile.mock.calls)).not.toContain("signedUrl");
  for (const [key, blob] of cache.put.mock.calls) {
    expect(key).toMatch(/^[a-f0-9]{64}$/);
    expect(blob).toBeInstanceOf(Blob);
  }
});

it.each([
  [signedUrl, new Date(0).toISOString()],
  [signedUrl, new Date(Date.now() + 5_000).toISOString()],
  [signedUrl, "invalid"],
  [null, undefined],
  ["https://evil.example/asset", undefined],
  ["https://storage.googleapis.com.evil.example/asset", undefined],
  ["http://storage.googleapis.com/asset", undefined],
  ["invalid", undefined],
])("uses the proxy for unusable capability %s", async (url, expiry) => {
  const fetcher = setup(url, expiry);
  await downloadAiJobResult("job");
  expect(fetcher.mock.calls.every(([input]) => String(input).startsWith("/api/ai/jobs/"))).toBe(true);
});

it.each([403, 404, 500, new TypeError("CORS"), new TypeError("network")])("falls back once after %s", async failure => {
  const fetcher = setup(signedUrl, undefined, failure);
  await downloadAiJobResult("job");
  expect(fetcher.mock.calls.filter(([url]) => url === signedUrl)).toHaveLength(1);
  expect(fetcher.mock.calls.filter(([url]) => String(url).includes(`/files/${fixture.assets[0].path}`))).toHaveLength(1);
});

it("gallery previews skip valid signed URLs and use the same-origin file route", async () => {
  const fetcher = setup();
  await downloadAiJobResult("job", { proxyOnly: true });
  expect(fetcher.mock.calls.every(([input]) => String(input).startsWith("/api/ai/jobs/"))).toBe(true);
  expect(fetcher.mock.calls.some(([input]) => String(input).includes(`/files/${fixture.assets[0].path}`))).toBe(true);
});

it("skips all file requests on a hash cache hit", async () => {
  const fetcher = setup();
  cache.get.mockResolvedValueOnce(new Blob(["cached"]));
  cache.get.mockImplementation(async () => new Blob(["cached"]));
  await downloadAiJobResult("job");
  expect(fetcher).toHaveBeenCalledTimes(1); // Ownership-checked manifest still loads.
  cache.get.mockReset();
});
