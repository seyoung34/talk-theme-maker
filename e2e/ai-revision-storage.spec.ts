import { build } from "esbuild";
import { expect, test } from "./fixtures/test";

type Snapshot = { id: string; files: Map<string, Blob> };
declare global {
  interface Window { p0RevisionSnapshot: (job: string, write?: Snapshot) => Promise<Snapshot | undefined> }
}
test("dismissed revision artwork survives a real browser reload", async ({ page }) => {
  const bundle = await build({ stdin: { contents: `import { revisionSnapshot } from "./lib/theme/engineResult/revisionSnapshot"; window.p0RevisionSnapshot = revisionSnapshot;`, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "iife", platform: "browser" });
  const script = bundle.outputFiles[0].text;
  await page.goto("/template");
  await page.addScriptTag({ content: script });
  const saved = await page.evaluate(async () => Boolean(await window.p0RevisionSnapshot("browser-p0", { id: "last-dismissed", files: new Map([["artwork", new Blob([new Uint8Array([1, 2, 3, 255])], { type: "image/png" })]]) })));
  expect(saved).toBe(true);
  await page.reload();
  await page.addScriptTag({ content: script });
  const restored = await page.evaluate(async () => {
    const snapshot = await window.p0RevisionSnapshot("browser-p0");
    const blob = snapshot?.files.get("artwork");
    return { id: snapshot?.id, type: blob?.type, bytes: blob ? Array.from(new Uint8Array(await blob.arrayBuffer())) : [] };
  });
  expect(restored).toEqual({ id: "last-dismissed", type: "image/png", bytes: [1, 2, 3, 255] });
});
