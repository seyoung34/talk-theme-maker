"use client";

import { acquireSharedImageUrl, releaseSharedImageUrl } from "@/lib/theme/preview/sharedImageCache";


import { resolveDisplaySource } from "@/lib/theme/project/uploadEntrySource";
import { applyPlatformColorAlpha } from "@/lib/theme/project/platformColor";
import { ArrowLeft, Hash, SendHorizontal, Menu, Phone, Plus, Search, Smile } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { getResolvedColor, type BubbleEditState, type SlotCandidateSelections } from "@/components/project/projectModel";
import { blobForThemeFile, blobForThemePreview, findBestFile, getThemeFileSourceName, loadCrossOriginImage, themeFileCacheKey } from "@/components/preview/previewResourceUtils";
import { loadNinePatchBlob } from "@/lib/theme/android/ninepatch";
import { loadCachedBubbleAsset } from "@/lib/theme/preview/bubbleAssetCache";
import { drawBubble, getAutoBubbleSize } from "@/lib/theme/preview/bubbleCanvas";
import { isAndroidNinePatchSourceName } from "@/lib/theme/sourceImage";
import type { ThemeProjectAnalysis, ThemeProjectFile } from "@/lib/theme/project/types";
import type { ThemeAssetSlot, ThemeTemplate, ThemeTemplateId } from "@/lib/theme/templates";
import type { BubbleAsset, BubbleSlot, ThemePlatform, ThemeResourceRole } from "@/lib/theme/types";
import { themeColorToCss } from "@/lib/theme/color";

type Hotspot = {
  slotId: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

const previewCanvasWidth = 1080;
const previewCanvasHeight = 2123;
const minScrollCanvasHeight = 3180;
// v2-ext: reserve enough canvas space for the floating pill input rather than a flat bottom strip.
const inputBarHeightRatio = 104 / 1600;
const inputBarHeight = Math.round(previewCanvasHeight * inputBarHeightRatio);

// v2-ext: keep the first sender label and avatar below the lowered platform header.
const canvasTopInset = 212;
const canvasBottomInset = inputBarHeight + 58;

const bubbleLeftInset = 44;
// v2-ext: keep sent bubbles close to the right phone edge with a narrow safe inset.
const bubbleRightInset = 24;

/**
 * 프리뷰 대화 샘플.
 *
 * 길이를 일부러 들쭉날쭉하게 잡았다. 말풍선은 글자 수에 따라 늘어나는데, 모든 문장이 비슷한
 * 길이면 **사용자가 확인할 수 있는 상태가 하나뿐**이 된다. 특히 9-slice 편집(stretch 선과 글자
 * 여백)의 실수는 짧은 말풍선에서는 거의 드러나지 않고 여러 줄로 늘어날 때 보인다.
 *
 * 실제 대화도 "ㅇㅇ" 같은 초단문과 한 문단짜리가 섞이므로, 편차를 주면 자연스러움이 떨어지는
 * 게 아니라 오히려 올라간다.
 *
 * 규칙 두 가지를 지킨다.
 *
 * 1. **네 슬롯(me_1/me_2/you_1/you_2) 각각이 보통 길이로 최소 한 번 나온다.** 극단만 있으면
 *    "내가 만든 말풍선이 예쁜가"를 판단할 수 없다. 극단은 확인용이지 감상용이 아니다.
 * 2. **내 쪽과 상대 쪽 모두 여러 줄로 늘어나는 예가 있다.** 한쪽만 있으면 반대쪽 말풍선의
 *    세로 확장을 못 본다.
 *
 * `_2`는 같은 사람이 이어서 보낸 연속형이므로 바로 앞 메시지와 발신자가 같아야 한다.
 */
const sampleMessages = [
  { role: "bubble_you_1" as ThemeResourceRole, slot: "you" as BubbleSlot, mine: false, author: "수아", text: "오늘 날씨 완전 좋다! 산책하기 딱이야 ☺️" },
  // 초단문: 이미지 고유 크기가 글자보다 커서 말풍선 최소 폭이 결정되는 경우.
  { role: "bubble_you_2" as ThemeResourceRole, slot: "you" as BubbleSlot, mine: false, author: "수아", text: "어디야?" },
  { role: "bubble_me_1" as ThemeResourceRole, slot: "me" as BubbleSlot, mine: true, author: "나", text: "공원 앞에 새로 생긴 카페! 커피가 진짜 맛있어" },
  // 긴 문장: 자동 줄바꿈과 세로 확장. stretch 선을 잘못 잡으면 여기서 티가 난다.
  { role: "bubble_me_2" as ThemeResourceRole, slot: "me" as BubbleSlot, mine: true, author: "나", text: "아 맞다, 저번에 말한 전시회 이번 주말까지래! 시간 괜찮으면 같이 갈래?" },

  // 이모지만: 글자 폭 계산과 줄높이가 문자와 다르게 잡히는 경우.
  { role: "bubble_you_1" as ThemeResourceRole, slot: "you" as BubbleSlot, mine: false, author: "수아", text: "😍" },
  { role: "bubble_you_2" as ThemeResourceRole, slot: "you" as BubbleSlot, mine: false, author: "수아", text: "완전 좋다... 나도 이따 합류해도 돼?" },
  { role: "bubble_me_1" as ThemeResourceRole, slot: "me" as BubbleSlot, mine: true, author: "나", text: "ㅇㅇ" },
  { role: "bubble_me_2" as ThemeResourceRole, slot: "me" as BubbleSlot, mine: true, author: "나", text: "당연하지! 자리 맡아둘게" },
  // 줄바꿈 포함 + 상대 쪽 세로 확장. 명시적 개행은 자동 줄바꿈과 다른 경로를 탄다.
  { role: "bubble_you_1" as ThemeResourceRole, slot: "you" as BubbleSlot, mine: false, author: "수아", text: "저녁 뭐 먹을지도 정해야 하는데\n떡볶이랑 파스타 중에 골라줘, 나는 둘 다 좋아" },
  { role: "bubble_me_1" as ThemeResourceRole, slot: "me" as BubbleSlot, mine: true, author: "나", text: "떡볶이! 6시에 거기서 보자 ㅎㅎ" },
];

export function ChatroomPreview({
  analysis,
  platform,
  slots,
  colors,
  selections,
  template,
  templateId,
  bubbleEdits,
  selectedSlotId,
  onSelectSlot,
  iosInputBarAppearance = false,
  compactScrollEnd = false,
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
  onSelectSlot?: (slotId: string) => void;
  iosInputBarAppearance?: boolean;
  compactScrollEnd?: boolean;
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
  const [backgroundImage, setBackgroundImage] = useState<HTMLImageElement | null>(null);
  const [backgroundImageUrl, setBackgroundImageUrl] = useState<string | null>(null);
  const [profileImage, setProfileImage] = useState<HTMLImageElement | null>(null);
  const [profileImageUrl, setProfileImageUrl] = useState<string | null>(null);
  const [bubbleAssets, setBubbleAssets] = useState<Record<string, BubbleAsset | undefined>>({});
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
          }
        }),
      );

      if (!cancelled) setBubbleAssets(nextAssets);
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
    if (expectedBubbleAssetSlotIds.some((slotId) => !bubbleAssets[slotId])) return;

    let active = true;
    const render = () => {
    if (!active) return;
    drawChatPreview(ctx, {
      defaults: analysis.previewDefaults,
      platform,
      slots: slotByRole,
      selectedSlotId,
      bubbleAssets,
      bubbleEdits,
      myBubbleTextColor,
      friendBubbleTextColor,
      unreadCountColor,
      authorColor: headerForeground,
      profileImage,
      canvasHeight: contentCanvasHeight,
      compactScrollEnd,
      onHotspotsChange: setHotspots,
      onCanvasHeightChange: setContentCanvasHeight,
    });
    };
    render();
    void document.fonts?.ready.then(render);
    return () => { active = false; };
  }, [analysis.previewDefaults, bubbleAssets, bubbleEdits, compactScrollEnd, contentCanvasHeight, expectedBubbleAssetSlotIds, friendBubbleTextColor, headerForeground, myBubbleTextColor, platform, profileImage, selectedSlotId, slotByRole, unreadCountColor]);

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

  return (
    <div data-platform={platform} className="chatroom-preview relative mx-auto aspect-1080/2123 h-full max-h-full w-auto max-w-full overflow-hidden rounded-xl border border-transparent bg-white shadow-[0_12px_32px_rgba(15,23,42,0.08)]">
      {backgroundSlot ? (
        <button
          type="button"
          className={`absolute inset-0 z-0 ${selectedSlotId === backgroundSlot.id ? "ring-2 ring-inset ring-[#60a5fa]" : ""}`}
          aria-label="채팅방 배경 선택"
          onClick={() => onSelectSlot?.(backgroundSlot.id)}
        />
      ) : null}

      <div
        className="absolute inset-0 z-[1]"
        style={{
          backgroundColor: chatBackgroundColor || template.defaults.chatBackground,
          backgroundImage: backgroundImageUrl ? `url("${backgroundImageUrl}")` : undefined,
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
          backgroundSize: "cover",
        }}
      />

      <div
        className="absolute inset-x-0 z-10 overflow-x-hidden overflow-y-auto chatroom-scroll"
        style={{
          // v2-ext: iOS scrolls behind both chrome layers; Android keeps its header reserved.
          top: isIos ? "0%" : `${(canvasTopInset / previewCanvasHeight) * 100}%`,
          bottom: "0%",
        }}
      >
        <div className="relative w-full" style={{ aspectRatio: `${previewCanvasWidth} / ${contentCanvasHeight}` }}>
          <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" width={previewCanvasWidth} height={contentCanvasHeight} />
          {hotspots.map((hotspot, index) => (
            <button
              key={`${hotspot.slotId}-${index}-${hotspot.y}`}
              type="button"
              className="absolute z-20 bg-transparent"
              style={{
                left: `${(hotspot.x / previewCanvasWidth) * 100}%`,
                top: `${(hotspot.y / contentCanvasHeight) * 100}%`,
                width: `${(hotspot.width / previewCanvasWidth) * 100}%`,
                height: `${(hotspot.height / contentCanvasHeight) * 100}%`,
              }}
              aria-label={hotspot.slotId}
              onClick={() => onSelectSlot?.(hotspot.slotId)}
            />
          ))}
        </div>
      </div>

      {/* v2-ext: platform-specific chat headers; iOS centers the room title between capsule controls. */}
      <div className={`chatroom-header chatroom-header--${platform}`} style={{ color: headerForeground }}>
        {isIos ? <>
          <button aria-label="이전 화면" className="chatroom-header__capsule chatroom-header__back" onClick={selectHeaderIcon} style={{ backgroundColor: headerButtonBackground, color: menuIconColor }} type="button">
            <span className="chatroom-header__icon-button"><ArrowLeft aria-hidden="true" className="h-[62%] w-[62%]" strokeWidth={2} /></span>
            <span className="chatroom-header__count">762</span>
          </button>
          <strong className="chatroom-header__title">채팅방</strong>
          <div aria-label="채팅방 기능" className="chatroom-header__capsule chatroom-header__actions" role="group" style={{ backgroundColor: headerButtonBackground, color: menuIconColor }}>
            <button aria-label="검색" className="chatroom-header__icon-button" onClick={selectHeaderIcon} type="button"><Search aria-hidden="true" className="h-[62%] w-[62%]" /></button>
            <button aria-label="음성 통화" className="chatroom-header__icon-button" onClick={selectHeaderIcon} type="button"><Phone aria-hidden="true" className="h-[62%] w-[62%]" /></button>
            <button aria-label="더보기" className="chatroom-header__icon-button" onClick={selectHeaderIcon} type="button"><Menu aria-hidden="true" className="h-[62%] w-[62%]" /></button>
          </div>
        </> : <>
          <div className="chatroom-header__lead">
            <button aria-label="이전 화면" className="chatroom-header__icon-button" onClick={selectHeaderIcon} type="button"><ArrowLeft aria-hidden="true" className="h-[57%] w-[57%]" /></button>
            <strong className="chatroom-header__title">채팅방</strong>
          </div>
          <div aria-label="채팅방 기능" className="chatroom-header__actions" role="group" style={{ color: headerForeground }}>
            <button aria-label="검색" className="chatroom-header__icon-button" onClick={selectHeaderIcon} type="button"><Search aria-hidden="true" className="h-[57%] w-[57%]" strokeWidth={2.2} /></button>
            <button aria-label="음성 통화" className="chatroom-header__icon-button" onClick={selectHeaderIcon} type="button"><Phone aria-hidden="true" className="h-[57%] w-[57%]" strokeWidth={2.2} /></button>
            <button aria-label="더보기" className="chatroom-header__icon-button" onClick={selectHeaderIcon} type="button"><Menu aria-hidden="true" className="h-[57%] w-[57%]" strokeWidth={2.2} /></button>
          </div>
        </>}
      </div>

      <ChatroomInputBarV2
        platform={platform}
        iosAppearance={iosInputBarAppearance}
        inputBackground={inputBackground}
        sendButtonColor={sendButtonColor}
        inputTextColor={inputTextColor}
        sendIconColor={sendIconColor}
        menuIconColor={menuIconColor}
        menuButtonColor={menuButtonColor}
        inputSlot={inputSlot}
        sendSlot={sendSlot}
        inputTextSlot={inputTextSlot}
        sendIconSlot={sendIconSlot}
        menuIconSlot={menuIconSlot}
        menuButtonSlot={menuButtonSlot}
        selectedSlotId={selectedSlotId}
        onSelectSlot={onSelectSlot}
      />

      <style jsx>{`
        .chatroom-preview {
          container-type: inline-size;
        }

        .chatroom-header {
          position: absolute;
          z-index: 25;
          top: 3.6%;
          left: 4%;
          right: 4%;
          display: flex;
          height: 5.3%;
          align-items: center;
          justify-content: space-between;
          font-size: clamp(12px, 4.2cqw, 18px);
        }

        .chatroom-header__title {
          overflow: hidden;
          max-width: 52%;
          font-size: 1em;
          font-weight: 700;
          line-height: 1.2;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .chatroom-header__lead,
        .chatroom-header__actions,
        .chatroom-header__capsule {
          display: flex;
          flex: none;
          align-items: center;
        }

        .chatroom-header__lead {
          min-width: 0;
          gap: 0.12em;
        }

        .chatroom-header--android {
          display: grid;
          grid-template-columns: minmax(0, 1fr) auto;
          column-gap: clamp(2px, 1cqw, 5px);
        }

        .chatroom-header--android .chatroom-header__lead {
          width: 100%;
          gap: 0.08em;
        }

        .chatroom-header--android .chatroom-header__title {
          min-width: 0;
          max-width: none;
          flex: 1 1 auto;
        }

        .chatroom-header__actions {
          gap: 0.05em;
        }

        .chatroom-header__icon-button {
          display: grid;
          width: clamp(24px, 9cqw, 34px);
          height: clamp(26px, 10cqw, 38px);
          flex: none;
          place-items: center;
          padding: 0;
          border: 0;
          border-radius: 999px;
          color: inherit;
          background: transparent;
        }

        .chatroom-header--ios {
          display: grid;
          grid-template-columns: 1fr auto 1fr;
          justify-items: center;
          gap: 2%;
        }

        .chatroom-header--ios .chatroom-header__title {
          max-width: 100%;
          grid-column: 2;
          text-align: center;
        }

        .chatroom-header--ios .chatroom-header__capsule {
          height: 92%;
          border: 1px solid rgba(255, 255, 255, 0.12);
          border-radius: 999px;
          box-shadow: 0 2px 8px rgba(15, 23, 42, 0.1), inset 0 1px rgba(255, 255, 255, 0.08);
          backdrop-filter: blur(12px);
        }

        .chatroom-header--ios .chatroom-header__back {
          grid-column: 1;
          justify-self: start;
          gap: 0;
          padding: 0 0.58em 0 0.16em;
          color: inherit;
          cursor: pointer;
        }

        .chatroom-header__count {
          padding-right: 0.3em;
          font-variant-numeric: tabular-nums;
          font-size: 0.88em;
        }

        .chatroom-header--ios .chatroom-header__actions {
          grid-column: 3;
          justify-self: end;
          gap: 0.02em;
          padding: 0 0.12em;
        }

        .chatroom-header--ios .chatroom-header__icon-button {
          width: clamp(22px, 8cqw, 31px);
          height: clamp(24px, 9cqw, 35px);
        }

        .chatroom-scroll {
          scrollbar-width: thin;
          scrollbar-color: rgba(15, 23, 42, 0.26) transparent;
        }

        .chatroom-scroll::-webkit-scrollbar {
          width: 4px;
        }

        .chatroom-scroll::-webkit-scrollbar-track {
          background: transparent;
        }

        .chatroom-scroll::-webkit-scrollbar-thumb {
          border-radius: 999px;
          background: rgba(15, 23, 42, 0.26);
        }
      `}</style>
    </div>
  );
}

// v2-ext: platform-aware pill input modeled after iOS capsules and Android chat controls.
export function ChatroomInputBarV2({
  platform,
  iosAppearance = false,
  inputBackground,
  sendButtonColor,
  inputTextColor,
  sendIconColor,
  menuIconColor,
  menuButtonColor,
  inputSlot,
  sendSlot,
  inputTextSlot,
  sendIconSlot,
  menuIconSlot,
  menuButtonSlot,
  selectedSlotId,
  onSelectSlot,
}: {
  platform: ThemePlatform;
  iosAppearance?: boolean;
  inputBackground: string;
  sendButtonColor: string;
  inputTextColor: string;
  sendIconColor: string;
  menuIconColor: string;
  menuButtonColor: string;
  inputSlot?: ThemeAssetSlot;
  sendSlot?: ThemeAssetSlot;
  inputTextSlot?: ThemeAssetSlot;
  sendIconSlot?: ThemeAssetSlot;
  menuIconSlot?: ThemeAssetSlot;
  menuButtonSlot?: ThemeAssetSlot;
  selectedSlotId?: string;
  onSelectSlot?: (slotId: string) => void;
}) {
  const isIos = platform === "ios" || iosAppearance;

  return (
    <div
      className="chatroom-inputbar absolute inset-x-0 bottom-0 z-30"
      style={{
        height: `${inputBarHeightRatio * 100}%`,
      }}
    >
      <button
        type="button"
        className="absolute inset-0"
        aria-label="입력바 선택"
        onClick={() => {
          if (inputSlot) onSelectSlot?.(inputSlot.id);
        }}
      />

      <div
        className={`chatroom-inputbar__pill chatroom-inputbar__pill--${isIos ? "ios" : "android"} ${selectedSlotId === inputSlot?.id ? "chatroom-inputbar__pill--selected" : ""}`}
        style={{
          // v2-ext: preserve enough transparency for the timeline to pass visibly under the pill.
          backgroundColor: hexToRgba(inputBackground, isIos ? 0.78 : 0.86),
          color: inputTextColor,
        }}
      >
        <button type="button" aria-label="추가" className={`chatroom-inputbar__control ${selectedSlotId === menuIconSlot?.id || selectedSlotId === menuButtonSlot?.id ? "ring-2 ring-[#60a5fa]" : ""}`} style={{ backgroundColor: menuButtonColor, color: menuIconColor }} onClick={(event) => { event.stopPropagation(); onSelectSlot?.(menuIconSlot?.id ?? menuButtonSlot?.id ?? ""); }}>
          <Plus aria-hidden="true" className="h-[58%] w-[58%]" strokeWidth={2.2} />
        </button>

        <button
          type="button"
          className={`chatroom-inputbar__placeholder ${selectedSlotId === inputTextSlot?.id ? "ring-2 ring-[#60a5fa]" : ""}`}
          style={{ color: inputTextColor }}
          onClick={(event) => {
            event.stopPropagation();
            if (inputTextSlot) onSelectSlot?.(inputTextSlot.id);
          }}
        >사용자 입력</button>

        <button type="button" aria-label="이모지" className="chatroom-inputbar__control" style={{ backgroundColor: menuButtonColor, color: menuIconColor }} onClick={(event) => { event.stopPropagation(); onSelectSlot?.(menuIconSlot?.id ?? menuButtonSlot?.id ?? ""); }}>
          <Smile aria-hidden="true" className="h-[58%] w-[58%]" strokeWidth={2.1} />
        </button>

        <button type="button" aria-label={platform === "ios" ? "해시태그" : "보내기"} className={`chatroom-inputbar__control ${selectedSlotId === sendSlot?.id || selectedSlotId === sendIconSlot?.id ? "ring-2 ring-[#60a5fa]" : ""}`} style={{ backgroundColor: isIos ? menuButtonColor : sendButtonColor, color: isIos ? menuIconColor : sendIconColor }} onClick={(event) => { event.stopPropagation(); if (sendSlot) onSelectSlot?.(sendSlot.id); }}>
          {isIos ? <Hash aria-hidden="true" className="h-[58%] w-[58%]" strokeWidth={2.2} onClick={(event) => { event.stopPropagation(); if (sendIconSlot) onSelectSlot?.(sendIconSlot.id); }} /> : <SendHorizontal aria-hidden="true" className="h-[58%] w-[58%]" strokeWidth={2.5} onClick={(event) => { event.stopPropagation(); if (sendIconSlot) onSelectSlot?.(sendIconSlot.id); }} />}
        </button>
      </div>

      <style jsx>{`
        .chatroom-inputbar {
          pointer-events: none;
        }

        .chatroom-inputbar > button[aria-label="입력바 선택"] {
          z-index: 0;
          pointer-events: auto;
        }

        .chatroom-inputbar__pill {
          position: absolute;
          z-index: 1;
          left: 4.5%;
          right: 4.5%;
          bottom: 32%;
          display: flex;
          height: 75%;
          align-items: center;
          gap: clamp(3px, 1.8cqw, 8px);
          padding: 0 clamp(4px, 1.8cqw, 8px);
          border: 1px solid rgba(255, 255, 255, 0.66);
          border-radius: 999px;
          box-shadow: 0 4px 12px rgba(15, 23, 42, 0.14), inset 0 1px rgba(255, 255, 255, 0.36);
          backdrop-filter: blur(16px);
          pointer-events: auto;
        }

        .chatroom-inputbar__pill--selected {
          outline: 2px solid #60a5fa;
          outline-offset: -2px;
        }

        .chatroom-inputbar__control {
          display: grid;
          width: clamp(20px, 8.6cqw, 32px);
          height: clamp(20px, 8.6cqw, 32px);
          flex: none;
          place-items: center;
          padding: 0;
          border: 0;
          border-radius: 50%;
        }

        .chatroom-inputbar__placeholder {
          min-width: 0;
          flex: 1;
          overflow: hidden;
          padding: 0 0.2em;
          border: 0;
          border-radius: 999px;
          background: transparent;
          font-size: clamp(10px, 4.15cqw, 16px);
          font-weight: 500;
          line-height: 1;
          text-align: left;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .chatroom-inputbar__pill--ios .chatroom-inputbar__control:last-child {
          margin-left: -0.08em;
        }

        @media (prefers-reduced-motion: no-preference) {
          .chatroom-inputbar__control {
            transition: transform var(--tt-time-small-enter) var(--tt-ease-preview-press);
          }

          .chatroom-inputbar__control:active {
            transform: scale(0.9);
          }
        }
      `}</style>
    </div>
  );
}

function ChatroomInputBar({
  inputBackground,
  sendButtonColor,
  inputTextColor,
  sendIconColor,
  inputSlot,
  sendSlot,
  inputTextSlot,
  sendIconSlot,
  selectedSlotId,
  onSelectSlot,
}: {
  inputBackground: string;
  sendButtonColor: string;
  inputTextColor: string;
  sendIconColor: string;
  inputSlot?: ThemeAssetSlot;
  sendSlot?: ThemeAssetSlot;
  inputTextSlot?: ThemeAssetSlot;
  sendIconSlot?: ThemeAssetSlot;
  selectedSlotId?: string;
  onSelectSlot?: (slotId: string) => void;
}) {
  return (
    <div
      className={`absolute inset-x-0 bottom-0 z-30 border-t border-white/25 ${selectedSlotId === inputSlot?.id ? "ring-2 ring-inset ring-[#60a5fa]" : ""}`}
      style={{
        height: `${inputBarHeightRatio * 100}%`,
        backgroundColor: hexToRgba(inputBackground, 0.96),
      }}
    >
      <button
        type="button"
        className="absolute inset-0"
        aria-label="입력바 선택"
        onClick={() => {
          if (inputSlot) onSelectSlot?.(inputSlot.id);
        }}
      />

      <div className="relative flex h-full items-center gap-[clamp(0.45rem,2.8%,0.75rem)] px-[clamp(0.65rem,4%,1rem)] py-[clamp(0.35rem,2.2%,0.65rem)] [container-type:inline-size]">
        <span className="grid aspect-square h-[clamp(2rem,70%,2.65rem)] shrink-0 place-items-center rounded-full bg-[#edf6f8] text-[#078aa3]">
          <Plus className="h-[58%] w-[58%]" strokeWidth={2.4} />
        </span>

        <div className="flex h-[clamp(2rem,72%,2.8rem)] min-w-0 flex-1 items-center gap-[clamp(0.35rem,2.4%,0.6rem)] rounded-full bg-[#edf6f8] pl-[clamp(0.85rem,5%,1.35rem)] pr-[clamp(0.35rem,2%,0.5rem)]">
          <span className="min-w-0 flex-1 truncate text-[clamp(0.98rem,4.2cqw,1.55rem)] font-medium text-[#a8c1c8] ">메시지 입력</span>
          <span className="grid aspect-square h-[82%] shrink-0 place-items-center rounded-full bg-[#dbecef] text-[#386f79]">
            <Smile className="h-[58%] w-[58%]" strokeWidth={2.2} />
          </span>
        </div>

        <button
          type="button"
          className={`grid aspect-square h-[clamp(2rem,70%,2.65rem)] shrink-0 place-items-center rounded-full text-[#078aa3] ${selectedSlotId === sendSlot?.id ? "ring-2 ring-[#60a5fa]" : ""}`}
          style={{ backgroundColor: sendButtonColor }}
          onClick={(event) => {
            event.stopPropagation();
            if (sendSlot) onSelectSlot?.(sendSlot.id);
          }}
        >
          <SendHorizontal className="h-[58%] w-[58%]" strokeWidth={3} />
        </button>
      </div>
    </div>
  );
}

function drawChatPreview(
  ctx: CanvasRenderingContext2D,
  options: {
    defaults?: ThemeProjectAnalysis["previewDefaults"];
    platform: ThemePlatform;
    slots: Partial<Record<ThemeResourceRole, ThemeAssetSlot>>;
    selectedSlotId?: string;
    bubbleAssets: Record<string, BubbleAsset | undefined>;
    bubbleEdits: Partial<Record<ThemeResourceRole, BubbleEditState>>;
    myBubbleTextColor: string;
    friendBubbleTextColor: string;
    unreadCountColor: string;
    authorColor: string;
    profileImage?: HTMLImageElement | null;
    canvasHeight: number;
    compactScrollEnd: boolean;
    onHotspotsChange: (hotspots: Hotspot[]) => void;
    onCanvasHeightChange: (height: number) => void;
  },
) {
  const { defaults, platform, slots, selectedSlotId, bubbleAssets, bubbleEdits, myBubbleTextColor, friendBubbleTextColor, unreadCountColor, authorColor, profileImage, canvasHeight, compactScrollEnd, onHotspotsChange, onCanvasHeightChange } = options;

  ctx.clearRect(0, 0, previewCanvasWidth, canvasHeight);

  const hotspots: Hotspot[] = [];
  // v2-ext: iOS content begins below its header while the scroll viewport itself reaches behind it.
  let y = 62 + (platform === "ios" ? canvasTopInset : 0);
  let lastBubbleBottom = y;

  drawTimelineStamp(ctx, y - 24, "19:47", authorColor); // v2-ext: contrast with the chat background

  for (const [messageIndex, message] of sampleMessages.entries()) {
    const previousMessage = sampleMessages[messageIndex - 1];
    const nextMessage = sampleMessages[messageIndex + 1];
    // v2-ext: group adjacent messages from the same sender under one avatar/name row.
    const isGroupedIncoming = Boolean(
      !message.mine && previousMessage && !previousMessage.mine && previousMessage.author === message.author,
    );
    const hasSameSenderContinuation = Boolean(
      nextMessage && nextMessage.mine === message.mine && nextMessage.author === message.author,
    );
    const hasGroupedIncomingContinuation = !message.mine && hasSameSenderContinuation;
    const slot = slots[message.role];
    const edit = bubbleEdits[message.role];
    const asset = slot ? bubbleAssets[slot.id] ?? null : null;
    const size = getAutoBubbleSize(ctx, asset, platform, edit, message.text);
    const x = message.mine ? previewCanvasWidth - bubbleRightInset - size.width : bubbleLeftInset + 106;
    const avatarX = bubbleLeftInset;

    if (!message.mine && !isGroupedIncoming) {
      // v2-ext: use the selected profile art and align a larger avatar with the sender label.
      drawAvatar(ctx, profileImage, avatarX, y - 52, 100, message.author);
      ctx.fillStyle = authorColor;
      ctx.font = "32px Segoe UI, Noto Sans KR, sans-serif";
      ctx.fillText(message.author, x + 10, y - 16); // v2-ext: left padding for the sender name
    }

    drawBubble(ctx, {
      asset,
      edit,
      platform,
      x,
      y,
      width: size.width,
      height: size.height,
      text: message.text,
      fill: message.mine ? (defaults?.myBubble ?? "#facc15") : (defaults?.friendBubble ?? "#ffffff"),
      textColor: message.mine ? myBubbleTextColor : friendBubbleTextColor,
      selected: selectedSlotId === slot?.id,
    });

    if (slot) hotspots.push({ slotId: slot.id, x, y, width: size.width, height: size.height });

    const unreadCount = message.mine ? 0 : message.role === "bubble_you_1" ? 2 : 8;
    if (unreadCount > 0) {
      drawUnreadBadge(ctx, x + size.width + 14, y + size.height - 38, unreadCountColor, unreadCount);
    }

    // v2-ext: show a timestamp once at the end of each consecutive same-sender message group.
    if (!hasSameSenderContinuation) {
      ctx.fillStyle = authorColor; // v2-ext: timestamp contrasts with the chat background
      ctx.font = "26px Segoe UI, sans-serif";
      ctx.textAlign = message.mine ? "right" : "left";
      ctx.fillText(message.mine ? "23:55" : "19:47", message.mine ? x - 20 : x + size.width + 72, y + size.height - 8);
      ctx.textAlign = "left";
    }

    lastBubbleBottom = y + size.height;
    y += size.height + (message.mine ? 56 : hasGroupedIncomingContinuation ? 24 : 72);
  }

  // v2-ext: keep enough trailing canvas below the last message for scrolling it above the floating input.
  // The app leaves space for the overlay and a small visible gap, measured from
  // the bubble itself rather than the next-message spacing or a minimum canvas.
  const requiredCanvasHeight = compactScrollEnd
    ? lastBubbleBottom + inputBarHeight + 54
    : Math.max(minScrollCanvasHeight, y + canvasBottomInset);
  if (Math.abs(requiredCanvasHeight - canvasHeight) > 1) {
    onCanvasHeightChange(requiredCanvasHeight);
  }

  if (!compactScrollEnd) drawTimelineStamp(ctx, Math.min(canvasHeight - 56, y + 26), "23:55", authorColor); // v2-ext: contrast with the chat background
  onHotspotsChange(hotspots);
}

function drawTimelineStamp(ctx: CanvasRenderingContext2D, y: number, label: string, textColor: string) { // v2-ext: use the background-aware foreground
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  roundRect(ctx, 470, y, 140, 44, 22);
  ctx.fill();
  ctx.fillStyle = textColor; // v2-ext: readable on light and dark backgrounds
  ctx.font = "24px Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(label, 540, y + 30);
  ctx.textAlign = "left";
}

function drawAvatar(ctx: CanvasRenderingContext2D, image: HTMLImageElement | null | undefined, x: number, y: number, size: number, name: string) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = "rgba(255,255,255,0.88)";
  ctx.fillRect(x, y, size, size);
  if (image?.complete && image.naturalWidth > 0) {
    const scale = Math.max(size / image.naturalWidth, size / image.naturalHeight);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    ctx.drawImage(image, x + (size - width) / 2, y + (size - height) / 2, width, height);
  } else {
    ctx.fillStyle = "rgba(52,120,212,0.16)";
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = "#245fae";
    ctx.font = `bold ${Math.round(size * 0.46)}px Segoe UI, Noto Sans KR, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(name.slice(0, 1), x + size / 2, y + size / 2 + 1);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
  }
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(15,23,42,0.14)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawUnreadBadge(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, count: number) {
  const label = String(count);
  ctx.fillStyle = color;
  ctx.font = "bold 22px Segoe UI, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(label, x, y + 24);
  ctx.textAlign = "left";
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
  return ctx;
}

function fileSignature(file?: ThemeProjectFile) {
  if (!file) return "";
  return `${file.path}:${file.size}:${file.file?.lastModified ?? file.sourceUrl ?? ""}:${file.previewUrl ?? ""}:${file.previewName ?? ""}`;
}

function mapMarkersToPreview(source: BubbleAsset, preview: BubbleAsset) {
  return {
    top: mapMarkerRange(source.markers.top, source.innerCanvas.width, preview.innerCanvas.width),
    bottom: mapMarkerRange(source.markers.bottom, source.innerCanvas.width, preview.innerCanvas.width),
    left: mapMarkerRange(source.markers.left, source.innerCanvas.height, preview.innerCanvas.height),
    right: mapMarkerRange(source.markers.right, source.innerCanvas.height, preview.innerCanvas.height),
  };
}

function mapMarkerRange(range: { start: number; end: number }, sourceInnerSize: number, previewInnerSize: number) {
  const scale = previewInnerSize / Math.max(1, sourceInnerSize);
  return {
    start: clamp(Math.round((range.start - 1) * scale) + 1, 1, previewInnerSize),
    end: clamp(Math.round((range.end - 1) * scale) + 1, 1, previewInnerSize),
  };
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function selectPreviewFiles(analysis: ThemeProjectAnalysis) {
  return {
    chat_background: findBestFile(analysis, "chat_background"),
    bubble_me_1: findBestFile(analysis, "bubble_me_1"),
    bubble_me_2: findBestFile(analysis, "bubble_me_2"),
    bubble_you_1: findBestFile(analysis, "bubble_you_1"),
    bubble_you_2: findBestFile(analysis, "bubble_you_2"),
  };
}

function hexToRgba(hex: string, alpha: number) {
  const functionalMatch = hex.match(/^rgba?\(\s*(\d+(?:\.\d+)?)\s*[, ]\s*(\d+(?:\.\d+)?)\s*[, ]\s*(\d+(?:\.\d+)?)/i);
  if (functionalMatch) return `rgba(${functionalMatch[1]}, ${functionalMatch[2]}, ${functionalMatch[3]}, ${alpha})`;
  if (hex === "transparent") return hex;
  const normalized = hex.replace("#", "");
  const full = normalized.length === 3 ? normalized.split("").map((char) => `${char}${char}`).join("") : normalized;
  const value = Number.parseInt(full, 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function getReadableTextColor(hex: string) {
  const normalized = normalizeHexForContrast(hex);
  const value = Number.parseInt(normalized, 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? "#111827" : "#FFFFFF";
}

function getContrastingHeaderColor(image: HTMLImageElement) {
  const canvas = document.createElement("canvas");

  const sampleWidth = 36;
  const sampleHeight = 24;

  canvas.width = sampleWidth;
  canvas.height = sampleHeight;

  const ctx = canvas.getContext("2d");
  if (!ctx) return "#FFFFFF";

  const sourceX = 0;
  const sourceY = 0;
  const sourceWidth = image.naturalWidth;
  const sourceHeight = image.naturalHeight * 0.08; // 상단 8%만 사용

  ctx.drawImage(
    image,
    sourceX,
    sourceY,
    sourceWidth,
    sourceHeight,
    0,
    0,
    sampleWidth,
    sampleHeight
  );

  const { data } = ctx.getImageData(0, 0, sampleWidth, sampleHeight);

  let luminanceTotal = 0;
  let sampleCount = 0;

  for (let index = 0; index < data.length; index += 4) {
    const alpha = data[index + 3] / 255;
    if (alpha <= 0) continue;

    const r = data[index];
    const g = data[index + 1];
    const b = data[index + 2];

    luminanceTotal += (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    sampleCount += 1;
  }

  if (sampleCount === 0) return "#FFFFFF";

  const averageLuminance = luminanceTotal / sampleCount;

  return averageLuminance > 0.55 ? "#191919" : "#FFFFFF";
}

function normalizeHexForContrast(hex: string) {
  const normalized = hex.replace("#", "");
  if (normalized.length === 3) {
    return normalized.split("").map((char) => `${char}${char}`).join("");
  }
  if (normalized.length === 8) {
    return normalized.slice(2);
  }
  return normalized.slice(-6);
}
