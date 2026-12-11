"use client";

import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { buildSlotContrastWarnings } from "@/components/project/slotContrast";
import { getResolvedColor, type SlotCandidateSelections, type SlotColors } from "@/components/project/projectModel";
import { findBestFile, themeFileRemoteIdentity } from "@/components/preview/previewResourceUtils";
import { autoMainPaletteCandidateId, buildBubbleTextRecommendations, buildMainPaletteRecommendations } from "@/lib/theme/autoColor";
import { extractThemeImagePalette, type ImageColorPalette } from "@/lib/theme/colorPalette";
import type { ThemeProjectAnalysis, ThemeProjectFile } from "@/lib/theme/project/types";
import type { ThemeAssetSlot, ThemeTemplate, ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemeMode } from "@/lib/theme/themeMode";
import type { ThemePlatform } from "@/lib/theme/types";

type UseProjectAutoColorsOptions = {
  activeTemplate: ThemeTemplate;
  analysis: ThemeProjectAnalysis;
  candidateSelections: SlotCandidateSelections;
  colors: SlotColors;
  platform: ThemePlatform;
  setCandidateSelections: Dispatch<SetStateAction<SlotCandidateSelections>>;
  setColors: Dispatch<SetStateAction<SlotColors>>;
  slots: ThemeAssetSlot[];
  templateId: ThemeTemplateId;
  /** 다크 테마(`ThemeDraft.themeMode`)면 자동 배색이 어두운 표면 기준 폴백을 쓴다. */
  themeMode?: ThemeMode;
};

/**
 * 메인 배경색의 자동 연동을 끊고 현재 값으로 굳힐 때인가.
 *
 * **이미지를 지운 순간에만** 해당한다. 이미지가 없으면 따라갈 대상이 없어서, 연동을 남겨 두면
 * 색이 템플릿 기본값으로 튄다 — 그래서 마지막으로 계산된 색을 고정한다.
 *
 * "이미지가 없다"만 보면 안 된다. 기본 템플릿에는 배경 이미지가 없어서 편집기를 열자마자
 * 조건이 성립해 버렸고, 그 결과 아직 아무것도 안 한 사용자의 `main_background_color`가 먼저
 * 끊겼다. 그 뒤 배경을 올리면 이 슬롯만 연동에서 빠진 채 대상에는 다시 들어가서, 벌크 버튼이
 * "끊긴 연동 모두 다시 잇기"로 켜졌다. 더 나쁜 것은 `buildMainPaletteRecommendations`가 이
 * 슬롯의 연동 여부로 기준 배경을 고르기 때문에, 글자색이 올린 이미지가 아니라 굳어 버린
 * 템플릿 색을 기준으로 계산됐다는 점이다 — 어두운 배경을 올려도 글자가 어두운 채로 남았다.
 */
export function shouldReleaseAutoBackgroundLink({ hasImage, hadImage, isAuto }: { hasImage: boolean; hadImage: boolean; isAuto: boolean }) {
  return !hasImage && hadImage && isAuto;
}

export function useProjectAutoColors({
  activeTemplate,
  analysis,
  candidateSelections,
  colors,
  platform,
  setCandidateSelections,
  setColors,
  slots,
  templateId,
  themeMode,
}: UseProjectAutoColorsOptions) {
  const mainBackgroundFile = useMemo(() => findBestFile(analysis, "main_background"), [analysis]);
  // 배경 이미지가 있었는지. 아래 연동 해제가 "지웠다"와 "처음부터 없었다"를 구분하는 데 쓴다.
  const hadMainBackgroundRef = useRef(false);
  const chatBackgroundFile = useMemo(() => findBestFile(analysis, "chat_background"), [analysis]);
  const passcodeBackgroundFile = useMemo(() => findBestFile(analysis, "passcode_background"), [analysis]);
  const mainBackgroundColorSlot = useMemo(() => slots.find((slot) => slot.role === "main_background_color"), [slots]);
  const chatBackgroundColorSlot = useMemo(() => slots.find((slot) => slot.role === "chat_background_color"), [slots]);
  const resolvedChatBackground = chatBackgroundColorSlot
    ? getResolvedColor(chatBackgroundColorSlot, colors, candidateSelections, templateId, activeTemplate, slots) ?? activeTemplate.defaults.chatBackground
    : activeTemplate.defaults.chatBackground;
  const resolvedMainBackground = mainBackgroundColorSlot
    ? getResolvedColor(mainBackgroundColorSlot, colors, candidateSelections, templateId, activeTemplate, slots) ?? activeTemplate.defaults.mainBackground
    : activeTemplate.defaults.mainBackground;
  const { palette: activeImageColorPalette, error: imageColorPaletteError, pending: mainPalettePending } = useThemeImagePalette(mainBackgroundFile);
  const { palette: activeChatImagePalette, error: chatImageColorPaletteError, pending: chatPalettePending } = useThemeImagePalette(chatBackgroundFile);
  const { palette: activePasscodeImagePalette, error: passcodeImageColorPaletteError, pending: passcodePalettePending } = useThemeImagePalette(passcodeBackgroundFile);
  const bubbleMeFile = useMemo(() => findBestFile(analysis, "bubble_me_1"), [analysis]);
  const bubbleYouFile = useMemo(() => findBestFile(analysis, "bubble_you_1"), [analysis]);
  const bubbleSurfaceBackground = activeChatImagePalette?.average ?? resolvedChatBackground;
  const { palette: activeBubbleMePalette, error: bubbleMePaletteError, pending: bubbleMePalettePending } = useThemeImagePalette(bubbleMeFile, bubbleSurfaceBackground);
  const { palette: activeBubbleYouPalette, error: bubbleYouPaletteError, pending: bubbleYouPalettePending } = useThemeImagePalette(bubbleYouFile, bubbleSurfaceBackground);
  const bubblePalettePending = bubbleMePalettePending || bubbleYouPalettePending;
  const bubbleImageColorPaletteError = bubbleMePaletteError ?? bubbleYouPaletteError;

  const bubbleColorRecommendations = useMemo(
    () => buildBubbleTextRecommendations(slots, {
      mePalette: activeBubbleMePalette,
      youPalette: activeBubbleYouPalette,
      myBubbleSurface: activeTemplate.defaults.myBubble,
      friendBubbleSurface: activeTemplate.defaults.friendBubble,
    }),
    [activeBubbleMePalette, activeBubbleYouPalette, activeTemplate.defaults.friendBubble, activeTemplate.defaults.myBubble, slots],
  );

  // 다크: 사용자가 직접 정한(자동 연동이 아닌) 표면색은 파생 슬롯의 입력이 된다.
  const darkFixedColors = useMemo(() => {
    if (themeMode !== "dark") return undefined;
    const roles = ["main_header_color", "tab_background", "chat_input_background_color", "passcode_background_color", "feature_primary_color"];
    const fixed: Partial<Record<string, string>> = {};
    for (const slot of slots) {
      if (slot.kind !== "color" || !roles.includes(slot.role) || candidateSelections[slot.id] === autoMainPaletteCandidateId) continue;
      const value = getResolvedColor(slot, colors, candidateSelections, templateId, activeTemplate, slots);
      if (value) fixed[slot.role] = value;
    }
    return fixed;
  }, [activeTemplate, candidateSelections, colors, slots, templateId, themeMode]);

  const mainColorRecommendations = useMemo(
    () => ({ ...buildMainPaletteRecommendations(slots, {
      themeMode,
      fixedColors: themeMode === "dark" ? darkFixedColors : undefined,
      imageActive: Boolean(mainBackgroundFile),
      palette: activeImageColorPalette,
      currentBackground: resolvedMainBackground,
      backgroundIsAuto: Boolean(mainBackgroundColorSlot && candidateSelections[mainBackgroundColorSlot.id] === autoMainPaletteCandidateId),
      templateAccent: activeTemplate.accent,
      chatImageActive: Boolean(chatBackgroundFile),
      chatPalette: activeChatImagePalette,
      currentChatBackground: resolvedChatBackground,
      passcodeImageActive: Boolean(passcodeBackgroundFile),
      passcodePalette: activePasscodeImagePalette,
    }), ...bubbleColorRecommendations }),
    [activeChatImagePalette, activeImageColorPalette, activePasscodeImagePalette, activeTemplate.accent, bubbleColorRecommendations, candidateSelections, chatBackgroundFile, darkFixedColors, mainBackgroundColorSlot, mainBackgroundFile, passcodeBackgroundFile, resolvedChatBackground, resolvedMainBackground, slots, themeMode],
  );

  const contrastWarnings = useMemo(
    () => buildSlotContrastWarnings({
      platform,
      slots,
      colors,
      selections: candidateSelections,
      templateId,
      template: activeTemplate,
      imageColorPalette: activeImageColorPalette,
      effectiveBackgrounds: {
        chat_bubble_me_color: activeBubbleMePalette?.average ?? activeTemplate.defaults.myBubble,
        chat_bubble_you_color: activeBubbleYouPalette?.average ?? activeTemplate.defaults.friendBubble,
      },
    }),
    [activeBubbleMePalette, activeBubbleYouPalette, activeImageColorPalette, activeTemplate, candidateSelections, colors, platform, slots, templateId],
  );

  useEffect(() => {
    // 분석 **중인** 이미지가 있으면 기다린다. 먼저 계산된 값으로 한 번 쓰고 나중에 덮으면
    // 화면이 두 번 튀고, 그 사이 값이 자동 저장에 남는다.
    //
    // "팔레트가 없다"로 판정하면 안 된다. 분석이 실패한 이미지는 팔레트가 영영 null이라
    // 자동 맞춤 전체가 멈춰 버린다 — 채팅방 이미지 하나가 깨지면 메인 색상까지 갱신이
    // 끊겼다. 실패는 대기가 아니므로 그대로 진행하고, 레시피가 현재 배경색으로 폴백한다.
    if (mainPalettePending || chatPalettePending || passcodePalettePending || bubblePalettePending) return;
    const linkedSlots = slots.filter((slot) => slot.autoColorRecipe && candidateSelections[slot.id] === autoMainPaletteCandidateId && mainColorRecommendations[slot.id]);
    if (!linkedSlots.length) return;
    setColors((current) => {
      if (linkedSlots.every((slot) => current[slot.id]?.toUpperCase() === mainColorRecommendations[slot.id]?.toUpperCase())) return current;
      const next = { ...current };
      for (const slot of linkedSlots) next[slot.id] = mainColorRecommendations[slot.id];
      return next;
    });
  }, [bubblePalettePending, candidateSelections, chatPalettePending, mainColorRecommendations, mainPalettePending, passcodePalettePending, setColors, slots]);

  useEffect(() => {
    const hadMainBackground = hadMainBackgroundRef.current;
    hadMainBackgroundRef.current = Boolean(mainBackgroundFile);
    if (!mainBackgroundColorSlot) return;
    if (!shouldReleaseAutoBackgroundLink({
      hasImage: Boolean(mainBackgroundFile),
      hadImage: hadMainBackground,
      isAuto: candidateSelections[mainBackgroundColorSlot.id] === autoMainPaletteCandidateId,
    })) return;
    setColors((current) => current[mainBackgroundColorSlot.id] ? current : { ...current, [mainBackgroundColorSlot.id]: resolvedMainBackground });
    setCandidateSelections((current) => {
      const next = { ...current };
      delete next[mainBackgroundColorSlot.id];
      return next;
    });
  }, [candidateSelections, mainBackgroundColorSlot, mainBackgroundFile, resolvedMainBackground, setCandidateSelections, setColors]);

  return {
    activeImageColorPalette,
    bubbleImageColorPaletteError,
    bubblePalettePending,
    chatImageColorPaletteError,
    chatPalettePending,
    contrastWarnings,
    imageColorPaletteError,
    mainBackgroundFile,
    mainColorRecommendations,
    mainPalettePending,
    passcodeBackgroundFile,
    passcodeImageColorPaletteError,
    passcodePalettePending,
  };
}

function getThemeFilePaletteKey(file: ThemeProjectFile) {
  if (file.file) return `${file.path}:${file.file.name}:${file.file.size}:${file.file.lastModified}`;
  // 어느 이미지인지는 `themeFileRemoteIdentity` 하나로 판정한다. 여기서만 `sourceUrl`을 보면
  // catalog 참조로만 저장된 항목끼리는 `path`도 `size`(0)도 같아서 키가 구분되지 않고,
  // 이미지를 바꿔도 추출이 다시 돌지 않아 이전 이미지의 색이 남는다.
  return `${file.path}:${themeFileRemoteIdentity(file) || "embedded"}:${file.size}`;
}

/**
 * 배경 이미지에서 색 팔레트를 뽑는다.
 *
 * 추출은 이미지를 디코딩해 캔버스에서 픽셀을 읽는 비동기 작업이라 `getResolvedColor` 같은
 * 동기 경로에서는 조회할 수 없다. 그래서 여기서 뽑아 상태로 들고 있다가 자동 맞춤이
 * `colors`에 기록하는 방식을 쓴다.
 *
 * 파일이 바뀌면 이전 팔레트를 즉시 버린다. 남겨 두면 새 이미지가 준비되는 동안 옛 이미지의
 * 색으로 한 번 계산돼 화면이 튄다. 어느 파일에서 나온 값인지는 key로 확인한다.
 */
function useThemeImagePalette(file: ThemeProjectFile | undefined, backgroundColor?: string) {
  const [palette, setPalette] = useState<ImageColorPalette | null>(null);
  const [sourceKey, setSourceKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const paletteKey = file ? `${getThemeFilePaletteKey(file)}|background:${backgroundColor ?? "transparent"}` : null;
  // `file`은 매 렌더에 새 래퍼로 다시 만들어질 수 있어도, 실제 이미지가 그대로면
  // `paletteKey`는 그대로다. 이 ref로 최신 래퍼를 들고 있고, effect 의존성은 key에만
  // 걸어서 같은 이미지에 대해 추출을 다시 돌리지 않는다.
  const fileRef = useRef(file);
  fileRef.current = file;

  useEffect(() => {
    let active = true;
    setPalette(null);
    setSourceKey(null);
    setError(null);
    const current = fileRef.current;
    if (!current) return () => { active = false; };

    extractThemeImagePalette(current, backgroundColor ? { backgroundColor } : undefined)
      .then((next) => {
        if (!active) return;
        setPalette(next);
        setSourceKey(paletteKey);
        setError(null);
      })
      .catch((cause) => {
        if (!active) return;
        setPalette(null);
        setError(cause instanceof Error ? cause.message : "배경 이미지 색상을 분석하지 못했습니다.");
      });
    return () => { active = false; };
  }, [backgroundColor, paletteKey]);

  // `pending`은 "이 파일의 분석이 아직 안 끝났다"만 뜻한다. 실패는 끝난 것이다 — 실패를
  // 대기로 세면 호출부가 영원히 기다린다.
  return {
    palette: paletteKey && sourceKey === paletteKey ? palette : null,
    error,
    pending: Boolean(paletteKey) && sourceKey !== paletteKey && !error,
  };
}
