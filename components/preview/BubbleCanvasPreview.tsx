"use client";

import { useEffect, useRef, useState } from "react";
import { loadNinePatchBlob } from "@/lib/theme/android/ninepatch";
import { loadCachedBubbleAsset } from "@/lib/theme/preview/bubbleAssetCache";
import { drawBubble, getAutoBubbleSize } from "@/lib/theme/preview/bubbleCanvas";
import { isAndroidNinePatchSourceName } from "@/lib/theme/sourceImage";
import type { BubbleEditState } from "@/lib/theme/project/state";
import type { BubbleAsset, BubbleSlot, ThemePlatform } from "@/lib/theme/types";

// 갤러리 모달용: 편집기(ChatroomPreview)와 동일한 캔버스 9-slice 로직으로 말풍선 하나를 렌더한다.
// 소스 픽셀 공간에서 그린 뒤 scale로 CSS 축소해 표시 → 편집기와 픽셀 단위로 일치.
export default function BubbleCanvasPreview({
  imageUrl,
  sourceFile,
  sourceName,
  platform,
  slot,
  edit,
  text,
  textColor,
  fillColor,
  scale,
  className,
  onFirstDraw,
}: {
  imageUrl?: string;
  sourceFile?: File;
  sourceName?: string;
  platform: ThemePlatform;
  slot: BubbleSlot;
  edit?: BubbleEditState;
  text: string;
  textColor: string;
  fillColor: string;
  scale: number;
  className?: string;
  /** 소스를 받아 그렸거나(`drawn`), 소스가 없거나 받지 못해 기본 말풍선으로 그렸을 때(`fallback`) 한 번 부른다. 받는 중의 임시 그림은 세지 않는다. */
  onFirstDraw?: (result: "drawn" | "fallback") => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [asset, setAsset] = useState<BubbleAsset | null>(null);
  const [sourceSettled, setSourceSettled] = useState(false);
  const onFirstDrawRef = useRef(onFirstDraw);
  onFirstDrawRef.current = onFirstDraw;
  const firstDrawSentRef = useRef(false);

  useEffect(() => {
    let active = true;
    const sourceUrl = imageUrl;
    const sourcePath = sourceName ?? sourceFile?.name ?? sourceUrl?.split("?")[0] ?? "";
    const sourceKey = sourceFile
      ? `${sourceFile.name}:${sourceFile.size}:${sourceFile.lastModified}`
      : sourceUrl?.split("?")[0] ?? sourcePath;

    if (!sourceFile && !sourceUrl) {
      setAsset(null);
      setSourceSettled(true);
      return () => {
        active = false;
      };
    }

    (async () => {
      try {
        // 편집기와 동일한 소스 캔버스(innerCanvas/fullCanvas)를 고르도록 원본 URL의 .9.png 여부를 이름에 보존한다.
        const isNinePatch = isAndroidNinePatchSourceName(sourcePath);
        // 서명 URL은 재발급될 때마다 쿼리가 바뀌므로 경로만 캐시 키로 쓴다.
        const loaded = await loadCachedBubbleAsset(`${sourcePath}:${sourceKey}:${slot}`, async () => {
          const blob = sourceFile ?? await (async () => {
            const response = await fetch(sourceUrl!);
            if (!response.ok) throw new Error(`bubble image fetch failed: ${sourcePath}`);
            return response.blob();
          })();
          return loadNinePatchBlob(blob, `${slot}-bubble${isNinePatch ? ".9" : ""}.png`, slot);
        });
        if (active) setAsset(loaded);
      } catch {
        if (active) setAsset(null);
      }
      if (active) setSourceSettled(true);
    })();
    return () => {
      active = false;
    };
  }, [imageUrl, slot, sourceFile, sourceName]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let active = true;
    const render = () => {
    if (!active) return;
    const { width, height } = getAutoBubbleSize(ctx, asset, platform, edit, text);
    canvas.width = width;
    canvas.height = height;
    ctx.clearRect(0, 0, width, height);
    drawBubble(ctx, { asset, edit, platform, x: 0, y: 0, width, height, text, fill: fillColor, textColor });
    canvas.style.width = `${Math.round(width * scale)}px`;
    canvas.style.height = `${Math.round(height * scale)}px`;
    };
    const reportFirstDraw = () => {
      if (!active || !sourceSettled || firstDrawSentRef.current) return;
      firstDrawSentRef.current = true;
      onFirstDrawRef.current?.(asset ? "drawn" : "fallback");
    };
    render();
    // 글꼴이 바뀌면 말풍선 크기도 바뀐다. 최종 글꼴로 그린 뒤에 알린다.
    if (document.fonts) void document.fonts.ready.then(() => { render(); reportFirstDraw(); });
    else reportFirstDraw();
    return () => { active = false; };
  }, [asset, sourceSettled, platform, edit, text, textColor, fillColor, scale]);

  return <canvas ref={canvasRef} className={className} />;
}
