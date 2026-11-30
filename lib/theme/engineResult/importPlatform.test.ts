import { describe, expect, it } from "vitest";
import fixture from "@/lib/theme/engineResult/fixtures/fake-provider-result.json";
import { listSlotAssetPaths, parseEngineResultManifest, type EngineResultManifest } from "@/lib/theme/engineResult/manifest";
import { defaultEngineTemplateName, importEnginePlatform, pickTemplateName } from "@/lib/theme/engineResult/importPlatform";
import { autoMainPaletteCandidateId } from "@/lib/theme/autoColor";
import { getInitialSlotCandidateSelections, getResolvedColor, getSelectedUpload } from "@/lib/theme/project/state";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";

// 테스트가 JSON을 일부러 바꾸므로 느슨한 타입을 쓴다.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = Record<string, any>;

function load(mutate?: (value: Loose) => void): EngineResultManifest {
  const value = structuredClone(fixture) as unknown as Loose;
  mutate?.(value);
  const result = parseEngineResultManifest(value);
  if (!result.ok) throw new Error(result.issues.join("\n"));
  return result.manifest;
}

/** 매니페스트가 말하는 크기와 같은 크기의 바이트. 내용은 이 어댑터에 중요하지 않다. */
function filesOf(manifest: EngineResultManifest, platform: ThemePlatform) {
  const sizes = new Map(manifest.assets.map((asset) => [asset.path, asset.bytes]));
  return new Map(listSlotAssetPaths(manifest, platform).map((path) => [path, new Blob([new Uint8Array(sizes.get(path) ?? 0)])]));
}

function importPlatform(manifest: EngineResultManifest, options: { platform: ThemePlatform; files: ReadonlyMap<string, Blob>; name?: string }) {
  const result = importEnginePlatform(manifest, options.platform, options.files);
  if (result.issues.length) return { ok: false as const, issues: result.issues };
  return { ok: true as const, report: result.report, bubbles: manifest.bubbles, draft: {
    ...result, name: pickTemplateName(options.name, manifest.plan.titleKo), templateId: "basic", platform: options.platform,
    sourceSystemTemplateBundleId: null, bubbleDesigns: {}, bubbleEdits: { geometry: {}, markers: {}, insets: {}, stretch: {}, flipX: {} },
  } };
}

function importOk(manifest: EngineResultManifest, platform: ThemePlatform, name?: string) {
  const result = importPlatform(manifest, { platform, files: filesOf(manifest, platform), name });
  if (!result.ok) throw new Error(result.issues.join("\n"));
  return result;
}

const template = getThemeTemplate("basic");

describe("importEnginePlatform", () => {
  for (const platform of ["ios", "android"] as const) {
    describe(platform, () => {
      const manifest = load();
      const slots = getThemeSlots(platform);
      const result = importOk(manifest, platform);
      const count = (status: string) => manifest.slots[platform].filter((slot) => slot.status === status).length;

      it("turns image slots into uploads named like the slot file and selects them", () => {
        const withFile = manifest.slots[platform].filter((slot) => slot.status === "generated" || slot.status === "kit" || slot.status === "code-background");
        expect(result.report.uploads).toBe(withFile.length);
        expect(Object.keys(result.draft.uploads).sort()).toEqual(withFile.map((slot) => slot.slotId).sort());
        for (const slot of withFile) {
          if (!("fileName" in slot)) continue;
          const entries = result.draft.uploads[slot.slotId] ?? [];
          expect(entries).toHaveLength(1);
          expect(entries[0].file?.name).toBe(slot.fileName);
          expect(entries[0].file?.type).toBe("image/png");
          expect(entries[0].source).toBe("user");
          expect(result.draft.candidateSelections[slot.slotId]).toBe(entries[0].id);
        }
      });

      it("gives each slot its own File even when two slots share one asset", () => {
        const shared = manifest.slots[platform].filter((slot) => "assetPath" in slot && slot.assetPath === "processed/chat-background.png");
        expect(shared.length).toBe(2);
        const files = shared.map((slot) => result.draft.uploads[slot.slotId]?.[0]?.file);
        expect(files[0]).not.toBe(files[1]);
      });

      it("reads back through the shared project-state helpers, like preview and export do", () => {
        const withFile = manifest.slots[platform].filter((slot) => "assetPath" in slot);
        for (const slot of withFile) {
          const appSlot = slots.find((candidate) => candidate.id === slot.slotId)!;
          expect(getSelectedUpload(appSlot, result.draft.uploads, result.draft.candidateSelections, slots)?.file?.name).toBe("fileName" in slot ? slot.fileName : undefined);
        }
        for (const slot of manifest.slots[platform]) {
          if (slot.status !== "color") continue;
          const appSlot = slots.find((candidate) => candidate.id === slot.slotId)!;
          expect(getResolvedColor(appSlot, result.draft.colors, result.draft.candidateSelections, "basic", template, slots)).toBe(slot.hex);
        }
      });

      it("keeps engine colors out of the auto-color link so the editor does not recompute them", () => {
        const autoSlots = manifest.slots[platform].filter((slot) => slot.status === "color" && slots.find((candidate) => candidate.id === slot.slotId)?.autoColorRecipe);
        expect(autoSlots.length).toBeGreaterThan(0);
        for (const slot of autoSlots) expect(result.draft.candidateSelections[slot.slotId]).not.toBe(autoMainPaletteCandidateId);
      });

      it("leaves app-default and bubble slots alone and counts them", () => {
        expect(result.report.colors).toBe(count("color"));
        expect(result.report.appDefault).toBe(count("app-default"));
        expect(result.report.bubbleMaterial).toBe(4);
        const initial = getInitialSlotCandidateSelections(slots, "basic", template);
        for (const slot of manifest.slots[platform]) {
          if (slot.status !== "app-default" && slot.status !== "bubble-material") continue;
          expect(result.draft.uploads[slot.slotId]).toBeUndefined();
          expect(result.draft.colors[slot.slotId]).toBeUndefined();
          expect(result.draft.candidateSelections[slot.slotId]).toBe(initial[slot.slotId]);
        }
        // 말풍선은 파일이 아니라 재료로 넘긴다.
        expect(result.bubbles).toBe(manifest.bubbles);
        expect(result.draft.bubbleEdits).toEqual({ geometry: {}, markers: {}, insets: {}, stretch: {}, flipX: {} });
      });

      it("produces a record shape that saveUserTemplate accepts", () => {
        expect(result.draft).toMatchObject({ templateId: "basic", platform, sourceSystemTemplateBundleId: null, bubbleDesigns: {} });
        expect(result.draft.name.length).toBeGreaterThan(0);
      });
    });
  }

  it("applies alpha in the app's #AARRGGBB color format", () => {
    const manifest = load((value) => {
      const color = value.slots.ios.find((slot: { status: string }) => slot.status === "color");
      color.hex = "#336699"; color.alpha = 0.5;
    });
    const slotId = manifest.slots.ios.find((slot) => slot.status === "color")!.slotId;
    expect(importOk(manifest, "ios").draft.colors[slotId]).toBe("#80336699");
    const opaque = load((value) => { const color = value.slots.ios.find((slot: { status: string }) => slot.status === "color"); color.hex = "#336699"; color.alpha = 1; });
    expect(importOk(opaque, "ios").draft.colors[slotId]).toBe("#336699");
  });

  it("reports missing slots without failing and leaves them untouched", () => {
    const manifest = load((value) => {
      const index = value.slots.android.findIndex((slot: { status: string }) => slot.status === "kit");
      const slot = value.slots.android[index];
      value.slots.android[index] = { slotId: slot.slotId, role: slot.role, section: slot.section, group: slot.group, platform: "android", label: slot.label, status: "missing", kind: slot.kind, reason: "file not found" };
    });
    const missing = manifest.slots.android.find((slot) => slot.status === "missing")!;
    const result = importOk(manifest, "android");
    expect(result.report.missing).toEqual([{ slotId: missing.slotId, role: missing.role, reason: "file not found" }]);
    expect(result.draft.uploads[missing.slotId]).toBeUndefined();
  });

  it("fails with issues when a slot file is absent or its size differs from the manifest", () => {
    const manifest = load();
    const files = filesOf(manifest, "ios");
    const [first, second] = [...files.keys()];
    files.delete(first);
    files.set(second, new Blob(["x"]));
    const result = importPlatform(manifest, { platform: "ios", files });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues.join("\n")).toContain(`${first} 파일이 없습니다`);
    expect(result.issues.join("\n")).toContain(`${second} 크기가`);
  });

  it("does not need the other platform's files and does not change its input", () => {
    const manifest = load();
    const frozen = JSON.stringify(manifest);
    const files = filesOf(manifest, "ios");
    const result = importPlatform(manifest, { platform: "ios", files });
    expect(result.ok).toBe(true);
    expect(JSON.stringify(manifest)).toBe(frozen);
  });

  it("is deterministic: the same input gives the same ids, selections and colors", () => {
    const manifest = load();
    const a = importOk(manifest, "android");
    const b = importOk(manifest, "android");
    expect(b.draft.colors).toEqual(a.draft.colors);
    expect(b.draft.candidateSelections).toEqual(a.draft.candidateSelections);
    expect(Object.values(b.draft.uploads).map((entries) => entries?.[0].id)).toEqual(Object.values(a.draft.uploads).map((entries) => entries?.[0].id));
  });

  describe("template name", () => {
    it("prefers the given name, then the plan title, then a default", () => {
      const manifest = load((value) => { value.plan.titleKo = "졸린 햄스터"; });
      expect(importOk(manifest, "ios").draft.name).toBe("졸린 햄스터");
      expect(importOk(manifest, "ios", "내 이름").draft.name).toBe("내 이름");
      expect(importOk(load(), "ios").draft.name).toBe(defaultEngineTemplateName);
    });

    it("cuts to the 25 character limit, strips control characters and never returns an invalid name", () => {
      expect(Array.from(pickTemplateName("가".repeat(40))).length).toBe(25);
      expect(pickTemplateName("줄\n바꿈")).toBe("줄 바꿈");
      expect(pickTemplateName("\n\t ", undefined)).toBe(defaultEngineTemplateName);
      expect(Array.from(pickTemplateName("😀".repeat(30))).length).toBe(25);
    });
  });
});
