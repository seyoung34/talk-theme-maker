"use client";

import { acquireSharedImageUrl, releaseSharedImageUrl } from "@/lib/theme/preview/sharedImageCache";
import { resolveDisplaySource } from "@/lib/theme/project/uploadEntrySource";
import { applyPlatformColorAlpha } from "@/lib/theme/project/platformColor";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { getResolvedColor, type BubbleEditState, type SlotCandidateSelections } from "@/components/project/projectModel";
import { blobForThemeFile, blobForThemePreview, findBestFile, getThemeFileSourceName, loadCrossOriginImage, themeFileCacheKey } from "@/components/preview/previewResourceUtils";
import { loadNinePatchBlob } from "@/lib/theme/android/ninepatch";
import { loadCachedBubbleAsset } from "@/lib/theme/preview/bubbleAssetCache";
import { isAndroidNinePatchSourceName } from "@/lib/theme/sourceImage";
import type { ThemeProjectAnalysis } from "@/lib/theme/project/types";
import type { ThemeAssetSlot, ThemeTemplate, ThemeTemplateId } from "@/lib/theme/templates";
import type { BubbleAsset, ThemePlatform, ThemeResourceRole } from "@/lib/theme/types";
import { themeColorToCss } from "@/lib/theme/color";
import { selectPreviewFiles, fileSignature, getContrastingHeaderColor, getReadableTextColor, mapMarkersToPreview } from "./previewUtils";
import { type ChatMessageTexts, Hotspot, minScrollCanvasHeight } from "./layout";
import { drawChatPreview } from "./drawChatPreview";
import { fitChatCanvas, useCanvasDeviceSize } from "./canvasBacking";

export function useChatroomPreview({
  analysis,
  platform,
  slots,
  colors,
  selections,
  template,
  templateId,
  bubbleEdits,
  selectedSlotId,
  showSelectionOutline = true,
  onSelectSlot,
  compactScrollEnd = false,
  messageTexts,
  onSceneSettled,
}: {
  analysis: ThemeProjectAnalysis;
  platform: ThemePlatform;
  slots: ThemeAssetSlot[];
  colors: Record<string, string | undefined>;
  selections: SlotCandidateSelections;
  template: ThemeTemplate;
  templateId: ThemeTemplateId;
  bubbleEdits: Partial<Record<ThemeResourceRole, BubbleEditState>>;
  selectedSlotId?: string;
  showSelectionOutline?: boolean;
  onSelectSlot?: (slotId: string) => void;
  iosInputBarAppearance?: boolean;
  compactScrollEnd?: boolean;
  messageTexts?: ChatMessageTexts;
  onSceneSettled?: (settled: boolean) => void;
}) {
  const slotByRole = useMemo(
    () => Object.fromEntries(slots.map((slot) => [slot.role, slot])) as Partial<Record<ThemeResourceRole, ThemeAssetSlot>>,
    [slots],
  );
  const selectedFiles = useMemo(() => selectPreviewFiles(analysis), [analysis]);
  const backgroundFile = selectedFiles.chat_background;
  const backgroundFileSignature = useMemo(() => fileSignature(selectedFiles.chat_background), [selectedFiles]);
  const profileFile = useMemo(() => findBestFile(analysis, "profile_image_1"), [analysis]);
  const profileFileSignature = useMemo(() => fileSignature(profileFile), [profileFile]);
  const bubbleFilesSignature = useMemo(
    () => (["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"] as const).map((role) => fileSignature(selectedFiles[role])).join("|"),
    [selectedFiles],
  );
  const expectedBubbleAssetSlotIds = useMemo(
    () =>
      (["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"] as const)
        .map((role) => (selectedFiles[role] ? slotByRole[role]?.id : undefined))
        .filter((slotId): slotId is string => Boolean(slotId)),
    [selectedFiles, slotByRole],
  );
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasDeviceSize = useCanvasDeviceSize(canvasRef);
  const [backgroundImage, setBackgroundImage] = useState<HTMLImageElement | null>(null);
  const [backgroundImageUrl, setBackgroundImageUrl] = useState<string | null>(null);
  const [profileImage, setProfileImage] = useState<HTMLImageElement | null>(null);
  const [profileImageUrl, setProfileImageUrl] = useState<string | null>(null);
  const [bubbleAssets, setBubbleAssets] = useState<Record<string, BubbleAsset | undefined>>({});
  const [loadedBubbleSignature, setLoadedBubbleSignature] = useState<string | null>(null);
  // 성공이든 실패든 결과가 난 주소. 지금 주소와 같으면 더 기다릴 것이 없다.
  const [settledBackgroundUrl, setSettledBackgroundUrl] = useState<string | null>(null);
  const [settledProfileUrl, setSettledProfileUrl] = useState<string | null>(null);
  const [canvasDrawn, setCanvasDrawn] = useState(false);
  const [hotspots, setHotspots] = useState<Hotspot[]>([]);
  const [contentCanvasHeight, setContentCanvasHeight] = useState(minScrollCanvasHeight);
  const [headerForeground, setHeaderForeground] = useState("#ffffff");

  // 내보내기와 같은 규칙으로 투명도를 떨어뜨린다. 프리뷰에서 본 반투명이 결과물에 없으면
  // 화면과 결과가 갈린다.
  const previewColor = (role: ThemeResourceRole, fallback: string) => themeColorToCss(applyPlatformColorAlpha(getResolvedColor(slotByRole[role], colors, selections, templateId, template, slots) ?? fallback, role, platform));
  const isIos = platform === "ios";
  const inputBackground = previewColor("chat_input_background_color", template.defaults.chatInputBackground);
  const sendButtonColor = previewColor("chat_send_button_color", template.defaults.chatSendButton);
  const chatBackgroundColor = previewColor("chat_background_color", template.defaults.chatBackground);
  const myBubbleTextColor = previewColor("chat_bubble_me_color", template.defaults.mainTitle);
  const friendBubbleTextColor = previewColor("chat_bubble_you_color", template.defaults.mainTitle);
  const unreadCountColor = previewColor("chat_unread_count_color", template.accent);
  const sendIconColor = previewColor("chat_send_icon_color", template.defaults.mainTitle);
  // 입력바 텍스트/메뉴 색상은 android와 iOS가 서로 다른 role을 사용한다. (배경/보내기 계열은 공통 role)
  const inputTextColor = isIos
    ? previewColor("chat_button_text_color", template.defaults.mainTitle)
    : previewColor("chat_input_text_color", template.defaults.mainTitle);
  const menuIconColor = isIos
    ? previewColor("chat_button_foreground_color", template.defaults.mainBody)
    : previewColor("chat_menu_icon_color", template.defaults.mainBody);
  const menuButtonColor = isIos
    ? previewColor("chat_button_background_color", "#0FFFFFFF")
    : previewColor("chat_menu_button_color", "#14000000");

  useLayoutEffect(() => {
    if (!backgroundFile) {
      setBackgroundImage(null);
      setBackgroundImageUrl(null);
      return;
    }

    const source = resolveDisplaySource(backgroundFile);
    if (source.kind === "file") {
      const objectUrl = acquireSharedImageUrl(source.file);
      setBackgroundImage(null);
      setBackgroundImageUrl(objectUrl);
      return () => releaseSharedImageUrl(objectUrl);
    }

    setBackgroundImage(null);
    // catalog 참조 슬롯에는 `sourceUrl`이 없다 — 바이트를 내려받지 않는 것이 그 최적화의 목적이고,
    // 업로드를 고른 상태라 template 기본 URL도 잡히지 않는다. 남는 서명된 `previewUrl`을 쓰지 않으면
    // 채팅방 배경만 빈 채로 남는다. 우선순위는 `imageUrlForThemeFile`과 같게 둔다.
    setBackgroundImageUrl(source.kind === "url" ? source.url : null);
  }, [backgroundFileSignature]);

  useLayoutEffect(() => {
    if (!profileFile) {
      setProfileImage(null);
      setProfileImageUrl(null);
      return;
    }

    const source = resolveDisplaySource(profileFile);
    if (source.kind === "file") {
      const objectUrl = acquireSharedImageUrl(source.file);
      setProfileImage(null);
      setProfileImageUrl(objectUrl);
      return () => releaseSharedImageUrl(objectUrl);
    }

    setProfileImage(null);
    setProfileImageUrl(source.kind === "url" ? source.url : null);
  }, [profileFileSignature]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (!profileImageUrl) return;
      try {
        const nextProfileImage = await loadCrossOriginImage(profileImageUrl);
        if (!cancelled) setProfileImage(nextProfileImage);
      } catch {
        if (!cancelled) setProfileImage(null);
      }
      if (!cancelled) setSettledProfileUrl(profileImageUrl);
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [profileImageUrl, profileFileSignature]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (!backgroundImageUrl) return;
      try {
        const nextBackgroundImage = await loadCrossOriginImage(backgroundImageUrl);
        if (!cancelled) setBackgroundImage(nextBackgroundImage);
      } catch {
        // 서명이 만료됐거나 CORS 헤더가 없으면 여기로 온다. 헤더 글자색은 배경 이미지가
        // 없을 때의 경로(`getReadableTextColor`)로 떨어지면 되므로, 실패를 그대로 두고
        // 이미지를 비운다. 막지 않으면 unhandled rejection으로 올라간다.
        if (!cancelled) setBackgroundImage(null);
      }
      if (!cancelled) setSettledBackgroundUrl(backgroundImageUrl);
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [backgroundImageUrl]);

  useEffect(() => {
    let cancelled = false;

    const resolveHeaderColor = async () => {
      const nextColor = backgroundImage ? getContrastingHeaderColor(backgroundImage) : getReadableTextColor(chatBackgroundColor);
      if (!cancelled) setHeaderForeground(nextColor);
    };

    void resolveHeaderColor();
    return () => {
      cancelled = true;
    };
  }, [backgroundImage, chatBackgroundColor]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const nextAssets: Record<string, BubbleAsset | undefined> = {};
      const roles = ["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"] as const;

      await Promise.all(
        roles.map(async (role) => {
          const file = selectedFiles[role];
          const slot = slotByRole[role];
          if (!file || !slot) return;
          const bubbleSlot = role.includes("_me_") ? "me" : "you";
          try {
            // 9-slice 편집값(markers/geometry)은 그리는 시점에 drawBubble이 적용한다.
            // 여기서 적용하면 마커를 드래그할 때마다 원본을 다시 받아 다시 파싱하게 된다.
            // 파싱 결과에 slot이 담기므로 캐시 키에도 있어야 한다. 같은 파일을 me/you에 함께 쓰면
            // 파일만으로 키를 만들 때 한쪽 자산이 반대쪽에 그대로 재사용된다.
            nextAssets[slot.id] = await loadCachedBubbleAsset(`${themeFileCacheKey(file)}:${bubbleSlot}`, async () => {
              const previewBlob = await blobForThemePreview(file);
              if (!previewBlob) throw new Error(`bubble preview source missing: ${file.path}`);
              const sourceName = getThemeFileSourceName(file);
              /**
               * 나인패치 판정은 **미리보기 바이트의 이름**으로 한다. 원본 이름으로 판정하면 안 된다 —
               * 미리보기는 원본과 다른 파일일 수 있고(축소된 R2 webp 등), 그 바이트에 1px 마커가
               * 온전히 남아 있다는 보장이 없다.
               *
               * 그래서 `.9.png` 원본을 catalog 참조로만 들고 있는 항목은 마커가 아트워크로 보일 수
               * 있다. 현재 그 조합은 나오지 않는다 — 시스템 템플릿 말풍선 업로드는 평범한 PNG이고
               * (마커는 `bubbleEdits`에 따로 저장된다), 추천 에셋은 선택 시 `File`을 함께 보존해
               * previewUrl만 남지 않는다. 앞으로 `.9.png` 원본이 catalog 전용으로 들어오면 이 판정을
               * 다시 봐야 한다.
               */
              const previewAsset = await loadNinePatchBlob(previewBlob, file.previewName ?? sourceName, bubbleSlot);
              if (!file.previewUrl || !file.sourceUrl || !isAndroidNinePatchSourceName(sourceName)) return previewAsset;

              try {
                const sourceBlob = await blobForThemeFile(file);
                if (!sourceBlob) return previewAsset;
                const sourceAsset = await loadNinePatchBlob(sourceBlob, sourceName, bubbleSlot);
                return { ...previewAsset, markers: mapMarkersToPreview(sourceAsset, previewAsset) };
              } catch {
                // clean preview artwork만으로도 화면은 계속 표시한다.
                return previewAsset;
              }
            });
          } catch (error) {
            // 한 슬롯이 실패해도 나머지 말풍선과 배경은 그대로 보여 준다.
            console.error(error);
            // 키를 남겨 "받지 못함"과 "아직 받는 중"을 가른다. 받지 못한 말풍선은 기본 모양으로 그린다.
            nextAssets[slot.id] = undefined;
          }
        }),
      );

      if (cancelled) return;
      setBubbleAssets(nextAssets);
      setLoadedBubbleSignature(bubbleFilesSignature);
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [bubbleFilesSignature, slotByRole.bubble_me_1?.id, slotByRole.bubble_me_2?.id, slotByRole.bubble_you_1?.id, slotByRole.bubble_you_2?.id]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    if (expectedBubbleAssetSlotIds.some((slotId) => !(slotId in bubbleAssets))) return;

    let active = true;
    const render = () => {
    if (!active) return;
    fitChatCanvas(canvas, ctx, canvasDeviceSize, contentCanvasHeight);
    drawChatPreview(ctx, {
      defaults: analysis.previewDefaults,
      platform,
      slots: slotByRole,
      selectedSlotId,
      showSelectionOutline,
      bubbleAssets,
      bubbleEdits,
      myBubbleTextColor,
      friendBubbleTextColor,
      unreadCountColor,
      authorColor: headerForeground,
      profileImage,
      canvasHeight: contentCanvasHeight,
      compactScrollEnd,
      messageTexts,
      onHotspotsChange: setHotspots,
      onCanvasHeightChange: setContentCanvasHeight,
    });
    };
    render();
    setCanvasDrawn(true);
    void document.fonts?.ready.then(render);
    return () => { active = false; };
  }, [analysis.previewDefaults, bubbleAssets, bubbleEdits, canvasDeviceSize, compactScrollEnd, contentCanvasHeight, expectedBubbleAssetSlotIds, friendBubbleTextColor, headerForeground, messageTexts, myBubbleTextColor, platform, profileImage, selectedSlotId, showSelectionOutline, slotByRole, unreadCountColor]);

  const sceneSettled = canvasDrawn
    && loadedBubbleSignature === bubbleFilesSignature
    && (!backgroundImageUrl || settledBackgroundUrl === backgroundImageUrl)
    && (!profileImageUrl || settledProfileUrl === profileImageUrl);
  useEffect(() => onSceneSettled?.(sceneSettled), [onSceneSettled, sceneSettled]);

  const backgroundSlot = slotByRole.chat_background;
  const inputSlot = slotByRole.chat_input_background_color;
  const sendSlot = slotByRole.chat_send_button_color;
  const inputTextSlot = isIos ? slotByRole.chat_button_text_color : slotByRole.chat_input_text_color;
  const sendIconSlot = slotByRole.chat_send_icon_color;
  const menuIconSlot = isIos ? slotByRole.chat_button_foreground_color : slotByRole.chat_menu_icon_color;
  const menuButtonSlot = isIos ? slotByRole.chat_button_background_color : slotByRole.chat_menu_button_color;
  const headerButtonBackground = "rgba(255, 255, 255, 0.10)"; // v2-ext: iOS header capsules are always translucent white
  const selectHeaderIcon = () => {
    if (menuIconSlot) onSelectSlot?.(menuIconSlot.id);
  };
  return {
    canvasRef,
    backgroundImage,
    backgroundImageUrl,
    hotspots,
    contentCanvasHeight,
    headerForeground,
    isIos,
    inputBackground,
    sendButtonColor,
    chatBackgroundColor,
    sendIconColor,
    inputTextColor,
    menuIconColor,
    menuButtonColor,
    backgroundSlot,
    inputSlot,
    sendSlot,
    inputTextSlot,
    sendIconSlot,
    menuIconSlot,
    menuButtonSlot,
    headerButtonBackground,
    selectHeaderIcon,
  };
}
