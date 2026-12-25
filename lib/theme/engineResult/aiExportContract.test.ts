// @vitest-environment happy-dom
import { expect, it } from "vitest";
import { loadFixtureEngineResult } from "./client";
import { importEnginePlatform } from "./importPlatform";
import { assembleEngineResultForEditor, type ComposeRoleBubblesFn } from "./applyToEditor";
import { engineBubbleRoles } from "./manifest";
import { liftDraftFromPlatform, projectDraftToPlatform } from "@/lib/theme/role/projection";
import { roleToSlot, slotToRole } from "@/lib/theme/role/registry";
import { getThemeSlots } from "@/lib/theme/templates";
import { getAndroidSlotExportPaths } from "@/lib/theme/android/export";
import { getIosSlotExportTargets } from "@/lib/theme/ios/export";
import { normalizeIosPath, validateIosPackage } from "@/lib/theme/ios/packageValidation";
import { assertAndroidExportPayloadWithinLimit } from "@/components/project/exportClient";
import { maxExportRequestBytes } from "@/lib/theme/exportRequest";
import { ExportPayloadTooLargeError } from "@/lib/theme/export/payloadUsage";
import { isAndroidNinePatchSourceName } from "@/lib/theme/sourceImage";
import { bubbleGeometryToAndroidMarkers } from "@/lib/theme/bubbleGeometry";

const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const geometry = { stretch: { x: 40, y: 30 }, contentInsets: { top: 10, bottom: 10, left: 10, right: 10 } };
const compose: ComposeRoleBubblesFn = async draft => {
  const view = projectDraftToPlatform(draft, "ios").draft;
  for (const role of engineBubbleRoles) {
    const slot = roleToSlot(role, "ios")!;
    view.uploads[slot.id] = [{ id: `${slot.id}:upload:composed`, file: new File([png], slot.fileName!, { type: "image/png" }) }];
    view.candidateSelections[slot.id] = view.uploads[slot.id]![0].id;
    view.bubbleGeometry[slot.id] = geometry;
  }
  return { ok: true, draft: liftDraftFromPlatform(view, "ios", draft).draft };
};
for (const activePlatform of ["android", "ios"] as const) for (const composed of [true, false]) for (const target of ["android", "ios"] as const) {
  it(`${activePlatform}/${composed ? "composed" : "fallback"} -> ${target} preserves export contracts before rasterization`, async () => {
    const fixture = loadFixtureEngineResult();
    const imported = importEnginePlatform(fixture.manifest, target, fixture.files);
    expect(imported.issues).toEqual([]);
    for (const slot of fixture.manifest.slots[target]) {
      if (!("assetPath" in slot)) continue;
      const upload = imported.uploads[slot.slotId]![0];
      const asset = fixture.manifest.assets.find(asset => asset.path === slot.assetPath)!;
      expect(imported.candidateSelections[slot.slotId]).toBe(upload.id);
      expect(upload.file!.name).toBe(slot.fileName);
      expect(upload.file!.size).toBe(asset.bytes);
      expect(upload.file!.type).toBe(asset.mediaType);
      expect(new Uint8Array(await upload.file!.arrayBuffer())).toEqual(
        new Uint8Array(await fixture.files.get(slot.assetPath)!.arrayBuffer()),
      );
    }
    const result = await assembleEngineResultForEditor(fixture.manifest, fixture.files, { activePlatform, templateId: "basic", composeBubbles: composed ? compose : async () => ({ ok: false, issues: ["stub failure"] }) });
    if (!result.ok) throw new Error(result.issues.join());
    const view = projectDraftToPlatform(result.roleDraft, target).draft;
    expect(Boolean(result.summary.bubbleFallback)).toBe(!composed);
    if (!composed) expect(result.summary.bubbleFallback?.canRetry).toBe(true);
    const slots = getThemeSlots(target);
    const paths: string[] = [];
    const androidFiles: { path: string; blob: Blob }[] = [];
    for (const slot of slots) {
      const role = slotToRole(slot)!;
      expect(roleToSlot(role, target)?.id).toBe(slot.id);
      if (slot.kind === "color") continue;
      const targets = target === "android" ? getAndroidSlotExportPaths(slot) : getIosSlotExportTargets(slot).map(t => t.path);
      for (const path of targets) {
        expect(path).not.toContain("..");
        if (target === "android") expect(path).toMatch(/^src\/main\//);
        else expect(normalizeIosPath(path)).toBe(path);
        paths.push(path);
      }
      const upload = view.uploads[slot.id]?.[0];
      if (!upload?.file) continue;
      expect(view.candidateSelections[slot.id]).toBe(upload.id);
      expect(upload.file.name).not.toMatch(/[/\\]|\.\./);
      expect(upload.file.type).toMatch(/^image\/(png|jpeg|webp)$/);
      const source = result.roleDraft.uploads[role]?.[0]?.file;
      expect(upload.file.size).toBe(source?.size);
      expect(new Uint8Array(await upload.file.arrayBuffer())).toEqual(new Uint8Array(await source!.arrayBuffer()));
      for (const path of targets) androidFiles.push({ path, blob: upload.file });
    }
    expect(new Set(paths).size).toBe(paths.length);
    for (const color of Object.values(view.colors)) expect(color).toMatch(/^#[0-9a-f]{6}([0-9a-f]{2})?$/i);
    for (const role of engineBubbleRoles) {
      const slot = roleToSlot(role, target)!;
      if (composed) {
        expect(view.bubbleGeometry[slot.id]).toEqual(geometry);
        expect(isAndroidNinePatchSourceName(view.uploads[slot.id]![0].file!.name)).toBe(false);
        const markers = bubbleGeometryToAndroidMarkers(view.bubbleGeometry[slot.id]!, 100, 80);
        for (const [side, range] of Object.entries(markers)) {
          expect(range.start).toBeGreaterThanOrEqual(0);
          expect(range.end).toBeLessThanOrEqual(side === "top" || side === "bottom" ? 101 : 81);
        }
      } else expect(view.uploads[slot.id]).toBeUndefined();
    }
    if (target === "android") {
      expect(() => assertAndroidExportPayloadWithinLimit(androidFiles, slots)).not.toThrow();
      // Fake sizes avoid allocating a request-sized buffer; the guard only reads Blob.size.
      const oversized = androidFiles.map(file => ({ ...file, blob: { size: Math.floor(maxExportRequestBytes / androidFiles.length) + 1 } as Blob }));
      expect(() => assertAndroidExportPayloadWithinLimit(oversized, slots)).toThrow(ExportPayloadTooLargeError);
    } else {
      const css = `-kakaotalk-theme-name: 'test'; -kakaotalk-theme-version: '1'; -kakaotalk-theme-id: 'com.test.theme'; ${paths.map(path => `image: '${path.slice(7)}';`).join(" ")}`;
      const entries = [{ path: "KakaoTalkTheme.css", bytes: new TextEncoder().encode(css) }, ...paths.map(path => ({ path, bytes: png }))];
      expect(() => validateIosPackage(entries)).not.toThrow();
      expect(() => validateIosPackage(entries.slice(0, 1))).toThrow(/찾지 못했습니다/);
    }
  });
}
