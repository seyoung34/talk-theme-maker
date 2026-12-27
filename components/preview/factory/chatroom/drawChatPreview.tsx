"use client";

import { type BubbleEditState } from "@/components/project/projectModel";
import { drawBubble, getAutoBubbleSize } from "@/lib/theme/preview/bubbleCanvas";
import type { ThemeProjectAnalysis } from "@/lib/theme/project/types";
import type { ThemeAssetSlot } from "@/lib/theme/templates";
import type { BubbleAsset, ThemePlatform, ThemeResourceRole } from "@/lib/theme/types";
import { type ChatMessageTexts, Hotspot, previewCanvasWidth, canvasTopInset, sampleMessages, bubbleRightInset, bubbleLeftInset, inputBarHeight, minScrollCanvasHeight, canvasBottomInset } from "./layout";

export function drawChatPreview(
  ctx: CanvasRenderingContext2D,
  options: {
    defaults?: ThemeProjectAnalysis["previewDefaults"];
    platform: ThemePlatform;
    slots: Partial<Record<ThemeResourceRole, ThemeAssetSlot>>;
    selectedSlotId?: string;
    /** 끄면 선택 상태와 무관하게 말풍선 선택선을 그리지 않는다. */
    showSelectionOutline?: boolean;
    bubbleAssets: Record<string, BubbleAsset | undefined>;
    bubbleEdits: Partial<Record<ThemeResourceRole, BubbleEditState>>;
    myBubbleTextColor: string;
    friendBubbleTextColor: string;
    unreadCountColor: string;
    authorColor: string;
    profileImage?: HTMLImageElement | null;
    canvasHeight: number;
    compactScrollEnd: boolean;
    messageTexts?: ChatMessageTexts;
    onHotspotsChange: (hotspots: Hotspot[]) => void;
    onCanvasHeightChange: (height: number) => void;
  },
) {
  const { defaults, platform, slots, selectedSlotId, showSelectionOutline = true, bubbleAssets, bubbleEdits, myBubbleTextColor, friendBubbleTextColor, unreadCountColor, authorColor, profileImage, canvasHeight, compactScrollEnd, messageTexts, onHotspotsChange, onCanvasHeightChange } = options;

  ctx.clearRect(0, 0, previewCanvasWidth, canvasHeight);

  const hotspots: Hotspot[] = [];
  // v2-ext: iOS content begins below its header while the scroll viewport itself reaches behind it.
  let y = 110 + (platform === "ios" ? canvasTopInset : 0);
  let lastBubbleBottom = y;

  drawTimelineStamp(ctx, y - 100, sampleMessages[0].time, authorColor); // v2-ext: contrast with the chat background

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
    const text = messageTexts?.[messageIndex] ?? message.text;
    const size = getAutoBubbleSize(ctx, asset, platform, edit, text);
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
      text,
      fill: message.mine ? (defaults?.myBubble ?? "#facc15") : (defaults?.friendBubble ?? "#ffffff"),
      textColor: message.mine ? myBubbleTextColor : friendBubbleTextColor,
      selected: showSelectionOutline && selectedSlotId === slot?.id,
    });

    if (slot) hotspots.push({ slotId: slot.id, x, y, width: size.width, height: size.height, messageIndex });

    const unreadCount = message.mine ? 0 : message.role === "bubble_you_1" ? 2 : 8;
    if (unreadCount > 0) {
      drawUnreadBadge(ctx, x + size.width + 14, y + size.height - 38, unreadCountColor, unreadCount);
    }

    // v2-ext: show a timestamp once at the end of each consecutive same-sender message group.
    if (!hasSameSenderContinuation) {
      ctx.fillStyle = authorColor; // v2-ext: timestamp contrasts with the chat background
      ctx.font = "26px Segoe UI, sans-serif";
      ctx.textAlign = message.mine ? "right" : "left";
      ctx.fillText(message.time, message.mine ? x - 20 : x + size.width + 72, y + size.height - 8);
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

  if (!compactScrollEnd) drawTimelineStamp(ctx, Math.min(canvasHeight - 56, y + 26), sampleMessages[sampleMessages.length - 1].time, authorColor); // v2-ext: contrast with the chat background
  onHotspotsChange(hotspots);
}


export function drawTimelineStamp(ctx: CanvasRenderingContext2D, y: number, label: string, textColor: string) { // v2-ext: use the background-aware foreground
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  roundRect(ctx, 470, y, 140, 44, 22);
  ctx.fill();
  ctx.fillStyle = textColor; // v2-ext: readable on light and dark backgrounds
  ctx.font = "24px Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(label, 540, y + 30);
  ctx.textAlign = "left";
}


export function drawAvatar(ctx: CanvasRenderingContext2D, image: HTMLImageElement | null | undefined, x: number, y: number, size: number, name: string) {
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


export function drawUnreadBadge(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, count: number) {
  const label = String(count);
  ctx.fillStyle = color;
  ctx.font = "bold 22px Segoe UI, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(label, x, y + 24);
  ctx.textAlign = "left";
}


export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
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
