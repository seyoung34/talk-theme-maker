import { readFile } from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";
import { waitForEditorReady } from "./fixtures/editor";
import { expect, test } from "./fixtures/test";

for (const platform of ["ios", "android"] as const) test(`${platform} 엔진 합성 초안의 이미지와 레시피가 브라우저 저장소에서 복원된다`, async ({ page }) => {
  const root = process.cwd();
  const fixtures = path.join(root, "lib/theme/engineResult/compose/fixtures");
  const golden = JSON.parse(await readFile(path.join(fixtures, "factory-golden.json"), "utf8"));
  const item = golden.cases.find((entry: { name: string }) => entry.name === "real-sitting-on-edge");
  const image = (await readFile(path.join(fixtures, item.input.image))).toString("base64");
  const bundle = await build({
    stdin: {
      contents: `
        import { parseEngineResultManifest } from "./lib/theme/engineResult/manifest";
        import { engineResultToRoleDraft } from "./lib/theme/engineResult/toRoleDraft";
        import { projectDraftToPlatform } from "./lib/theme/role/projection";
        import { applyComposedBubblesToRoleDraft } from "./lib/theme/engineResult/compose/applyComposedRoleBubbles";
        import { saveUserTemplate, getUserTemplate } from "./lib/theme/userTemplates";
        window.runEngineStorageTest = async (raw, encoded, platform) => {
          const parsed = parseEngineResultManifest(raw);
          if (!parsed.ok) throw new Error(parsed.issues.join('; '));
          const manifest = parsed.manifest;
          const files = new Map(manifest.assets.map(a => [a.path, new Blob([new Uint8Array(a.bytes)], {type:a.mediaType})]));
          const imported = engineResultToRoleDraft(manifest, files, {activePlatform: platform});
          if (!imported.ok) throw new Error(imported.issues.join('; '));
          const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
          const artwork = new Blob([bytes], {type:'image/png'});
          files.set(manifest.bubbles.characterPath, artwork);
          if (manifest.bubbles.partnerPath) files.set(manifest.bubbles.partnerPath, artwork);
          const composed = await applyComposedBubblesToRoleDraft(imported.draft, manifest, files);
          if (!composed.ok) throw new Error(composed.issues.join('; '));
          const projected = projectDraftToPlatform(composed.draft, platform).draft;
          const saved = await saveUserTemplate({ name: imported.name, templateId: "basic", platform,
            colors: projected.colors, uploads: projected.uploads, candidateSelections: projected.candidateSelections,
            bubbleEdits: { geometry: projected.bubbleGeometry, markers: projected.bubbleMarkers, insets: projected.bubbleInsets, stretch: projected.bubbleStretch, flipX: projected.bubbleFlipX },
            bubbleDesigns: projected.bubbleDesigns, bubbleDecorationSources: projected.bubbleDecorationSources,
            sourceSystemTemplateBundleId: null, roleDraft: composed.draft });
          const restored = await getUserTemplate(saved.id);
          if (!restored) throw new Error('missing restored template');
          const bubbleIds = Object.keys(projected.uploads).filter(id => id.includes('bubble'));
          const equal = async (a,b) => a && b && Array.from(new Uint8Array(await a.arrayBuffer())).join(',') === Array.from(new Uint8Array(await b.arrayBuffer())).join(',');
          const images = await Promise.all(bubbleIds.map(async id => equal(projected.uploads[id][0].file, restored.uploads[id]?.[0]?.file)));
          const sources = Object.keys(projected.bubbleDecorationSources || {});
          const sourceBytes = await Promise.all(sources.map(async id => equal(projected.bubbleDecorationSources[id], restored.bubbleDecorationSources?.[id])));
          const designsEqual = JSON.stringify(projected.bubbleDesigns) === JSON.stringify(restored.bubbleDesigns);
          const geometryEqual = JSON.stringify(projected.bubbleGeometry) === JSON.stringify(restored.bubbleEdits.geometry);
          localStorage.setItem('kakaotalk-theme-maker:editor-session:user:v1', JSON.stringify({ templateId: saved.templateId, platform: saved.platform, userTemplateId: saved.id, editMode: 'user' }));
          return {platform:restored.platform, name: saved.name, bubbleCount:bubbleIds.length, images, sources:sources.length, sourceBytes, designs:Object.keys(restored.bubbleDesigns || {}).length, geometry:Object.keys(restored.bubbleEdits.geometry).length, designsEqual, geometryEqual};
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
  const result = await page.evaluate(async ({ manifest, artwork, platform: selectedPlatform }) => {
    const run = (window as unknown as { runEngineStorageTest: (m: unknown, a: string, p: string) => Promise<unknown> }).runEngineStorageTest;
    return run(manifest, artwork, selectedPlatform);
  }, { manifest: raw, artwork: image, platform });
  expect(result).toEqual({ platform, name: expect.any(String), bubbleCount: 4, images: [true, true, true, true], sources: 2, sourceBytes: [true, true], designs: 4, geometry: 4, designsEqual: true, geometryEqual: true });
  await page.reload();
  await waitForEditorReady(page);
  await expect(page.getByText((result as { name: string }).name).first()).toBeVisible();
  const readEnabled = process.env.NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED?.trim() === "1";
  await expect.poll(() => page.evaluate(() => window.__editorDebug?.snapshot().roleDraft ?? null)).toEqual(
    readEnabled ? expect.objectContaining({ colors: expect.objectContaining({ main_header_color: expect.any(String), tab_text_color: expect.any(String) }), uploadRoles: expect.arrayContaining(["bubble_me_1", "bubble_you_2"]) }) : null,
  );
});
