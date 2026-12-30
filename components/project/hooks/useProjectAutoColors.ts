"use client";

import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { buildSlotContrastWarnings } from "@/components/project/slotContrast";
import type { PaletteContext } from "@/components/project/slotPalette";
import { applyAutoColorRecommendations, bubbleTextSource, buildAutoColorRecommendations, resolveAutoColorBackgrounds } from "@/components/project/autoColorRecommendations";
import type { SlotCandidateSelections, SlotColors } from "@/components/project/projectModel";
import { findBestFile, themeFileRemoteIdentity } from "@/components/preview/previewResourceUtils";
import { autoMainPaletteCandidateId } from "@/lib/theme/autoColor";
import type { ThemeColorSeeds } from "@/lib/theme/colorSeeds";
import type { BubbleTextSource, ImageColorPalette } from "@/lib/theme/colorPalette";
import { readThemeImagePalette } from "@/components/project/themeImagePalette";
import type { ThemeProjectAnalysis, ThemeProjectFile } from "@/lib/theme/project/types";
import type { ThemeAssetSlot, ThemeTemplate, ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemeMode } from "@/lib/theme/themeMode";
import type { ThemePlatform } from "@/lib/theme/types";
import type { UserTemplateBubbleEdits } from "@/lib/theme/userTemplates";
import type { ThemeDraft } from "@/lib/theme/project/draft";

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
  /** AI 결과가 준 배색 재료(`ThemeDraft.colorSeeds`). */
  colorSeeds?: ThemeColorSeeds;
  /** 말풍선 조정값. 글자색을 고를 때 글자 자리를 읽는다. */
  bubbleEdits?: Partial<UserTemplateBubbleEdits>;
  draftSnapshot?: ThemeDraft;
  getDraft?: () => ThemeDraft;
  /** 이전/다음으로 초안을 되돌릴 때마다 오른다. 되돌리기로 배경 이미지가 사라진 것은 "지운 것"이 아니다. */
  historyRevision?: number;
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
  colorSeeds,
  bubbleEdits,
  draftSnapshot,
  getDraft,
  historyRevision = 0,
}: UseProjectAutoColorsOptions) {
  const renderedDraft = useRef(draftSnapshot);
  renderedDraft.current = draftSnapshot;
  const mainBackgroundFile = useMemo(() => findBestFile(analysis, "main_background"), [analysis]);
  // 배경 이미지가 있었는지. 아래 연동 해제가 "지웠다"와 "처음부터 없었다"를 구분하는 데 쓴다.
  const hadMainBackgroundRef = useRef(false);
  const seenHistoryRevisionRef = useRef(historyRevision);
  const chatBackgroundFile = useMemo(() => findBestFile(analysis, "chat_background"), [analysis]);
  const passcodeBackgroundFile = useMemo(() => findBestFile(analysis, "passcode_background"), [analysis]);
  const mainBackgroundColorSlot = useMemo(() => slots.find((slot) => slot.role === "main_background_color"), [slots]);
  const autoColorValues = useMemo(
    () => ({ slots, template: activeTemplate, templateId, colors, candidateSelections, themeMode, colorSeeds, setBy: draftSnapshot?.setBy }),
    [activeTemplate, candidateSelections, colorSeeds, colors, draftSnapshot?.setBy, slots, templateId, themeMode],
  );
  const { main: resolvedMainBackground, chat: resolvedChatBackground } = useMemo(() => resolveAutoColorBackgrounds(autoColorValues), [autoColorValues]);
  const { palette: activeImageColorPalette, error: imageColorPaletteError, pending: mainPalettePending } = useThemeImagePalette(mainBackgroundFile);
  const { palette: activeChatImagePalette, error: chatImageColorPaletteError, pending: chatPalettePending } = useThemeImagePalette(chatBackgroundFile);
  const { palette: activePasscodeImagePalette, error: passcodeImageColorPaletteError, pending: passcodePalettePending } = useThemeImagePalette(passcodeBackgroundFile);
  const bubbleMeFile = useMemo(() => findBestFile(analysis, "bubble_me_1"), [analysis]);
  const bubbleYouFile = useMemo(() => findBestFile(analysis, "bubble_you_1"), [analysis]);
  const bubbleSurfaceBackground = activeChatImagePalette?.average ?? resolvedChatBackground;
  const { palette: activeBubbleMePalette, error: bubbleMePaletteError, pending: bubbleMePalettePending } = useThemeImagePalette(bubbleMeFile, bubbleSurfaceBackground, bubbleTextSource(bubbleMeFile, platform, "bubble_me_1", slots, bubbleEdits));
  const { palette: activeBubbleYouPalette, error: bubbleYouPaletteError, pending: bubbleYouPalettePending } = useThemeImagePalette(bubbleYouFile, bubbleSurfaceBackground, bubbleTextSource(bubbleYouFile, platform, "bubble_you_1", slots, bubbleEdits));
  const bubblePalettePending = bubbleMePalettePending || bubbleYouPalettePending;
  const bubbleImageColorPaletteError = bubbleMePaletteError ?? bubbleYouPaletteError;

  // 갤러리 미리보기도 같은 함수로 계산한다(`resolveEditorColors`).
  const mainColorRecommendations = useMemo(
    () => buildAutoColorRecommendations(autoColorValues, {
      mainActive: Boolean(mainBackgroundFile),
      main: activeImageColorPalette,
      chatActive: Boolean(chatBackgroundFile),
      chat: activeChatImagePalette,
      passcodeActive: Boolean(passcodeBackgroundFile),
      passcode: activePasscodeImagePalette,
      bubbleMe: activeBubbleMePalette,
      bubbleYou: activeBubbleYouPalette,
    }),
    [activeBubbleMePalette, activeBubbleYouPalette, activeChatImagePalette, activeImageColorPalette, activePasscodeImagePalette, autoColorValues, chatBackgroundFile, mainBackgroundFile, passcodeBackgroundFile],
  );

  const paletteContext = useMemo<PaletteContext>(
    () => ({
      platform,
      slots,
      colors,
      selections: candidateSelections,
      templateId,
      template: activeTemplate,
      imageColorPalette: activeImageColorPalette,
      effectiveBackgrounds: {
        chat_bubble_me_color: activeBubbleMePalette?.textSurface ?? activeBubbleMePalette?.average ?? activeTemplate.defaults.myBubble,
        chat_bubble_you_color: activeBubbleYouPalette?.textSurface ?? activeBubbleYouPalette?.average ?? activeTemplate.defaults.friendBubble,
      },
      themeMode,
      colorSeeds,
      imageBackedRoles: [
        ...(mainBackgroundFile ? ["main_background_color" as const] : []),
        ...(chatBackgroundFile ? ["chat_background_color" as const] : []),
        ...(passcodeBackgroundFile ? ["passcode_background_color" as const] : []),
      ],
    }),
    [activeBubbleMePalette, activeBubbleYouPalette, activeImageColorPalette, activeTemplate, candidateSelections, chatBackgroundFile, colorSeeds, colors, mainBackgroundFile, passcodeBackgroundFile, platform, slots, templateId, themeMode],
  );
  const contrastWarnings = useMemo(() => buildSlotContrastWarnings(paletteContext), [paletteContext]);

  useEffect(() => {
    // 분석 **중인** 이미지가 있으면 기다린다. 먼저 계산된 값으로 한 번 쓰고 나중에 덮으면
    // 화면이 두 번 튀고, 그 사이 값이 자동 저장에 남는다.
    //
    // "팔레트가 없다"로 판정하면 안 된다. 분석이 실패한 이미지는 팔레트가 영영 null이라
    // 자동 맞춤 전체가 멈춰 버린다 — 채팅방 이미지 하나가 깨지면 메인 색상까지 갱신이
    // 끊겼다. 실패는 대기가 아니므로 그대로 진행하고, 레시피가 현재 배경색으로 폴백한다.
    if (mainPalettePending || chatPalettePending || passcodePalettePending || bubblePalettePending) return;
    if (getDraft && renderedDraft.current && draftColorInputKey(getDraft()) !== draftColorInputKey(renderedDraft.current)) return;
    setColors((current) => applyAutoColorRecommendations(slots, current, candidateSelections, mainColorRecommendations));
  }, [bubblePalettePending, candidateSelections, chatPalettePending, getDraft, mainColorRecommendations, mainPalettePending, passcodePalettePending, setColors, slots]);

  useEffect(() => {
    if (getDraft && renderedDraft.current && draftColorInputKey(getDraft()) !== draftColorInputKey(renderedDraft.current)) return;
    const hadMainBackground = hadMainBackgroundRef.current;
    hadMainBackgroundRef.current = Boolean(mainBackgroundFile);
    const restored = seenHistoryRevisionRef.current !== historyRevision;
    seenHistoryRevisionRef.current = historyRevision;
    if (restored) return;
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
  }, [candidateSelections, getDraft, historyRevision, mainBackgroundColorSlot, mainBackgroundFile, resolvedMainBackground, setCandidateSelections, setColors]);

  return {
    activeChatImagePalette,
    activeImageColorPalette,
    activePasscodeImagePalette,
    bubbleImageColorPaletteError,
    bubblePalettePending,
    chatBackgroundFile,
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
    paletteContext,
  };
}

const fileIdentities = new WeakMap<File, number>();
let nextFileIdentity = 0;
function fileIdentity(file: File) {
  let identity = fileIdentities.get(file);
  if (identity === undefined) { identity = ++nextFileIdentity; fileIdentities.set(file, identity); }
  return identity;
}
function draftColorInputKey(draft: ThemeDraft) {
  return JSON.stringify({ uploads: draft.uploads, colors: draft.colors, selections: draft.candidateSelections, setBy: draft.setBy, themeMode: draft.themeMode, colorSeeds: draft.colorSeeds, geometry: draft.bubbleGeometry, markers: draft.bubbleMarkers, insets: draft.bubbleInsets, stretch: draft.bubbleStretch }, (_key, value: unknown) => value instanceof File ? { fileIdentity: fileIdentity(value) } : value);
}
function getThemeFilePaletteKey(file: ThemeProjectFile) {
  if (file.file) {
    return `${file.path}:file:${fileIdentity(file.file)}`;
  }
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
function useThemeImagePalette(file: ThemeProjectFile | undefined, backgroundColor?: string, bubble?: BubbleTextSource) {
  const [palette, setPalette] = useState<ImageColorPalette | null>(null);
  const [sourceKey, setSourceKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const paletteKey = file ? `${getThemeFilePaletteKey(file)}|background:${backgroundColor ?? "transparent"}|bubble:${bubble ? JSON.stringify(bubble) : ""}` : null;
  const latestKey = useRef(paletteKey);
  latestKey.current = paletteKey;
  // `file`은 매 렌더에 새 래퍼로 다시 만들어질 수 있어도, 실제 이미지가 그대로면
  // `paletteKey`는 그대로다. 이 ref로 최신 래퍼를 들고 있고, effect 의존성은 key에만
  // 걸어서 같은 이미지에 대해 추출을 다시 돌리지 않는다.
  const fileRef = useRef(file);
  fileRef.current = file;
  const bubbleRef = useRef(bubble);
  bubbleRef.current = bubble;

  useEffect(() => {
    let active = true;
    setPalette(null);
    setSourceKey(null);
    setError(null);
    const current = fileRef.current;
    if (!current) return () => { active = false; };

    readThemeImagePalette(current, backgroundColor, bubbleRef.current)
      .then((next) => {
        if (!active || latestKey.current !== paletteKey) return;
        setPalette(next);
        setSourceKey(paletteKey);
        setError(null);
      })
      .catch((cause) => {
        if (!active || latestKey.current !== paletteKey) return;
        setPalette(null);
        setSourceKey(paletteKey);
        setError(cause instanceof Error ? cause.message : "배경 이미지 색상을 분석하지 못했습니다.");
      });
    return () => { active = false; };
  }, [backgroundColor, paletteKey]);

  // `pending`은 "이 파일의 분석이 아직 안 끝났다"만 뜻한다. 실패는 끝난 것이다 — 실패를
  // 대기로 세면 호출부가 영원히 기다린다.
  return {
    palette: paletteKey && sourceKey === paletteKey ? palette : null,
    error: sourceKey === paletteKey ? error : null,
    pending: Boolean(paletteKey) && sourceKey !== paletteKey,
  };
}
