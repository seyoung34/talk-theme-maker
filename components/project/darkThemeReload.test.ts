import { describe, expect, it, vi } from "vitest";
import fixture from "@/lib/theme/engineResult/fixtures/fake-provider-result.json";
import { resolveEditorColors } from "@/components/project/autoColorRecommendations";
import { autoMainPaletteCandidateId } from "@/lib/theme/autoColor";
import { listSlotAssetPaths, parseEngineResultManifest, type EngineResultManifest } from "@/lib/theme/engineResult/manifest";
import { engineResultToRoleDraft } from "@/lib/theme/engineResult/toRoleDraft";
import { getDerivedColorRule } from "@/lib/theme/project/colorInheritance";
import { normalizeLegacyThemeDraft } from "@/lib/theme/project/legacyOverrides";
import { getResolvedColor, type SlotCandidateSelections, type SlotColors } from "@/lib/theme/project/state";
import { fillDefaultSelections } from "@/lib/theme/role/editorState";
import { projectDraftToPlatform } from "@/lib/theme/role/projection";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";

// node에서는 템플릿 기본 이미지를 읽을 수 없다. 분석 결과 없이도 자동 배색은 끝까지 돈다.
vi.mock("@/lib/theme/colorPalette", async (original) => ({ ...await original<typeof import("@/lib/theme/colorPalette")>(), extractThemeImagePalette: vi.fn(async () => null) }));

const platforms: ThemePlatform[] = ["ios", "android"];

function load(mode: "light" | "dark"): EngineResultManifest {
  const value = structuredClone(fixture) as unknown as { plan: { mode?: string } };
  value.plan.mode = mode;
  const result = parseEngineResultManifest(value);
  if (!result.ok) throw new Error(result.issues.join("\n"));
  return result.manifest;
}

/** AI 결과를 적용해 편집기가 처음 보여 주는 상태. 이미지 분석은 node에서 할 수 없어 업로드는 비운다. */
async function apply(mode: "light" | "dark", platform: ThemePlatform) {
  const manifest = load(mode);
  const sizes = new Map(manifest.assets.map((asset) => [asset.path, asset.bytes]));
  const files = new Map(platforms.flatMap((p) => listSlotAssetPaths(manifest, p)).map((path) => [path, new Blob([new Uint8Array(sizes.get(path) ?? 0)])]));
  const result = engineResultToRoleDraft(manifest, files, { activePlatform: platform });
  if (!result.ok) throw new Error(result.issues.join("\n"));
  const view = projectDraftToPlatform(fillDefaultSelections(result.draft, "basic", platform), platform).draft;
  const resolved = await resolveEditorColors({ platform, templateId: "basic", uploads: {}, colors: view.colors, candidateSelections: view.candidateSelections, themeMode: view.themeMode, isFreshResult: true });
  return { ...view, uploads: {}, ...resolved };
}

/** 저장한 값을 편집기가 다시 열 때의 경로(정리 → 자동 배색). */
async function reopen(platform: ThemePlatform, saved: Awaited<ReturnType<typeof apply>>) {
  const normalized = normalizeLegacyThemeDraft(platform, "basic", saved);
  const resolved = await resolveEditorColors({ platform, templateId: "basic", uploads: {}, colors: normalized.colors, candidateSelections: normalized.candidateSelections, themeMode: normalized.themeMode, isFreshResult: true });
  return { ...normalized, ...resolved };
}

function visibleColors(platform: ThemePlatform, { colors, candidateSelections }: { colors: SlotColors; candidateSelections: SlotCandidateSelections }) {
  const slots = getThemeSlots(platform);
  const template = getThemeTemplate("basic");
  return Object.fromEntries(slots.filter((slot) => slot.kind === "color").map((slot) => [slot.id, getResolvedColor(slot, colors, candidateSelections, "basic", template, slots)]));
}

const colorSlots = (platform: ThemePlatform) => getThemeSlots(platform).filter((slot) => slot.kind === "color");

describe("AI 테마 저장 후 다시 열기(일반·다크 같은 흐름)", () => {
  for (const platform of platforms) {
    it.each(["light", "dark"] as const)(`${platform} %s: 화면에 보이는 색이 왕복해도 같다`, async (mode) => {
      const applied = await apply(mode, platform);
      const once = await reopen(platform, applied);
      expect(visibleColors(platform, once)).toEqual(visibleColors(platform, applied));
      expect(visibleColors(platform, await reopen(platform, once))).toEqual(visibleColors(platform, applied));
    });

    it(`${platform}: 다크가 자동 연동하는 슬롯은 레시피가 있는 슬롯뿐이고, 파생 슬롯은 저장하지 않는다`, async () => {
      const manifest = load("dark");
      const appDefault = new Set(manifest.slots[platform].filter((slot) => slot.status === "app-default" || slot.status === "missing").map((slot) => slot.slotId));
      const { colors, candidateSelections } = await apply("dark", platform);
      for (const slot of colorSlots(platform)) {
        if (candidateSelections[slot.id] === autoMainPaletteCandidateId) expect(slot.autoColorRecipe, slot.id).toBeTruthy();
        if (appDefault.has(slot.id) && !slot.autoColorRecipe && getDerivedColorRule(slot.role)) expect(colors[slot.id], slot.id).toBeUndefined();
      }
    });

    it(`${platform}: 파생 슬롯까지 자동 표시로 저장한 옛 다크 테마는 새 결과와 같은 색으로 열린다`, async () => {
      const applied = await apply("dark", platform);
      const colors = { ...applied.colors };
      const candidateSelections = { ...applied.candidateSelections };
      for (const slot of colorSlots(platform)) {
        if (slot.autoColorRecipe || colors[slot.id] || !getDerivedColorRule(slot.role)) continue;
        colors[slot.id] = "#123456";
        candidateSelections[slot.id] = autoMainPaletteCandidateId;
      }
      expect(visibleColors(platform, await reopen(platform, { ...applied, colors, candidateSelections }))).toEqual(visibleColors(platform, applied));
    });

    it.each([undefined, "light", "dark"] as const)(`${platform} %s: 직접 고른 색과 선택값 없는 옛 저장본의 색은 남는다`, async (themeMode) => {
      const slot = colorSlots(platform).find((candidate) => candidate.role === "chat_send_button_color")!;
      const draft = { uploads: {}, remoteUploadRefs: {}, bubbleMarkers: {}, bubbleInsets: {}, bubbleStretch: {}, colors: { [slot.id]: "#123456" }, candidateSelections: {}, themeMode };
      const normalized = normalizeLegacyThemeDraft(platform, "basic", draft);
      expect(visibleColors(platform, normalized)[slot.id]).toBe("#123456");
    });
  }
});
