import { describe, expect, it, vi } from "vitest";
import fixture from "@/lib/theme/engineResult/fixtures/fake-provider-result.json";
import { resolveEditorColors } from "@/components/project/autoColorRecommendations";
import { autoMainPaletteCandidateId } from "@/lib/theme/autoColor";
import { listSlotAssetPaths, parseEngineResultManifest, type EngineResultManifest } from "@/lib/theme/engineResult/manifest";
import { engineResultToRoleDraft } from "@/lib/theme/engineResult/toRoleDraft";
import { normalizeLegacyThemeDraft } from "@/lib/theme/project/legacyOverrides";
import { getResolvedColor, type SlotCandidateSelections, type SlotColors } from "@/lib/theme/project/state";
import { fillDefaultSelections } from "@/lib/theme/role/editorState";
import { projectDraftToPlatform } from "@/lib/theme/role/projection";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";

// node에서는 템플릿 기본 이미지를 읽을 수 없다. 분석 결과 없이도 자동 배색은 끝까지 돈다.
vi.mock("@/lib/theme/colorPalette", async (original) => ({ ...await original<typeof import("@/lib/theme/colorPalette")>(), extractThemeImagePalette: vi.fn(async () => null) }));

const platforms: ThemePlatform[] = ["ios", "android"];

function loadDark(): EngineResultManifest {
  const value = structuredClone(fixture) as unknown as { plan: { mode?: string } };
  value.plan.mode = "dark";
  const result = parseEngineResultManifest(value);
  if (!result.ok) throw new Error(result.issues.join("\n"));
  return result.manifest;
}

/** AI 다크 결과를 적용해 편집기가 처음 보여 주는 상태. 이미지 분석은 node에서 할 수 없어 업로드는 비운다. */
async function applyDark(platform: ThemePlatform) {
  const manifest = loadDark();
  const sizes = new Map(manifest.assets.map((asset) => [asset.path, asset.bytes]));
  const files = new Map(platforms.flatMap((p) => listSlotAssetPaths(manifest, p)).map((path) => [path, new Blob([new Uint8Array(sizes.get(path) ?? 0)])]));
  const result = engineResultToRoleDraft(manifest, files, { activePlatform: platform });
  if (!result.ok) throw new Error(result.issues.join("\n"));
  const view = projectDraftToPlatform(fillDefaultSelections(result.draft, "basic", platform), platform).draft;
  const resolved = await resolveEditorColors({ platform, templateId: "basic", uploads: {}, colors: view.colors, candidateSelections: view.candidateSelections, themeMode: view.themeMode, isFreshResult: true });
  return { ...view, uploads: {}, ...resolved };
}

/** 저장한 값을 편집기가 다시 열 때의 경로(정리 → 자동 배색). */
async function reopen(platform: ThemePlatform, saved: Awaited<ReturnType<typeof applyDark>>) {
  const normalized = normalizeLegacyThemeDraft(platform, "basic", saved);
  const resolved = await resolveEditorColors({ platform, templateId: "basic", uploads: {}, colors: normalized.colors, candidateSelections: normalized.candidateSelections, themeMode: normalized.themeMode, isFreshResult: true });
  return { ...normalized, ...resolved };
}

function visibleColors(platform: ThemePlatform, { colors, candidateSelections }: { colors: SlotColors; candidateSelections: SlotCandidateSelections }) {
  const slots = getThemeSlots(platform);
  const template = getThemeTemplate("basic");
  return Object.fromEntries(slots.filter((slot) => slot.kind === "color").map((slot) => [slot.id, getResolvedColor(slot, colors, candidateSelections, "basic", template, slots)]));
}

describe("AI 다크 테마 저장 후 다시 열기", () => {
  for (const platform of platforms) {
    it(`${platform}: 화면에 보이는 색이 바뀌지 않는다`, async () => {
      const applied = await applyDark(platform);
      const once = await reopen(platform, applied);
      expect(visibleColors(platform, once)).toEqual(visibleColors(platform, applied));
      expect(visibleColors(platform, await reopen(platform, once))).toEqual(visibleColors(platform, applied));
    });

    it(`${platform}: 레시피 없는 슬롯에 자동 표시를 남겨 저장한 기존 다크 테마도 색을 지킨다`, async () => {
      const applied = await applyDark(platform);
      const candidateSelections = { ...applied.candidateSelections };
      for (const slot of getThemeSlots(platform)) {
        if (slot.kind === "color" && !slot.autoColorRecipe && applied.colors[slot.id]) candidateSelections[slot.id] = autoMainPaletteCandidateId;
      }
      const saved = { ...applied, candidateSelections };
      const once = await reopen(platform, saved);
      expect(visibleColors(platform, once)).toEqual(visibleColors(platform, applied));
      expect(visibleColors(platform, await reopen(platform, once))).toEqual(visibleColors(platform, applied));
    });

    it(`${platform}: 라이트 저장본의 옛 자동 표시는 지금처럼 정리한다`, () => {
      const slot = getThemeSlots(platform).find((candidate) => candidate.role === "chat_send_button_color")!;
      const draft = { uploads: {}, remoteUploadRefs: {}, bubbleMarkers: {}, bubbleInsets: {}, bubbleStretch: {}, colors: { [slot.id]: "#123456" }, candidateSelections: { [slot.id]: autoMainPaletteCandidateId } };
      for (const themeMode of [undefined, "light" as const]) {
        const normalized = normalizeLegacyThemeDraft(platform, "basic", { ...draft, themeMode });
        expect(normalized.colors[slot.id]).toBeUndefined();
        expect(normalized.candidateSelections[slot.id]).toBeUndefined();
      }
    });
  }
});
