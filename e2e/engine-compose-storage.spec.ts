import { readFile } from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";
import { expect, test } from "./fixtures/test";

test("엔진 합성 초안의 이미지와 레시피가 브라우저 저장소에서 복원된다", async ({ page }) => {
  const root = process.cwd();
  const fixtures = path.join(root, "lib/theme/engineResult/compose/fixtures");
  const golden = JSON.parse(await readFile(path.join(fixtures, "factory-golden.json"), "utf8"));
  const item = golden.cases.find((entry: { name: string }) => entry.name === "real-sitting-on-edge");
  const image = (await readFile(path.join(fixtures, item.input.image))).toString("base64");
  const bundle = await build({
    stdin: {
      contents: `
        import { parseEngineResultManifest } from "./lib/theme/engineResult/manifest";
        import { engineResultToUserTemplate } from "./lib/theme/engineResult/toUserTemplate";
        import { applyComposedBubbles } from "./lib/theme/engineResult/compose/applyComposedBubbles";
        import { saveUserTemplate, getUserTemplate } from "./lib/theme/userTemplates";
        window.runEngineStorageTest = async (raw, encoded) => {
          const parsed = parseEngineResultManifest(raw);
          if (!parsed.ok) throw new Error(parsed.issues.join('; '));
          const manifest = parsed.manifest;
          const files = new Map(manifest.assets.map(a => [a.path, new Blob([new Uint8Array(a.bytes)], {type:a.mediaType})]));
          const imported = engineResultToUserTemplate(manifest, {platform:'ios', files});
          if (!imported.ok) throw new Error(imported.issues.join('; '));
          const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
          const artwork = new Blob([bytes], {type:'image/png'});
          files.set(manifest.bubbles.characterPath, artwork);
          if (manifest.bubbles.partnerPath) files.set(manifest.bubbles.partnerPath, artwork);
          const composed = await applyComposedBubbles(imported.draft, manifest, files);
          if (!composed.ok) throw new Error(composed.issues.join('; '));
          const saved = await saveUserTemplate(composed.draft);
          const restored = await getUserTemplate(saved.id);
          if (!restored) throw new Error('missing restored template');
          const bubbleIds = Object.keys(composed.draft.uploads).filter(id => id.includes('bubble'));
          const equal = async (a,b) => a && b && Array.from(new Uint8Array(await a.arrayBuffer())).join(',') === Array.from(new Uint8Array(await b.arrayBuffer())).join(',');
          const images = await Promise.all(bubbleIds.map(async id => equal(composed.draft.uploads[id][0].file, restored.uploads[id]?.[0]?.file)));
          const sources = Object.keys(composed.draft.bubbleDecorationSources || {});
          const sourceBytes = await Promise.all(sources.map(async id => equal(composed.draft.bubbleDecorationSources[id], restored.bubbleDecorationSources?.[id])));
          return {platform:restored.platform, bubbleCount:bubbleIds.length, images, sources:sources.length, sourceBytes, designs:Object.keys(restored.bubbleDesigns || {}).length, geometry:Object.keys(restored.bubbleEdits.geometry).length};
        };
      `,
      resolveDir: root,
      loader: "ts",
    },
    bundle: true, write: false, platform: "browser", format: "iife", target: "es2022", tsconfig: path.join(root, "tsconfig.json"),
  });
  await page.goto("/edit");
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const raw = { ...golden.baseManifest, plan: item.plan, bubbles: item.bubbles };
  const result = await page.evaluate(async ({ manifest, artwork }) => {
    const run = (window as unknown as { runEngineStorageTest: (m: unknown, a: string) => Promise<unknown> }).runEngineStorageTest;
    return run(manifest, artwork);
  }, { manifest: raw, artwork: image });
  expect(result).toEqual({ platform: "ios", bubbleCount: 4, images: [true, true, true, true], sources: 2, sourceBytes: [true, true], designs: 4, geometry: 4 });
});
