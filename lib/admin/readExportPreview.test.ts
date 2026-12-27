import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { createStoredZipBytes } from "@/lib/theme/project/zip";
import { byteRange } from "./previewRange";
import { ExportPreviewCache } from "./exportPreviewCache";
import type { ExportRow } from "./exportHistory";
import { fetchExportPreview, readExportPreview } from "./readExportPreview";

const bytes = readFileSync("public/template-assets/basic/ios/chatroomBubbleSend01.png");
const css = new TextEncoder().encode("MainViewStyle-Primary\n{\n background-color: #112233;\n}");
it("reads CSS and scaled images from iOS packages", async () => {
  const archive = createStoredZipBytes([{ path: "Images/chatroomBubbleSend01@3x.png", bytes }, { path: "KakaoTalkTheme.css", bytes: css }]);
  const data = await readExportPreview(archive.slice().buffer, "ios");
  expect(data.colors["ios-main-background-color"]).toBe("#112233");
  expect(data.analysis.resources[0].role).toBe("bubble_me_1");
});
it("reads the iOS tab background after the exported section comment", async () => {
  const tabCss = new TextEncoder().encode("/* TabBar Style */\nTabBarStyle-Main\n{\n    background-color: #11223380;\n}");
  const archive = createStoredZipBytes([{ path: "KakaoTalkTheme.css", bytes: tabCss }]);
  const data = await readExportPreview(archive.slice().buffer, "ios");
  expect(data.colors["ios-tab-background-color"]).toBe("#80112233");
});
it("maps compiled APK drawables and avoids stripping the border twice", async () => {
  const archive = createStoredZipBytes([{ path: "res/drawable-xxhdpi-v4/theme_chatroom_bubble_me_01_image.9.png", bytes }]);
  const data = await readExportPreview(archive.slice().buffer, "android");
  expect(data.analysis.resources[0].role).toBe("bubble_me_1");
  expect(data.analysis.files[0].name).not.toContain(".9.");
});
it("rejects excessive counts and oversized entries before extraction", async () => {
  const archive = createStoredZipBytes([{ path: "KakaoTalkTheme.css", bytes: css }]).slice();
  const view = new DataView(archive.buffer);
  view.setUint16(archive.length - 12, 2049, true);
  await expect(readExportPreview(archive.buffer, "ios")).rejects.toThrow("invalid_zip");
  view.setUint16(archive.length - 12, 1, true);
  view.setUint32(view.getUint32(archive.length - 6, true) + 24, 0xffffffff, true);
  await expect(readExportPreview(archive.buffer, "ios")).rejects.toThrow("entry_limit");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("skips unrelated APK payloads and coalesces adjacent images", async () => {
  const archive = createStoredZipBytes([
    ...["01", "02"].map(n => ({ path: `res/drawable/theme_chatroom_bubble_me_${n}_image.9.png`, bytes })),
    ...Array.from({ length: 6 }, (_, i) => ({ path: "assets/" + i, bytes: new Uint8Array(8.5 * 1024 * 1024) })),
  ]);
  let transferred = 0;
  vi.stubGlobal("fetch", vi.fn(async (_, init) => {
    const { start, end } = byteRange(init.headers.Range, archive.length)!;
    transferred += end - start + 1;
    return new Response(archive.slice(start, end + 1), {
      status: 206, headers: { "Content-Range": `bytes ${start}-${end}/${archive.length}` },
    });
  }));
  const data = await fetchExportPreview("/", "android", new AbortController().signal);
  expect(data.analysis.files.length).toBe(2);
  expect(fetch).toHaveBeenCalledTimes(2);
  // tail 조회 + 말풍선 2장만 받는다. 무관한 8.5MB 항목을 하나라도 읽으면 훨씬 넘는다.
  expect(transferred).toBeLessThan(200000);
  expect(archive.length).toBeGreaterThan(51 * 1024 * 1024);
});

it("reuses a 200 response and opens a wrapped theme", async () => {
  const inner = createStoredZipBytes([{ path: "KakaoTalkTheme.css", bytes: css }]);
  const archive = createStoredZipBytes([{ path: "theme.ktheme", bytes: inner }]);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(archive.slice())));
  const data = await fetchExportPreview("/", "ios", new AbortController().signal);
  expect(data.colors["ios-main-background-color"]).toBe("#112233");
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("revokes only evicted URLs until page disposal", async () => {
  const cache = new ExportPreviewCache(2);
  const archive = createStoredZipBytes([{ path: "Images/chatroomBubbleSend01@3x.png", bytes }]);
  const revoke = vi.spyOn(URL, "revokeObjectURL");
  const loader = vi.fn(() => readExportPreview(archive.slice().buffer, "ios"));
  const load = (id: string) => cache.load({ id, platform: "ios" } as ExportRow, loader);
  await load("a");
  const second = await load("b");
  await load("a");
  await load("c");
  expect(loader).toHaveBeenCalledTimes(3);
  expect(revoke).toHaveBeenCalledExactlyOnceWith(second.analysis.files[0].previewUrl);
  cache.clear();
  expect(revoke).toHaveBeenCalledTimes(3);
});

it("retries without Range when unsupported", async () => {
  const archive = createStoredZipBytes([{ path: "KakaoTalkTheme.css", bytes: css }]);
  const mock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 416 }))
    .mockResolvedValueOnce(new Response(archive.slice()));
  vi.stubGlobal("fetch", mock);
  const data = await fetchExportPreview("/", "ios", new AbortController().signal);
  expect(data.colors["ios-main-background-color"]).toBe("#112233");
  expect(mock.mock.calls[1][1].headers).toBeUndefined();
});

it("reuses in-flight prefetches and cancels obsolete ones", async () => {
  const cache = new ExportPreviewCache();
  const loader = vi.fn(async (_url: string, _platform: string, signal: AbortSignal) =>
    new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(Error("cancelled")))));
  const load = (id: string) => cache.load({ id, platform: "ios" } as ExportRow, loader);
  const first = load("a");
  const second = load("b");
  expect(load("b")).toBe(second);
  cache.cancelExcept("b");
  await expect(first).rejects.toThrow("cancelled");
  expect(loader.mock.calls[1][2].aborted).toBe(false);
  cache.clear();
  await expect(second).rejects.toThrow("cancelled");
});
