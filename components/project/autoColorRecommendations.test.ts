// @vitest-environment happy-dom
import { useState } from "react";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ThemeProjectFile } from "@/lib/theme/project/types";

const palettes: Record<string, string> = { main_background: "#DBEAF2", chat_background: "#203040", bubble: "#FFE066" };
const extractThemeImagePalette = vi.hoisted(() => vi.fn());
vi.mock("@/lib/theme/colorPalette", () => ({ extractThemeImagePalette }));

import { applyAutoColorRecommendations, resolveEditorColors } from "@/components/project/autoColorRecommendations";
import { useProjectAutoColors } from "@/components/project/hooks/useProjectAutoColors";
import { createRecordPreviewVisual, emptyPreviewRecord, withEditorColors, type PreviewRecord } from "@/components/template/userTemplateVisual";
import { autoMainPaletteCandidateId, autoToneCandidateId } from "@/lib/theme/autoColor";
import { applyDraftCommand } from "@/lib/theme/project/draftCommands";
import { createEmptyThemeDraft } from "@/lib/theme/project/draft";
import { assembleEngineResultForEditor } from "@/lib/theme/engineResult/applyToEditor";
import { loadFixtureEngineResult } from "@/lib/theme/engineResult/client";
import { createThemeProjectAnalysis } from "@/lib/theme/project/diagnostics";
import { getResolvedColor, type SlotCandidateSelections, type SlotColors } from "@/lib/theme/project/state";
import { createEmptyRoleDraft } from "@/lib/theme/role/projection";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";

const template = getThemeTemplate("basic");
const slotId = (platform: ThemePlatform, role: string) => getThemeSlots(platform).find((slot) => slot.role === role)!.id;

beforeEach(() => {
  extractThemeImagePalette.mockReset().mockImplementation(async (file: ThemeProjectFile) => {
    const color = file.path.match(/bubble/i) ? palettes.bubble : file.path.match(/chat/i) ? palettes.chat_background : palettes.main_background;
    return { representative: color, average: color, top: color, bottom: color, accent: "#E03131" };
  });
});

async function aiRecord(platform: ThemePlatform, themeMode?: "light" | "dark"): Promise<PreviewRecord> {
  const { manifest, files } = await loadFixtureEngineResult();
  if (themeMode) manifest.plan.mode = themeMode;
  const assembled = await assembleEngineResultForEditor(manifest, files, { activePlatform: platform, templateId: "basic", composeBubbles: async (draft) => ({ ok: true, draft }) });
  if (!assembled.ok) throw new Error(assembled.issues.join());
  const { colors, uploads, candidateSelections } = assembled.platformView;
  return { ...emptyPreviewRecord(platform), colors, uploads, candidateSelections, themeMode: assembled.roleDraft.themeMode, isFreshResult: true };
}

/** 편집기가 이 저장본을 열고 자동 색상이 멈춘 뒤의 색. */
async function editorColors(record: PreviewRecord) {
  const slots = getThemeSlots(record.platform);
  const { result } = renderHook(() => {
    const [colors, setColors] = useState(record.colors);
    const [candidateSelections, setCandidateSelections] = useState(record.candidateSelections);
    const analysis = createThemeProjectAnalysis(template, record.platform, slots, record.uploads, colors, candidateSelections);
    useProjectAutoColors({ activeTemplate: template, analysis, candidateSelections, colors, platform: record.platform, setCandidateSelections, setColors, slots, templateId: "basic", themeMode: record.themeMode });
    return colors;
  });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
  return result.current;
}

describe.each(["android", "ios"] as const)("갤러리 미리보기 색 (%s)", (platform) => {
  it("밝은 AI 결과의 엔진 색 대신 편집기가 계산하는 색으로 제목·설명을 그린다", async () => {
    const stored = await aiRecord(platform);
    // 저장값에는 엔진의 색이 남아 있고 선택은 자동이다. 이 색을 그대로 그리던 것이 버그였다.
    expect(stored.candidateSelections[slotId(platform, "main_title_color")]).toBe(autoMainPaletteCandidateId);
    expect(createRecordPreviewVisual(stored).titleColor.toUpperCase()).toBe("#FFFFFF");

    const resolved = await withEditorColors(stored);
    const editor = createRecordPreviewVisual({ ...stored, colors: await editorColors(stored) });
    const { titleColor, descriptionColor, paragraphColor, sectionTitleColor, mainHeaderForegroundColor, friendBubbleTextColor } = createRecordPreviewVisual(resolved);
    expect({ titleColor, descriptionColor, paragraphColor, sectionTitleColor, mainHeaderForegroundColor, friendBubbleTextColor }).toEqual({
      titleColor: editor.titleColor, descriptionColor: editor.descriptionColor, paragraphColor: editor.paragraphColor,
      sectionTitleColor: editor.sectionTitleColor, mainHeaderForegroundColor: editor.mainHeaderForegroundColor, friendBubbleTextColor: editor.friendBubbleTextColor,
    });
    expect(titleColor.toUpperCase()).not.toBe("#FFFFFF");
    // 편집기에 넘길 원본은 그대로다.
    expect(createRecordPreviewVisual(stored).titleColor.toUpperCase()).toBe("#FFFFFF");
  });

  it.each(["light", "dark"] as const)("모든 색이 편집기에서 멈춘 값과 같다 (%s)", async (mode) => {
    const stored = await aiRecord(platform, mode);
    if (mode === "dark") stored.candidateSelections[slotId(platform, "main_background_color")] = autoMainPaletteCandidateId;
    const resolved = await resolveEditorColors(stored);
    const slots = getThemeSlots(platform).filter((slot) => slot.kind === "color");
    // 파생 색은 저장본 정리에서 값이 빠지고 기준 슬롯을 따라간다. 화면에 닿는 해석 결과끼리 비교한다.
    const shown = (colors: SlotColors, selections: SlotCandidateSelections) => Object.fromEntries(slots.map((slot) => [slot.id, getResolvedColor(slot, colors, selections, "basic", template, getThemeSlots(platform))?.toUpperCase()]));
    expect(shown(resolved.colors, resolved.candidateSelections)).toEqual(shown(await editorColors(stored), stored.candidateSelections));
  });

  it("직접 고른 색은 그대로 둔다", async () => {
    const id = slotId(platform, "main_title_color");
    const record = { ...emptyPreviewRecord(platform), colors: { [id]: "#D6336C" }, candidateSelections: { [id]: `${id}:base` } };
    expect(createRecordPreviewVisual(await withEditorColors(record)).titleColor.toUpperCase()).toBe("#D6336C");
  });
  it("자동 선택한 색은 operator 이력과 관계없이 계속 갱신하며 직접 고른 색은 유지한다", () => {
    const id = slotId(platform, "main_title_color");
    const slots = getThemeSlots(platform);
    const ctx = { slots, templateId: "basic" as const, template, platform, now: 1 };
    const base = createEmptyThemeDraft();
    const linked = applyDraftCommand(base, { type: "apply-auto-colors", values: { [id]: "#111111" } }, ctx).draft;
    const selected = applyDraftCommand(base, { type: "select-candidate", slotId: id, candidateId: autoMainPaletteCandidateId }, ctx).draft;
    for (const draft of [linked, selected]) {
      expect(draft.setBy?.main_title_color).toBe("operator");
      expect(applyAutoColorRecommendations(slots, draft.colors, draft.candidateSelections, { [id]: "#EEEEEE" })[id]).toBe("#EEEEEE");
    }
    const pinned = applyDraftCommand(linked, { type: "set-color", slotId: id, value: "#D6336C" }, ctx).draft;
    expect(applyAutoColorRecommendations(slots, pinned.colors, pinned.candidateSelections, { [id]: "#EEEEEE" })[id]).toBe("#D6336C");
    expect(applyAutoColorRecommendations(slots, { [id]: "#123456" }, { [id]: autoToneCandidateId }, { [id]: "#EEEEEE" })[id]).toBe("#123456");
  });
  it("다크 배경 자동 색 계산은 operator 이력과 무관하다", async () => {
    const background = slotId(platform, "main_background_color");
    const record = { ...emptyPreviewRecord(platform), themeMode: "dark" as const, colors: { [background]: "#123456" }, candidateSelections: { [background]: autoMainPaletteCandidateId }, isFreshResult: true };
    const normal = await resolveEditorColors(record);
    const touched = await resolveEditorColors({ ...record, setBy: { main_background_color: "operator" } });
    expect(touched).toEqual(normal);
  });
});

describe("iOS 섹션 제목 슬롯이 없던 저장본", () => {
  const description = slotId("ios", "main_description_color");
  const shown = async (record: PreviewRecord) => createRecordPreviewVisual(await withEditorColors(record));

  it("직접 고른 상태 메시지 색은 갤러리에서도 섹션 제목에 남는다", async () => {
    const visual = await shown({ ...emptyPreviewRecord("ios"), colors: { [description]: "#D6336C" }, candidateSelections: { [description]: `${description}:base` } });
    expect(visual.sectionTitleColor.toUpperCase()).toBe("#D6336C");
  });

  it("시스템 템플릿을 고치던 작업의 상태 메시지 색은 복사본으로 굳히지 않는다", async () => {
    const record = { ...emptyPreviewRecord("ios"), colors: { [description]: "#D6336C" }, candidateSelections: { [description]: `${description}:base` }, keepsPickedDescription: false };
    const resolved = await withEditorColors(record);
    expect(resolved.candidateSelections[slotId("ios", "main_section_title_color")]).toBe(autoMainPaletteCandidateId);
    expect(resolved.colors[slotId("ios", "main_section_title_color")]).not.toBe("#D6336C");
  });

  it("같은 저장본에 Android 색이 있으면 그 색을 쓴다", async () => {
    vi.stubEnv("NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED", "1");
    const roleDraft = createEmptyRoleDraft();
    roleDraft.colors.main_section_title_color = "#FFCC00";
    roleDraft.selections.main_section_title_color = "main_section_title_color:base";
    const visual = await shown({ ...emptyPreviewRecord("ios"), colors: { [description]: "#D6336C" }, candidateSelections: { [description]: `${description}:base` }, roleDraft });
    vi.unstubAllEnvs();
    expect(visual.sectionTitleColor.toUpperCase()).toBe("#FFCC00");
  });
});

it("받지 못한 원격 이미지는 편집기와 같은 폴백 색을 쓴다", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  extractThemeImagePalette.mockRejectedValue(new Error("offline"));
  const image = slotId("android", "main_background");
  const title = slotId("android", "main_title_color");
  const uploads = { [image]: [{ id: "bg", catalog: { assetId: "a", previewUrl: "https://signed/bg.png" }, source: "catalog" }] } as never;
  const stored = { ...emptyPreviewRecord("android"), uploads, colors: { [title]: "#123456" }, candidateSelections: { [image]: "bg" } };
  const resolved = await resolveEditorColors(stored);
  const editor = await editorColors({ ...stored, colors: resolved.colors, candidateSelections: resolved.candidateSelections });
  expect(resolved.colors).toEqual(editor);
});

it("iOS 헤더에는 배경을 칠하지 않는다", () => {
  expect(createRecordPreviewVisual(emptyPreviewRecord("ios")).mainHeaderColor).toBe("transparent");
  expect(createRecordPreviewVisual(emptyPreviewRecord("android")).mainHeaderColor).not.toBe("transparent");
});
