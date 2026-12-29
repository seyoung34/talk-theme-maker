import { findBestFile, getThemeFileSourceName } from "@/components/preview/previewResourceUtils";
import { slotEditFromRole } from "@/components/project/projectImporterHelpers";
import { autoMainPaletteCandidateId, buildBubbleTextRecommendations, buildMainPaletteRecommendations } from "@/lib/theme/autoColor";
import type { ThemeColorSeeds } from "@/lib/theme/colorSeeds";
import type { BubbleTextSource, ImageColorPalette } from "@/lib/theme/colorPalette";
import { readThemeImagePalette } from "@/components/project/themeImagePalette";
import { createThemeProjectAnalysis } from "@/lib/theme/project/diagnostics";
import { normalizeLegacyColorOverrides } from "@/lib/theme/project/legacyOverrides";
import { getInheritedColorSourceSlot, getResolvedColor, getSelectedUpload, type SlotCandidateSelections, type SlotColors, type SlotUploads } from "@/lib/theme/project/state";
import type { ThemeProjectFile } from "@/lib/theme/project/types";
import type { UserTemplateBubbleEdits } from "@/lib/theme/userTemplates";
import { getThemeSlots, getThemeTemplate, type ThemeAssetSlot, type ThemeTemplate, type ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemeMode } from "@/lib/theme/themeMode";
import type { ThemePlatform, ThemeResourceRole } from "@/lib/theme/types";
import type { CanonicalRole } from "@/lib/theme/role/registry";

/** 다크에서 사용자가 직접 정했으면 파생 슬롯의 입력이 되는 표면색. */
const darkFixedColorRoles = ["main_header_color", "tab_background", "chat_input_background_color", "passcode_background_color", "feature_primary_color"];

type AutoColorValues = {
  slots: ThemeAssetSlot[];
  template: ThemeTemplate;
  templateId: ThemeTemplateId;
  colors: SlotColors;
  candidateSelections: SlotCandidateSelections;
  /** 다크 테마(`ThemeDraft.themeMode`)면 자동 배색이 어두운 표면 기준 폴백을 쓴다. */
  themeMode?: ThemeMode;
  /** AI 결과가 준 배색 재료(`ThemeDraft.colorSeeds`). */
  colorSeeds?: ThemeColorSeeds;
  setBy?: Partial<Record<CanonicalRole, "auto" | "operator">>;
};

export type AutoColorPalettes = {
  mainActive: boolean;
  main: ImageColorPalette | null;
  chatActive: boolean;
  chat: ImageColorPalette | null;
  passcodeActive: boolean;
  passcode: ImageColorPalette | null;
  bubbleMe: ImageColorPalette | null;
  bubbleYou: ImageColorPalette | null;
};

/** 이미지가 없을 때 자동 배색의 기준이 되는 배경색. */
export function resolveAutoColorBackgrounds({ slots, template, templateId, colors, candidateSelections }: AutoColorValues) {
  const resolve = (role: ThemeResourceRole, fallback: string) => getResolvedColor(slots.find((slot) => slot.role === role), colors, candidateSelections, templateId, template, slots) ?? fallback;
  return { main: resolve("main_background_color", template.defaults.mainBackground), chat: resolve("chat_background_color", template.defaults.chatBackground) };
}

/** 자동 연동 슬롯이 가질 색. 편집기(`useProjectAutoColors`)와 갤러리 미리보기가 함께 쓴다. */
export function buildAutoColorRecommendations(values: AutoColorValues, palettes: AutoColorPalettes): Record<string, string> {
  const { slots, template, templateId, colors, candidateSelections, themeMode, colorSeeds } = values;
  const backgrounds = resolveAutoColorBackgrounds(values);
  const mainBackgroundSlot = slots.find((slot) => slot.role === "main_background_color");
  const isAuto = (slot: ThemeAssetSlot | undefined) => Boolean(slot && candidateSelections[slot.id] === autoMainPaletteCandidateId);

  let fixedColors: Partial<Record<string, string>> | undefined;
  if (themeMode === "dark") {
    fixedColors = {};
    for (const slot of slots) {
      if (slot.kind !== "color" || !darkFixedColorRoles.includes(slot.role) || isAuto(slot)) continue;
      const value = getResolvedColor(slot, colors, candidateSelections, templateId, template, slots);
      if (value) fixedColors[slot.role] = value;
    }
  }

  /** 자동도 연동도 아닌, 사용자(또는 AI의 override)가 정한 색. */
  const pinned = (role: ThemeResourceRole) => {
    const slot = slots.find((candidate) => candidate.role === role);
    if (!slot || isAuto(slot) || getInheritedColorSourceSlot(slot, colors, candidateSelections, templateId, template, slots)) return undefined;
    return getResolvedColor(slot, colors, candidateSelections, templateId, template, slots);
  };

  return {
    ...buildMainPaletteRecommendations(slots, {
      themeMode,
      fixedColors,
      imageActive: palettes.mainActive,
      palette: palettes.main,
      currentBackground: backgrounds.main,
      backgroundIsAuto: isAuto(mainBackgroundSlot),
      templateAccent: template.accent,
      chatImageActive: palettes.chatActive,
      chatPalette: palettes.chat,
      currentChatBackground: backgrounds.chat,
      passcodeImageActive: palettes.passcodeActive,
      passcodePalette: palettes.passcode,
      passcodeFixed: { background: pinned("passcode_background_color"), keypadBackground: pinned("passcode_keypad_background_color"), text: pinned("passcode_color") },
      seeds: colorSeeds,
    }),
    ...buildBubbleTextRecommendations(slots, {
      mePalette: palettes.bubbleMe,
      youPalette: palettes.bubbleYou,
      myBubbleSurface: template.defaults.myBubble,
      friendBubbleSurface: template.defaults.friendBubble,
    }),
  };
}

/** 자동 연동 슬롯에 계산한 색을 쓴다. 바뀐 것이 없으면 같은 객체를 돌려준다. */
export function applyAutoColorRecommendations(slots: ThemeAssetSlot[], colors: SlotColors, candidateSelections: SlotCandidateSelections, recommendations: Record<string, string>): SlotColors {
  const changed = slots.filter((slot) => slot.autoColorRecipe
    && candidateSelections[slot.id] === autoMainPaletteCandidateId
    && recommendations[slot.id]
    && colors[slot.id]?.toUpperCase() !== recommendations[slot.id].toUpperCase());
  if (!changed.length) return colors;
  return { ...colors, ...Object.fromEntries(changed.map((slot) => [slot.id, recommendations[slot.id]])) };
}

type StoredThemeColors = {
  platform: ThemePlatform;
  templateId: ThemeTemplateId;
  colors: SlotColors;
  candidateSelections: SlotCandidateSelections;
  uploads: SlotUploads;
  themeMode?: ThemeMode;
  colorSeeds?: ThemeColorSeeds;
  /** 저장한 말풍선 조정값. 글자 자리를 편집기와 같게 읽는다. */
  bubbleEdits?: Partial<UserTemplateBubbleEdits>;
  setBy?: Partial<Record<CanonicalRole, "auto" | "operator">>;
  /** 방금 조립한 AI 결과. 편집기도 옛 저장본 정리를 거치지 않고 그대로 연다. */
  isFreshResult?: boolean;
  /** 상태 메시지 색을 사용자가 정한 저장본. 편집기가 열 때와 같은 값을 넘긴다(`normalizeLegacyColorOverrides`). */
  keepsPickedDescription?: boolean;
  /** 내보내기에서 분석 실패 시 마지막 확정 색을 보존한다. */
  keepColorsOnPaletteError?: boolean;
};

/** 다크의 배경색은 자기 결과를 다시 입력으로 받는다. 편집기 effect가 멈추는 지점까지 같은 계산을 되풀이한다. */
const maxAutoColorPasses = 4;

/** 말풍선 분석에 넘길 글자 자리 재료. 편집기와 갤러리가 같은 값을 만든다. */
export function bubbleTextSource(file: ThemeProjectFile | undefined, platform: ThemePlatform, role: "bubble_me_1" | "bubble_you_1", slots: ThemeAssetSlot[], edits: Partial<UserTemplateBubbleEdits> = {}): BubbleTextSource | undefined {
  if (!file) return undefined;
  const edit = slotEditFromRole(role, slots, edits.geometry ?? {}, edits.markers ?? {}, edits.insets ?? {}, edits.stretch ?? {}, {});
  return { platform, name: getThemeFileSourceName(file), ...(edit ? { edit } : {}) };
}

/**
 * 저장된 색을 편집기가 실제로 보여 줄 색으로 바꾼다.
 *
 * 저장값(`colors`)만 읽으면 편집기와 달라진다. 자동 연동 슬롯은 편집기를 연 뒤에야 배경 이미지에서 다시 계산되기 때문이다.
 * 밝은 AI 결과는 엔진이 준 색(강조색 등)이 `colors`에 남은 채 선택은 자동이라, 갤러리에서만 제목·설명이 그 색으로 보였다.
 * 옛 슬롯 id도 편집기와 같은 함수로 승격한다. 입력은 바꾸지 않는다.
 */
export async function resolveEditorColors({ platform, templateId, uploads, themeMode, colorSeeds, isFreshResult, keepsPickedDescription, bubbleEdits, setBy, keepColorsOnPaletteError, ...stored }: StoredThemeColors): Promise<{ colors: SlotColors; candidateSelections: SlotCandidateSelections }> {
  const slots = getThemeSlots(platform);
  const template = getThemeTemplate(templateId);
  const normalized = isFreshResult ? { colors: stored.colors, candidateSelections: stored.candidateSelections } : normalizeLegacyColorOverrides(platform, stored.colors, stored.candidateSelections, { templateId, template, slots, keepsPickedDescription });
  const { candidateSelections } = normalized;
  if (!slots.some((slot) => slot.autoColorRecipe && candidateSelections[slot.id] === autoMainPaletteCandidateId)) return normalized;

  const analysis = createThemeProjectAnalysis(template, platform, slots, uploads, normalized.colors, candidateSelections);
  const values = { slots, template, templateId, candidateSelections, themeMode, colorSeeds, setBy };
  const files = {
    main: findBestFile(analysis, "main_background"),
    chat: findBestFile(analysis, "chat_background"),
    passcode: findBestFile(analysis, "passcode_background"),
    bubbleMe: findBestFile(analysis, "bubble_me_1"),
    bubbleYou: findBestFile(analysis, "bubble_you_1"),
  };
  if (keepColorsOnPaletteError) {
    const roles = ["main_background", "chat_background", "passcode_background", "bubble_me_1", "bubble_you_1"] as const;
    if (roles.some(role => {
      const selected = getSelectedUpload(slots.find(slot => slot.role === role), uploads, candidateSelections, slots);
      return selected?.catalog && !selected.file && !selected.catalog.previewUrl;
    })) return normalized;
  }
  try {
    const read = (source: ThemeProjectFile | undefined, backgroundColor?: string, bubble?: BubbleTextSource) => readPalette(source, backgroundColor, bubble, keepColorsOnPaletteError);
    const [main, chat, passcode] = await Promise.all([read(files.main), read(files.chat), read(files.passcode)]);
    let { colors } = normalized;
    for (let pass = 0; pass < maxAutoColorPasses; pass += 1) {
      const bubbleSurface = chat?.average ?? resolveAutoColorBackgrounds({ ...values, colors }).chat;
      const [bubbleMe, bubbleYou] = await Promise.all([
        read(files.bubbleMe, bubbleSurface, bubbleTextSource(files.bubbleMe, platform, "bubble_me_1", slots, bubbleEdits)),
        read(files.bubbleYou, bubbleSurface, bubbleTextSource(files.bubbleYou, platform, "bubble_you_1", slots, bubbleEdits)),
      ]);
      const palettes: AutoColorPalettes = { mainActive: Boolean(files.main), main, chatActive: Boolean(files.chat), chat, passcodeActive: Boolean(files.passcode), passcode, bubbleMe, bubbleYou };
      const next = applyAutoColorRecommendations(slots, colors, candidateSelections, buildAutoColorRecommendations({ ...values, colors }, palettes));
      if (next === colors) break;
      colors = next;
    }
    return { colors, candidateSelections };
  } catch (error) {
    // 받지 못한 이미지로 추측하지 않는다. 편집기가 마지막으로 저장한 색이 더 가깝다.
    console.warn("Preview colors could not be recalculated.", error);
    return normalized;
  }
}

async function readPalette(source: ThemeProjectFile | undefined, backgroundColor?: string, bubble?: BubbleTextSource, keepColorsOnError?: boolean): Promise<ImageColorPalette | null> {
  if (!source) return null;
  const palette = readThemeImagePalette(source, backgroundColor, bubble);
  return keepColorsOnError ? palette : palette.catch(() => null);
}
