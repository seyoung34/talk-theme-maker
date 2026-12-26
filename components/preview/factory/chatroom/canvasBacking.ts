"use client";

import { useLayoutEffect, useState, type RefObject } from "react";
import { previewCanvasWidth } from "./layout";

export type CanvasDeviceSize = { width: number; height: number };

/** iOS Safari가 그릴 수 있는 캔버스 넓이의 상한. 긴 문구로 캔버스가 길어지면 배율을 낮춰 맞춘다. */
const maxCanvasArea = 16_777_216;

/**
 * 화면에 놓인 크기(기기 픽셀)에서 백킹 크기와 배율을 정한다. 논리 좌표는 늘 폭 1080이다.
 * 측정값이 없으면(테스트·숨은 요소) 논리 크기 그대로 그린다.
 */
export function getChatCanvasBacking(device: CanvasDeviceSize | null, contentHeight: number) {
  const measured = device && device.width > 0 ? device.width : previewCanvasWidth;
  const maxScale = Math.sqrt(maxCanvasArea / (previewCanvasWidth * contentHeight));
  const width = Math.max(1, Math.min(measured, Math.floor(previewCanvasWidth * maxScale)));
  const scale = width / previewCanvasWidth;
  const expected = Math.max(1, Math.round(contentHeight * scale));
  // 레이아웃이 반올림한 높이와 1~2px 다르면 글자가 세로로 다시 리샘플된다. 같은 내용을 잰 값이면 그쪽을 쓴다.
  const height = device && width === device.width && Math.abs(device.height - expected) <= 2 ? device.height : expected;
  return { width, height, scale };
}

/** 백킹 크기를 맞추고 비운 뒤 1080 논리 좌표로 되돌린다. 크기가 같으면 다시 할당하지 않는다. */
export function fitChatCanvas(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, device: CanvasDeviceSize | null, contentHeight: number) {
  const { width, height, scale } = getChatCanvasBacking(device, contentHeight);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.imageSmoothingQuality = "high";
}

/**
 * CSS 크기 × 화면 배율. 브라우저가 알려 준 기기 픽셀 상자는 반올림 방향을 맞추는 데만 쓴다.
 * 배율을 흉내 내는 환경(개발자 도구 기기 모드)은 그 상자에 CSS 픽셀을 그대로 넣기 때문이다.
 */
export function toDevicePixels(cssSize: number, ratio: number, reported?: number) {
  const computed = cssSize * ratio;
  return reported !== undefined && Math.abs(reported - computed) <= 1 ? reported : Math.round(computed);
}

/** 캔버스가 차지하는 기기 픽셀 크기. 폭·화면 배율이 바뀌면 새 값을 준다. */
export function useCanvasDeviceSize(canvasRef: RefObject<HTMLCanvasElement | null>) {
  const [size, setSize] = useState<CanvasDeviceSize | null>(null);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const update = (cssWidth: number, cssHeight: number, box?: ResizeObserverSize) => {
      const ratio = window.devicePixelRatio || 1;
      const width = toDevicePixels(cssWidth, ratio, box?.inlineSize);
      const height = toDevicePixels(cssHeight, ratio, box?.blockSize);
      if (width <= 0 || height <= 0) return;
      setSize((current) => (current?.width === width && current.height === height ? current : { width, height }));
    };
    if (typeof ResizeObserver === "undefined") return;

    // 크기는 관찰자 한 곳에서만 잰다. `clientWidth`(정수)로도 재면 반올림이 1px 엇갈려 두 값이 번갈아 상태를 바꾸고 계속 다시 그린다.
    // 첫 알림은 관찰을 시작한 프레임이 그려지기 전에 온다.
    const observer = new ResizeObserver(([entry]) => {
      if (entry) update(entry.contentRect.width, entry.contentRect.height, entry.devicePixelContentBoxSize?.[0]);
    });
    const observe = () => {
      try {
        observer.observe(canvas, { box: "device-pixel-content-box" });
      } catch {
        // Safari는 기기 픽셀 상자를 지원하지 않는다.
        observer.observe(canvas);
      }
    };
    observe();
    // CSS 폭은 그대로이고 배율만 바뀌면(모니터 이동) 관찰자가 알리지 않을 수 있어 다시 관찰해 값을 받는다.
    const reobserve = () => { observer.disconnect(); observe(); };
    window.addEventListener("resize", reobserve);
    return () => { observer.disconnect(); window.removeEventListener("resize", reobserve); };
  }, [canvasRef]);

  return size;
}
