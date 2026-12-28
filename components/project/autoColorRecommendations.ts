import { findBestFile } from "@/components/preview/previewResourceUtils";
import { autoMainPaletteCandidateId, buildBubbleTextRecommendations, buildMainPaletteRecommendations } from "@/lib/theme/autoColor";
import { extractThemeImagePalette, type ImageColorPalette } from "@/lib/theme/colorPalette";
import { createThemeProjectAnalysis } from "@/lib/theme/project/diagnostics";
import { normalizeLegacyColorOverrides } from "@/lib/theme/project/legacyOverrides";
import { getResolvedColor, type SlotCandidateSelections, type SlotColors, type SlotUploads } from "@/lib/theme/project/state";
import type { ThemeProjectFile } from "@/lib/theme/project/types";
import { getThemeSlots, getThemeTemplate, type ThemeAssetSlot, type ThemeTemplate, type ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemeMode } from "@/lib/theme/themeMode";
import type { ThemePlatform, ThemeResourceRole } from "@/lib/theme/types";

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
  const { slots, template, templateId, colors, candidateSelections, themeMode } = values;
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
  /** 방금 조립한 AI 결과. 편집기도 옛 저장본 정리를 거치지 않고 그대로 연다. */
  isFreshResult?: boolean;
  /** 상태 메시지 색을 사용자가 정한 저장본. 편집기가 열 때와 같은 값을 넘긴다(`normalizeLegacyColorOverrides`). */
  keepsPickedDescription?: boolean;
};

/** 다크의 배경색은 자기 결과를 다시 입력으로 받는다. 편집기 effect가 멈추는 지점까지 같은 계산을 되풀이한다. */
const maxAutoColorPasses = 4;

/**
 * 저장된 색을 편집기가 실제로 보여 줄 색으로 바꾼다.
 *
 * 저장값(`colors`)만 읽으면 편집기와 달라진다. 자동 연동 슬롯은 편집기를 연 뒤에야 배경 이미지에서 다시 계산되기 때문이다.
 * 밝은 AI 결과는 엔진이 준 색(강조색 등)이 `colors`에 남은 채 선택은 자동이라, 갤러리에서만 제목·설명이 그 색으로 보였다.
 * 옛 슬롯 id도 편집기와 같은 함수로 승격한다. 입력은 바꾸지 않는다.
 */
export async function resolveEditorColors({ platform, templateId, uploads, themeMode, isFreshResult, keepsPickedDescription, ...stored }: StoredThemeColors): Promise<{ colors: SlotColors; candidateSelections: SlotCandidateSelections }> {
  const slots = getThemeSlots(platform);
  const template = getThemeTemplate(templateId);
  const normalized = isFreshResult ? { colors: stored.colors, candidateSelections: stored.candidateSelections } : normalizeLegacyColorOverrides(platform, stored.colors, stored.candidateSelections, { templateId, template, slots, keepsPickedDescription, themeMode });
  const { candidateSelections } = normalized;
  if (!slots.some((slot) => slot.autoColorRecipe && candidateSelections[slot.id] === autoMainPaletteCandidateId)) return normalized;

  const analysis = createThemeProjectAnalysis(template, platform, slots, uploads, normalized.colors, candidateSelections);
  const values = { slots, template, templateId, candidateSelections, themeMode };
  const files = {
    main: findBestFile(analysis, "main_background"),
    chat: findBestFile(analysis, "chat_background"),
    passcode: findBestFile(analysis, "passcode_background"),
    bubbleMe: findBestFile(analysis, "bubble_me_1"),
    bubbleYou: findBestFile(analysis, "bubble_you_1"),
  };
  try {
    const [main, chat, passcode] = await Promise.all([readPalette(files.main), readPalette(files.chat), readPalette(files.passcode)]);
    const bubbleSurface = chat?.average ?? resolveAutoColorBackgrounds({ ...values, colors: normalized.colors }).chat;
    const [bubbleMe, bubbleYou] = await Promise.all([readPalette(files.bubbleMe, bubbleSurface), readPalette(files.bubbleYou, bubbleSurface)]);
    const palettes: AutoColorPalettes = { mainActive: Boolean(files.main), main, chatActive: Boolean(files.chat), chat, passcodeActive: Boolean(files.passcode), passcode, bubbleMe, bubbleYou };
    let { colors } = normalized;
    for (let pass = 0; pass < maxAutoColorPasses; pass += 1) {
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

/** 카드를 구운 뒤 모달을 열 때 같은 파일을 다시 디코딩하지 않는다. */
const palettesByFile = new WeakMap<File, Map<string, Promise<ImageColorPalette | null>>>();

async function readPalette(source: ThemeProjectFile | undefined, backgroundColor?: string): Promise<ImageColorPalette | null> {
  if (!source) return null;
  const extract = () => extractThemeImagePalette(source, backgroundColor ? { backgroundColor } : undefined);
  if (!source.file) return extract();
  const key = backgroundColor ?? "";
  const cached = palettesByFile.get(source.file) ?? new Map<string, Promise<ImageColorPalette | null>>();
  palettesByFile.set(source.file, cached);
  // 받아 둔 파일을 분석하지 못하는 것은 편집기에서도 같다. 편집기처럼 이미지 없이 계산한다.
  const palette = cached.get(key) ?? extract().catch(() => null);
  cached.set(key, palette);
  return palette;
}
