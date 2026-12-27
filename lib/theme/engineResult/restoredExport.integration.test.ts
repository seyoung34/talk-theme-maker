// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createExportFormData } from "@/components/project/exportClient";
import { createEmptyThemeDraft, type ThemeDraft } from "@/lib/theme/project/draft";
import { resolveRecordDraft, userTemplateRecordToThemeDraft } from "@/lib/theme/role/persistence";
import { liftDraftFromPlatform, projectDraftToPlatform } from "@/lib/theme/role/projection";
import { roleToSlot } from "@/lib/theme/role/registry";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import { getSlotExportMapping } from "@/lib/theme/project/export";
import { getAndroidSlotExportPaths } from "@/lib/theme/android/export";
import { getIosSlotExportTargets } from "@/lib/theme/ios/export";
import type { CanonicalRole } from "@/lib/theme/role/registry";
import { createInputArchive, readInputArchive } from "@/lib/theme/export/inputArchive";
import { themeDatabaseStores, withThemeDatabaseStore } from "@/lib/theme/localDatabase";
import { getUserTemplate } from "@/lib/theme/userTemplates";
import { clearAutosaveDraft, readAutosaveDraft, writeAutosaveDraft } from "@/lib/theme/project/autosaveDraft";
import { loadFixtureEngineResult } from "./client";
import { assembleEngineResultForEditor } from "./applyToEditor";
import { mergeRevisionIntoDraft } from "./aiProject";
import { composeAndroidArtwork } from "./compose/dom/composeAndroidArtwork";
import { composedBubblesToRoleDraft } from "./compose/roleDraftPatch";
import { defaultSideConfig, toDesignSpec } from "./compose/config";
import { bubbleRole, type GeneratedBubbleSet } from "./compose/dom/generate";
import { autoMainPaletteCandidateId, buildMainPaletteRecommendations } from "@/lib/theme/autoColor";
import type { ThemeProjectAnalysis } from "@/lib/theme/project/types";

type Raster = { width: number; height: number; sources: string[] };
const rasters = new WeakMap<object, Raster>();
async function decodeRaster(blob: Blob): Promise<Raster> {
  const text = await blob.text();
  if (text.startsWith('{"width":')) return JSON.parse(text) as Raster;
  return { width: 288, height: 288, sources: [text.length < 80 ? text : `fixture:${blob.size}`] };
}
type Payload = Awaited<ReturnType<typeof payload>>;
async function outputText(result: Payload, path: string) {
  const entry = result.manifest.find(e => e.path === path);
  expect(entry, path).toBeDefined();
  expect(entry!.field, path).toBeTypeOf("string");
  const file = result.form.get(entry!.field!);
  expect(file).toBeInstanceOf(Blob);
  return (file as Blob).text();
}
async function outputRaster(result: Payload, path: string): Promise<Raster> {
  return JSON.parse(await outputText(result, path)) as Raster;
}
async function assertColor(result: Payload, platform: "android" | "ios", role: CanonicalRole, rgb: string) {
  const slot = roleToSlot(role, platform)!;
  const text = (await outputText(result, platform === "android" ? "src/main/theme/values/colors.xml" : "KakaoTalkTheme.css")).toLowerCase();
  if (platform === "android") expect(text).toMatch(new RegExp(`<color name="${slot.colorKey}">#(?:ff)?${rgb}</color>`));
  else {
    const selector = Array.isArray(slot.cssSelector) ? slot.cssSelector[0] : slot.cssSelector!;
    const block = text.split(`${selector.toLowerCase()}\n{`)[1]?.split("}")[0];
    expect(block, selector).toMatch(new RegExp(`${slot.cssProperty}: #${rgb}(?:ff)?;`));
  }
}

// Raster encoding is a deterministic boundary here; real pixel QA lives in browser/device checks.
// Keep both platform exporters, selection resolution and FormData assembly real.
beforeEach(() => {
  // Node structuredClone cannot clone happy-dom File; preserve browser Blob semantics
  // while retaining independent record/map objects in fake-indexeddb.
  const clone = (value: unknown): unknown => {
    if (value instanceof File) return new File([value], value.name, { type: value.type, lastModified: value.lastModified });
    if (value instanceof Blob) return value.slice();
    if (Array.isArray(value)) return value.map(clone);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, clone(v)]));
    return value;
  };
  vi.stubGlobal("structuredClone", clone);
  vi.stubEnv("NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED", "1");
  vi.stubGlobal("createImageBitmap", async (blob: Blob) => ({ ...await decodeRaster(blob), close() {} }));
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("Unexpected network request"); }));
  const objectUrls = new Map<string, Blob>();
  vi.stubGlobal("Image", class {
    width = 288; height = 288; naturalWidth = 288; naturalHeight = 288;
    sources: string[] = [];
    pending = Promise.resolve();
    onload?: () => void;
    set src(value: string) {
      this.pending = decodeRaster(objectUrls.get(value)!).then(raster => {
        Object.assign(this, raster, { naturalWidth: raster.width, naturalHeight: raster.height });
        this.onload?.();
      });
    }
    decode() { return this.pending; }
  });
  vi.spyOn(URL, "createObjectURL").mockImplementation(blob => {
    const url = `blob:contract-${objectUrls.size}`;
    objectUrls.set(url, blob as Blob);
    return url;
  });
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
    const raster = rasters.get(this) ?? { width: this.width, height: this.height, sources: [] };
    rasters.set(this, raster);
    return new Proxy({}, {
      get: (_target, key) => key === "drawImage" ? (source: Raster | HTMLCanvasElement) => {
        raster.sources.push(...(rasters.get(source) ?? source as Raster).sources);
      } : key === "getImageData"
        ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h })
        : () => {},
    }) as CanvasRenderingContext2D;
  });
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (this: HTMLCanvasElement, cb) {
    cb(new Blob([JSON.stringify({ width: this.width, height: this.height, sources: rasters.get(this)?.sources ?? [] })], { type: "image/png" }));
  });
});
afterEach(async () => {
  await withThemeDatabaseStore(themeDatabaseStores.userTemplates, "readwrite", s => s.delete("legacy-export"));
  await clearAutosaveDraft("user");
  vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs();
});

async function payload(draft: ThemeDraft, platform: "android" | "ios") {
  // Limit slots to explicit overrides: defaults use server assets, unrelated to this contract.
  const hasThemeIcon = getThemeSlots(platform).some(s => s.role === "theme_icon" && draft.uploads[s.id]?.length);
  const slots = getThemeSlots(platform).filter(s => draft.uploads[s.id]?.length || draft.colors[s.id] || s.role.endsWith("_selected") || (hasThemeIcon && platform === "android" && s.role.startsWith("launcher_")));
  for (const slot of slots) expect(getSlotExportMapping(slot)).toBeDefined();
  const form = await createExportFormData({
    // Export only consumes diagnostics for the report; preview analysis is outside this contract.
    analysis: { diagnostics: [] } as unknown as ThemeProjectAnalysis,
    template: getThemeTemplate("basic"), templateId: "basic", exportName: "Contract",
    mode: platform === "android" ? "project" : "ktheme", slots,
    uploads: draft.uploads, colors: draft.colors, selections: draft.candidateSelections,
    bubbleGeometry: draft.bubbleGeometry, bubbleMarkers: draft.bubbleMarkers,
    bubbleInsets: draft.bubbleInsets, bubbleStretch: draft.bubbleStretch, bubbleFlipX: draft.bubbleFlipX,
  });
  const manifest = JSON.parse(String(form.get("manifest"))) as { path: string; field?: string; catalogAsset?: unknown; resourceRole?: string; transform?: unknown }[];
  expect(manifest.length).toBeGreaterThan(0);
  expect(new Set(manifest.map(e => e.path)).size).toBe(manifest.length);
  for (const entry of manifest) if (entry.field) expect(form.get(entry.field)).toBeInstanceOf(Blob);
  const entries = await Promise.all([...new Set(manifest.flatMap(e => e.field ? [e.field] : []))].map(async field => ({ field, bytes: new Uint8Array(await (form.get(field) as Blob).arrayBuffer()) })));
  const archive = readInputArchive(createInputArchive(entries));
  for (const entry of entries) expect(archive.get(entry.field)).toEqual(entry.bytes);
  return { form, manifest };
}

it("exports one borderless bubble set, mixed catalog/uploads and hidden roles after a platform round trip", async () => {
  vi.stubEnv("NEXT_PUBLIC_ASSET_CATALOG_EXPORT_ENABLED_ANDROID", "1");
  vi.stubEnv("NEXT_PUBLIC_ASSET_CATALOG_EXPORT_ENABLED_IOS", "1");
  let canonical = liftDraftFromPlatform(createEmptyThemeDraft(), "ios").draft;
  const roles: CanonicalRole[] = ["main_background", "chat_background", "passcode_background", "tab_background_image", "theme_icon", "bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"];
  for (const role of roles) {
    const id = `${role}:upload:test`;
    canonical.uploads[role] = [{ id, file: new File([role], `${role}.png`, { type: "image/png" }) }];
    canonical.selections[role] = id;
  }
  canonical.uploads.profile_image_1 = [{ id: "profile_image_1:upload:catalog", catalog: {
    selection: { kind: "catalog", assetId: "test-profile", revision: 1, variantKey: "canonical" },
    fileName: "profile.png", mimeType: "image/png", size: 100, sourceScale: 3, width: 144, height: 144, pngSignatureVerified: true,
  } }];
  canonical.selections.profile_image_1 = "profile_image_1:upload:catalog";
  canonical.colors.main_header_color = "#FF112233";
  canonical.colors.main_background_color = "#FF445566";
  canonical.uploads.splash = [{ id: "splash:upload:hidden", file: new File(["hidden-splash"], "hidden.png", { type: "image/png" }) }];
  canonical.selections.splash = "splash:upload:hidden";
  for (const role of ["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"] as const) canonical.bubble.geometry[role] = { stretch: { x: 40, y: 30 }, contentInsets: { top: 10, bottom: 10, left: 12, right: 12 } };
  for (const platform of ["android", "ios", "android"] as const) {
    const view = projectDraftToPlatform(canonical, platform).draft;
    const exported = await payload(view, platform);
    const { manifest } = exported;
    const profile = roleToSlot("profile_image_1", platform)!;
    const profilePaths = platform === "android" ? getAndroidSlotExportPaths(profile) : getIosSlotExportTargets(profile).map(t => t.path);
    expect(manifest.filter(e => e.catalogAsset).map(e => e.path)).toEqual(profilePaths);
    for (const path of profilePaths) {
      expect(manifest.find(e => e.path === path)).toMatchObject({ path, resourceRole: "profile_image_1", catalogAsset: { kind: "catalog", assetId: "test-profile", revision: 1, variantKey: "canonical" } });
      expect(manifest.find(e => e.path === path)).not.toHaveProperty("field");
    }
    expect(manifest.some(e => e.field)).toBe(true);
    if (platform === "android") {
      const bubbles = manifest.filter(e => e.path.includes("bubble") && e.path.endsWith(".9.png"));
      expect(bubbles).toHaveLength(4);
      for (const role of ["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"] as const) {
        for (const path of getAndroidSlotExportPaths(roleToSlot(role, platform)!)) expect(await outputRaster(exported, path)).toEqual({ width: 290, height: 290, sources: [role] });
      }
      const icon = roleToSlot("theme_icon", platform)!;
      for (const path of getAndroidSlotExportPaths(icon)) expect(await outputRaster(exported, path)).toEqual({ width: 144, height: 144, sources: ["theme_icon"] });
      // Adaptive launcher backgrounds have density-specific sizes (xxxhdpi=432),
      // distinct from the theme icon's fixed 144px contract; both must use the same artwork.
      const launcher = roleToSlot("launcher_background", platform)!;
      expect(await outputRaster(exported, getAndroidSlotExportPaths(launcher)[0])).toEqual({ width: 432, height: 432, sources: ["theme_icon"] });
      for (const role of ["launcher_icon", "launcher_round", "launcher_foreground"] as const) {
        for (const path of getAndroidSlotExportPaths(roleToSlot(role, platform)!)) {
          expect((await outputRaster(exported, path)).sources).toEqual(role === "launcher_foreground" ? [] : ["theme_icon"]);
        }
      }
      expect((await outputRaster(exported, getAndroidSlotExportPaths(roleToSlot("splash", platform)!)[0])).sources).toEqual(["hidden-splash"]);
    } else {
      for (const role of ["bubble_me_1_selected", "bubble_me_2_selected", "bubble_you_1_selected", "bubble_you_2_selected"] as const) {
        for (const target of getIosSlotExportTargets(roleToSlot(role, "ios")!)) {
          const baseRole = role.replace("_selected", "") as CanonicalRole;
          const raster = await outputRaster(exported, target.path);
          expect(raster.sources).toEqual([baseRole]);
          const baseTarget = getIosSlotExportTargets(roleToSlot(baseRole, "ios")!).find(t => t.targetScale === target.targetScale)!;
          expect(await outputText(exported, target.path)).toBe(await outputText(exported, baseTarget.path));
        }
      }
    }
    canonical = liftDraftFromPlatform(view, platform, canonical).draft;
    expect(canonical.colors.main_header_color).toBe("#FF112233");
    expect(canonical.colors.main_background_color).toBe("#FF445566");
    expect(canonical.uploads.theme_icon?.[0].file?.name).toBe("theme_icon.png");
    expect(await canonical.uploads.splash?.[0].file?.text()).toBe("hidden-splash");
    expect(canonical.selections.splash).toBe("splash:upload:hidden");
  }
});

for (const platform of ["android", "ios"] as const) it(`exports all four background image/color modes independently on ${platform}`, async () => {
  const draft = createEmptyThemeDraft();
  const pairs = [["main_background", "main_background_color", "123456"], ["chat_background", "chat_background_color", "345678"], ["passcode_background", "passcode_background_color", "56789a"], ["tab_background_image", "tab_background", "789abc"]] as const;
  for (const [role, colorRole, rgb] of pairs) {
    const slot = roleToSlot(role, platform)!;
    draft.uploads[slot.id] = [{ id: `${slot.id}:upload:bg`, file: new File([role], `${role}.png`, { type: "image/png" }) }];
    draft.candidateSelections[slot.id] = draft.uploads[slot.id]![0].id;
    draft.colors[roleToSlot(colorRole, platform)!.id] = `#FF${rgb}`;
  }
  const header = roleToSlot("main_header_color", platform);
  if (header) draft.colors[header.id] = "#FFabcdef";
  const imageMode = await payload(draft, platform);
  for (const [role] of pairs) {
    const slot = roleToSlot(role, platform)!;
    const paths = platform === "android" ? getAndroidSlotExportPaths(slot) : getIosSlotExportTargets(slot).map(t => t.path);
    for (const path of paths) expect(imageMode.manifest.map(e => e.path)).toContain(path);
    draft.candidateSelections[slot.id] = "__none__";
  }
  const colorMode = await payload(draft, platform);
  for (const [role] of pairs) {
    const slot = roleToSlot(role, platform)!;
    const paths = platform === "android" ? getAndroidSlotExportPaths(slot) : getIosSlotExportTargets(slot).map(t => t.path);
    for (const path of paths) expect(colorMode.manifest.map(e => e.path)).not.toContain(path);
  }
  for (const result of [imageMode, colorMode]) {
    for (const [, colorRole, rgb] of pairs) await assertColor(result, platform, colorRole, rgb);
    if (header) await assertColor(result, platform, "main_header_color", "abcdef");
  }
});

for (const platform of ["android", "ios"] as const) for (const kind of ["autosave", "my-template"] as const) {
  it(`loads v1 ${kind}/${platform} from IndexedDB into the real export payload`, async () => {
    const draft = createEmptyThemeDraft();
    const image = roleToSlot("profile_image_1", platform)!;
    const color = roleToSlot("main_title_color", platform)!;
    draft.uploads[image.id] = [{ id: `${image.id}:upload:legacy`, file: new File(["legacy-bytes"], "legacy.png", { type: "image/png" }) }];
    draft.candidateSelections[image.id] = draft.uploads[image.id]![0].id;
    draft.colors[color.id] = "#FF123456";
    const bubble = roleToSlot("bubble_me_1", platform)!;
    draft.uploads[bubble.id] = [{ id: `${bubble.id}:upload:legacy`, file: new File(["legacy-bubble"], platform === "android" ? "legacy-bubble.9.png" : "legacy-bubble.png", { type: "image/png" }) }];
    draft.candidateSelections[bubble.id] = draft.uploads[bubble.id]![0].id;
    const geometry = { stretch: { x: 40, y: 30 }, contentInsets: { top: 10, bottom: 11, left: 12, right: 13 } };
    draft.bubbleGeometry[bubble.id] = geometry;
    const now = Date.now();
    let restored;
    if (kind === "autosave") {
      await withThemeDatabaseStore(themeDatabaseStores.editorAutosaveDrafts, "readwrite", s => s.put({ id: "editor-autosave:user", version: 1, mode: "user", createdAt: now, updatedAt: now, expiresAt: now + 60000, source: { templateId: "basic", platform, templateName: "Legacy" }, editor: { activeSection: "main", activeGroup: "background" }, draft }));
      const record = (await readAutosaveDraft("user"))!;
      restored = resolveRecordDraft({ ...record, ...record.source });
    } else {
      await withThemeDatabaseStore(themeDatabaseStores.userTemplates, "readwrite", s => s.put({ id: "legacy-export", name: "Legacy", templateId: "basic", platform, createdAt: now, updatedAt: now, uploads: draft.uploads, colors: draft.colors, candidateSelections: draft.candidateSelections, bubbleEdits: { geometry: draft.bubbleGeometry, markers: {}, insets: {}, stretch: {}, flipX: {} } }));
      const record = (await getUserTemplate("legacy-export"))!;
      restored = resolveRecordDraft({ ...record, draft: userTemplateRecordToThemeDraft(record) });
    }
    if (!restored.ok) throw new Error("restore rejected");
    expect(restored.roleDraft).toBeDefined();
    expect(restored.draft.colors[color.id]).toBe("#FF123456");
    expect(await restored.draft.uploads[image.id]![0].file!.text()).toBe("legacy-bytes");
    expect(restored.draft.bubbleGeometry?.[bubble.id]).toEqual(geometry);
    const exported = await payload(restored.draft as ThemeDraft, platform);
    const { manifest } = exported;
    const bubblePaths = platform === "android" ? getAndroidSlotExportPaths(bubble) : getIosSlotExportTargets(bubble).map(t => t.path);
    for (const path of bubblePaths) expect((await outputRaster(exported, path)).sources).toEqual(["legacy-bubble"]);
    if (platform === "android") expect(await outputRaster(exported, bubblePaths[0])).toEqual({ width: 288, height: 288, sources: ["legacy-bubble"] });
    const paths = platform === "android" ? getAndroidSlotExportPaths(image) : getIosSlotExportTargets(image).map(t => t.path);
    for (const path of paths) expect(manifest.map(e => e.path)).toContain(path);
  });
}

it("preserves hidden AI artwork through revision, autosave refresh and both real exporters", async () => {
  const fixture = loadFixtureEngineResult();
  const result = await assembleEngineResultForEditor(fixture.manifest, fixture.files, { activePlatform: "ios", templateId: "basic", composeBubbles: async draft => ({ ok: true, draft }) });
  if (!result.ok) throw new Error(result.issues.join());
  // Feed the browser compositor's GeneratedBubbleSet boundary through the real
  // artwork/geometry/design patch, persistence and exporters. Pixel solving has
  // separate golden/browser tests; this test deliberately controls the raster.
  const bubbles: GeneratedBubbleSet["bubbles"] = [];
  for (const side of ["me", "you"] as const) for (const variant of ["first", "group"] as const) {
    const canvas = document.createElement("canvas");
    canvas.width = 144; canvas.height = 144;
    canvas.getContext("2d")!.fillRect(0, 0, 144, 144);
    rasters.get(canvas)!.sources.push(bubbleRole(side, variant));
    const blob = await new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b!)));
    const role = bubbleRole(side, variant);
    const file = new File([blob], `${role}.png`, { type: "image/png" });
    const geometry = { stretch: { x: 40, y: 30 }, contentInsets: { top: 10, bottom: 10, left: 12, right: 12 } };
    bubbles.push({ role, side, variant, file, geometry, asset: { platform: "ios", role, variant, file, geometry }, warnings: [], geometryErrors: [], assetWarnings: [], fit: { canvasBefore: { width: 144, height: 144 }, canvasAfter: { width: 144, height: 144 }, stretchSource: "auto" } });
  }
  const composed = composedBubblesToRoleDraft(result.roleDraft, { bubbles, recipes: { me: toDesignSpec("me", defaultSideConfig("me")), you: toDesignSpec("you", defaultSideConfig("you")) }, decorationSources: { me: {}, you: {} }, textColor: { me: "#000000", you: "#000000" } });
  const artwork = await composeAndroidArtwork(composed);
  expect(await decodeRaster(artwork.uploads.theme_icon![0].file!)).toMatchObject({ width: 144, height: 144 });
  expect(await decodeRaster(artwork.uploads.splash![0].file!)).toMatchObject({ width: 1440, height: 2560 });
  expect(await decodeRaster(artwork.uploads.splash_landscape![0].file!)).toMatchObject({ width: 2560, height: 1440 });
  const revision = liftDraftFromPlatform(createEmptyThemeDraft(), "ios").draft;
  revision.colors.main_title_color = "#FF654321";
  const autoView = projectDraftToPlatform(artwork, "ios").draft;
  const palette = { representative: "#334455", average: "#334455", top: "#223344", bottom: "#556677", accent: "#7799bb" };
  const recommendations = buildMainPaletteRecommendations(getThemeSlots("ios"), { imageActive: true, palette, currentBackground: "#ffffff", backgroundIsAuto: true, templateAccent: "#7799bb", chatImageActive: true, chatPalette: palette, currentChatBackground: "#ffffff", passcodeImageActive: true, passcodePalette: palette });
  let appliedAutoColors = 0;
  for (const [slotId, value] of Object.entries(recommendations)) {
    if (autoView.candidateSelections[slotId] === autoMainPaletteCandidateId) {
      autoView.colors[slotId] = value;
      appliedAutoColors++;
    }
  }
  expect(appliedAutoColors).toBeGreaterThan(0);
  const autoDraft = liftDraftFromPlatform(autoView, "ios", artwork).draft;
  const revised = mergeRevisionIntoDraft(autoDraft, revision, ["main_title_color"]);
  const iosView = projectDraftToPlatform(revised, "ios").draft;
  await withThemeDatabaseStore(themeDatabaseStores.editorAutosaveDrafts, "readwrite", s => s.delete("editor-autosave:user"));
  await writeAutosaveDraft({ mode: "user", source: { templateId: "basic", platform: "ios", templateName: "AI" }, editor: { activeSection: "main", activeGroup: "background" }, draft: iosView, roleDraft: revised }, null);
  const record = (await readAutosaveDraft("user"))!;
  const restored = resolveRecordDraft({ ...record, ...record.source });
  if (!restored.ok || !restored.roleDraft) throw new Error("role restore failed");
  expect(restored.roleDraft.selections).toMatchObject(revised.selections);
  expect(restored.roleDraft.colors.main_title_color).toBe("#FF654321");
  expect(restored.roleDraft.colors.tab_background).toBe("#556677");
  expect(Object.values(restored.roleDraft.selections)).toContain(autoMainPaletteCandidateId);
  for (const platform of ["android", "ios"] as const) {
    const view = projectDraftToPlatform(restored.roleDraft, platform).draft;
    const exported = await payload(view, platform);
    const { manifest } = exported;
    expect(manifest.some(e => e.path.endsWith(platform === "android" ? "colors.xml" : "KakaoTalkTheme.css"))).toBe(true);
    await assertColor(exported, platform, "main_title_color", "654321");
    await assertColor(exported, platform, "tab_background", "556677");
    if (platform === "android") for (const role of ["theme_icon", "splash", "splash_landscape"] as const) {
      const original = artwork.uploads[role]![0].file!;
      const path = getAndroidSlotExportPaths(roleToSlot(role, platform)!)[0];
      expect(await outputText(exported, path)).toBe(await original.text());
      expect(await restored.roleDraft.uploads[role]![0].file!.text()).toBe(await original.text());
    }
    for (const role of ["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"] as const) {
      const slot = roleToSlot(role, platform)!;
      expect(view.bubbleGeometry[slot.id]).toEqual(composed.bubble.geometry[role]);
      const paths = platform === "android" ? getAndroidSlotExportPaths(slot) : getIosSlotExportTargets(slot).map(t => t.path);
      for (const path of paths) expect(manifest.map(e => e.path)).toContain(path);
    }
  }
});
