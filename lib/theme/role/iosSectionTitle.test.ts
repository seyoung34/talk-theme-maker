// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import fixture from "@/lib/theme/engineResult/fixtures/fake-provider-result.json";
import { listSlotAssetPaths, parseEngineResultManifest } from "@/lib/theme/engineResult/manifest";
import { engineResultToRoleDraft } from "@/lib/theme/engineResult/toRoleDraft";
import { autoMainPaletteCandidateId, autoToneCandidateId } from "@/lib/theme/autoColor";
import { buildIosThemeExportFiles } from "@/lib/theme/ios/export";
import { createEmptyThemeDraft, type ThemeDraft } from "@/lib/theme/project/draft";
import { isDescriptionPickedByUser, normalizeLegacyThemeDraft } from "@/lib/theme/project/legacyOverrides";
import { getInitialSlotCandidateSelections, getResolvedColor, type SlotCandidateSelections, type SlotColors } from "@/lib/theme/project/state";
import { createMirrorSignature, readRoleDraftFromRecord } from "@/lib/theme/role/persistence";
import { createEmptyRoleDraft, projectDraftToPlatform, resolveProjectedColor, type RoleDraft } from "@/lib/theme/role/projection";
import { mergeSystemVariantViews } from "@/lib/theme/role/systemVariantMerge";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";

/**
 * iOS 섹션 제목 색 슬롯이 나중에 생기면서 필요해진 호환 규칙.
 * 이 슬롯이 없던 iOS는 상태 메시지 색을 함께 썼고, Android는 같은 role을 따로 갖고 있었다.
 */
const section = "ios-main-section-title-color";
const androidSection = "android-main-section-title-color";
const description = "ios-main-description-color";
const template = getThemeTemplate("basic");
const iosSlots = getThemeSlots("ios");

const draftOf = (colors: SlotColors, candidateSelections: SlotCandidateSelections = {}): ThemeDraft => ({ ...createEmptyThemeDraft(), colors, candidateSelections });

function resolved(id: string, colors: SlotColors, selections: SlotCandidateSelections = {}) {
  return getResolvedColor(iosSlots.find((slot) => slot.id === id), colors, selections, "basic", template, iosSlots)?.toUpperCase();
}

async function exportedSectionColor(colors: SlotColors, selections: SlotCandidateSelections) {
  const [file] = await buildIosThemeExportFiles({
    analysis: { summary: { platform: "ios", rootName: "Test", screens: [], resourceCount: 0, diagnosticsCount: 0 }, files: [], resources: [], diagnostics: [] },
    template, templateId: "basic", slots: iosSlots.filter((slot) => slot.kind === "color"), uploads: {}, colors, selections, bubbleEditsBySlotId: {},
  });
  if (!("blob" in file)) throw new Error("테마 CSS 파일이 없습니다.");
  const css = await file.blob.text();
  return css.match(/SectionTitleStyle-Main\s*\{[^}]*?-ios-text-color:\s*([^;]+);/)?.[1].toUpperCase();
}

describe("S1: 값이 없는 iOS 섹션 제목은 상태 메시지 색을 쓴다", () => {
  it.each([
    ["슬롯을 모르던 저장본", { [description]: "#D6336C" }, { [description]: `${description}:base` }, "#D6336C"],
    ["자동이지만 아직 계산 전", { [description]: "#D6336C" }, { [description]: `${description}:base`, [section]: autoMainPaletteCandidateId }, "#D6336C"],
    ["자기 색이 있으면 그 색", { [description]: "#D6336C", [section]: "#FFCC00" }, { [section]: `${section}:base` }, "#FFCC00"],
  ])("%s: 편집기와 내보내기가 같다", async (_name, colors, selections, expected) => {
    expect(resolved(section, colors, selections)).toBe(expected);
    expect(await exportedSectionColor(colors, selections)).toBe(expected);
  });

  it("기본값을 직접 고른 선택은 슬롯 기본값이다", () => {
    const base = resolved(section, {}, { [section]: `${section}:base` });
    expect(resolved(section, { [description]: "#D6336C" }, { [section]: `${section}:base` })).toBe(base);
    expect(base).not.toBe("#D6336C");
  });
});

describe("S2·S3: 엔진 결과", () => {
  function engineDraft(active: ThemePlatform, mutate?: (value: { slots: Record<ThemePlatform, Array<Record<string, unknown>>> }) => void) {
    const value = structuredClone(fixture) as unknown as { slots: Record<ThemePlatform, Array<Record<string, unknown>>> };
    mutate?.(value);
    const parsed = parseEngineResultManifest(value);
    if (!parsed.ok) throw new Error(parsed.issues.join("\n"));
    const { manifest } = parsed;
    const sizes = new Map(manifest.assets.map((asset) => [asset.path, asset.bytes]));
    const files = new Map((["ios", "android"] as const).flatMap((platform) => listSlotAssetPaths(manifest, platform)).map((path) => [path, new Blob([new Uint8Array(sizes.get(path) ?? 0)])]));
    const result = engineResultToRoleDraft(manifest, files, { activePlatform: active });
    if (!result.ok) throw new Error(result.issues.join("\n"));
    return result;
  }
  const paintAndroid = (value: { slots: Record<ThemePlatform, Array<Record<string, unknown>>> }) => {
    Object.assign(value.slots.android.find((slot) => slot.slotId === androidSection)!, { hex: "#ffcc00" });
  };

  it.each(["ios", "android"] as const)("iOS 슬롯이 없는 옛 결과를 %s로 열어도 두 플랫폼이 Android 색을 쓴다", (active) => {
    const { draft, report } = engineDraft(active, paintAndroid);
    expect(draft.colors.main_section_title_color).toBe("#ffcc00");
    expect(projectDraftToPlatform(draft, "ios").draft.colors[section]).toBe("#ffcc00");
    expect(projectDraftToPlatform(draft, "android").draft.colors[androidSection]).toBe("#ffcc00");
    expect(report.mergeConflicts).toEqual([]);
    expect(draft.shadow).toBeUndefined();
  });

  it("iOS 슬롯이 있는 새 결과도 연다", () => {
    const { draft, report } = engineDraft("ios", (value) => {
      paintAndroid(value);
      value.slots.ios.push({ ...value.slots.android.find((slot) => slot.slotId === androidSection)!, slotId: section, platform: "ios" });
    });
    expect(draft.colors.main_section_title_color).toBe("#ffcc00");
    expect(report.mergeConflicts).toEqual([]);
  });
});

describe("S4: 슬롯을 모르던 앱이 쓴 iOS 저장본", () => {
  const roleDraft = (color?: string): RoleDraft => {
    const draft = createEmptyRoleDraft();
    draft.colors.main_description_color = "#6D7072";
    if (color) {
      draft.colors.main_section_title_color = color;
      draft.selections.main_section_title_color = "main_section_title_color:base";
    }
    return draft;
  };
  const picked = draftOf({ [description]: "#D6336C" }, { [description]: `${description}:base` });
  const auto = draftOf({ [description]: "#D6336C" }, { [description]: autoMainPaletteCandidateId });
  const read = (extra: Partial<Parameters<typeof readRoleDraftFromRecord>[0]>) => {
    const result = readRoleDraftFromRecord({ platform: "ios", templateId: "basic", draft: picked, ...extra });
    if (!result.ok) throw new Error("unreadable");
    return result;
  };

  it("구버전이 최상위를 고쳐 써도(서명 불일치) 정본의 Android 색이 남는다", () => {
    const result = read({ schema: 2, mirrorSig: "stale", roleDraft: roleDraft("#FFCC00") });
    expect(result.via).toBe("merged");
    expect(result.roleDraft.colors.main_section_title_color).toBe("#FFCC00");
    expect(resolveProjectedColor(result.roleDraft, "main_section_title_color", "#000000", "ios")).toBe("#FFCC00");
  });

  it("정본이 보조 레코드에만 있어도 남는다", () => {
    expect(read({ sideRoleDraft: roleDraft("#FFCC00") }).roleDraft.colors.main_section_title_color).toBe("#FFCC00");
  });

  it("서명이 맞으면 정본을 그대로 쓰고, 비어 있는 섹션 제목만 직접 고른 상태 메시지 색으로 채운다", () => {
    const withColor = roleDraft("#FFCC00");
    expect(read({ schema: 2, mirrorSig: createMirrorSignature(picked), roleDraft: withColor }).roleDraft).toBe(withColor);
    const empty = roleDraft();
    expect(read({ schema: 2, mirrorSig: createMirrorSignature(picked), roleDraft: empty }).roleDraft.colors.main_section_title_color).toBe("#D6336C");
    expect(empty.colors.main_section_title_color).toBeUndefined();
    expect(read({ draft: auto, schema: 2, mirrorSig: createMirrorSignature(auto), roleDraft: empty }).roleDraft).toBe(empty);
  });

  it("지금 앱에서 색을 지운 저장본은 옛 정본 색을 되살리지 않는다", () => {
    const cleared = draftOf({}, { [section]: autoMainPaletteCandidateId });
    expect(read({ draft: cleared, schema: 2, mirrorSig: "stale", roleDraft: roleDraft("#FFCC00") }).roleDraft.colors.main_section_title_color).toBeUndefined();
  });
});

describe("결정 1: 직접 고른 상태 메시지 색만 섹션 제목에 복사한다", () => {
  const open = (draft: ThemeDraft, keepsPickedDescription = true) => normalizeLegacyThemeDraft("ios", "basic", draft, { keepsPickedDescription });

  it("직접 고른 색은 복사하고 고정한다", () => {
    const result = open(draftOf({ [description]: "#D6336C" }, { [description]: `${description}:base` }));
    expect(result.colors[section]).toBe("#D6336C");
    expect(result.candidateSelections[section]).toBe(`${section}:base`);
  });

  it.each([["자동", autoMainPaletteCandidateId], ["추천 톤", autoToneCandidateId], ["선택 기록 없음", undefined]])("%s 색은 복사하지 않는다", (_name, selection) => {
    const result = open(draftOf({ [description]: "#D6336C" }, selection ? { [description]: selection } : {}));
    expect(result.colors[section]).toBeUndefined();
    expect(result.candidateSelections[section]).toBe(autoMainPaletteCandidateId);
  });

  it("새 저장본·Android·시스템 템플릿은 건드리지 않는다", () => {
    const values = { [description]: `${description}:base` };
    expect(open(draftOf({ [description]: "#D6336C" }, { ...values, [section]: autoMainPaletteCandidateId })).colors[section]).toBeUndefined();
    expect(open(draftOf({ [description]: "#D6336C" }, values), false).colors[section]).toBeUndefined();
    const android = draftOf({ "android-main-description-color": "#D6336C" }, { "android-main-description-color": "android-main-description-color:base" });
    expect(normalizeLegacyThemeDraft("android", "basic", android, { keepsPickedDescription: true }).colors).toEqual(android.colors);
  });

  it("시스템 템플릿에서 시작한 작업은 직접 바꾼 표시가 있을 때만 사용자의 색으로 본다", () => {
    expect(isDescriptionPickedByUser({ mode: "user", fromSystemTemplate: false })).toBe(true);
    expect(isDescriptionPickedByUser({ mode: "user", fromSystemTemplate: true })).toBe(false);
    expect(isDescriptionPickedByUser({ mode: "user", fromSystemTemplate: true, setBy: { main_description_color: "operator" } })).toBe(true);
    expect(isDescriptionPickedByUser({ mode: "admin", fromSystemTemplate: false })).toBe(false);
  });
});

describe("결정 2: Android 섹션 제목 색이 있는 시스템 템플릿은 iOS도 그 색을 쓴다", () => {
  const selections = (platform: ThemePlatform) => getInitialSlotCandidateSelections(getThemeSlots(platform), "basic", template);
  const android = { platform: "android" as const, view: draftOf({ [androidSection]: "#FFCC00" }, { ...selections("android"), [androidSection]: `${androidSection}:base` }) };
  const ios = { platform: "ios" as const, view: draftOf({ [description]: "#6D7072" }, selections("ios")) };

  it.each([["iOS", ios, android], ["Android", android, ios]])("%s로 열어도 같고 충돌로 보고하지 않는다", (_name, active, other) => {
    const merged = mergeSystemVariantViews({ templateId: "basic", active, other });
    expect(projectDraftToPlatform(merged.roleDraft, "ios").draft.colors[section]).toBe("#FFCC00");
    expect(projectDraftToPlatform(merged.roleDraft, "android").draft.colors[androidSection]).toBe("#FFCC00");
    expect(merged.conflicts.filter((conflict) => conflict.role === "main_section_title_color")).toEqual([]);
  });

  it("iOS 행이 따로 정한 색이 있으면 iOS로 열 때 그 색을 지킨다", () => {
    const own = { ...ios, view: draftOf({ [section]: "#123456" }, { ...selections("ios"), [section]: `${section}:base` }) };
    const merged = mergeSystemVariantViews({ templateId: "basic", active: own, other: android });
    expect(projectDraftToPlatform(merged.roleDraft, "ios").draft.colors[section]).toBe("#123456");
  });
});
