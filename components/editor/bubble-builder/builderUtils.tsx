"use client";

import { useSyncExternalStore } from "react";
import { type BubbleFamilyDesignSpec } from "@/lib/theme/bubbleBuilder";
import { DecorationFiles } from "./types";

export const clampNumber = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));


export const decorationMimeTypes = new Set(["image/png", "image/jpeg", "image/webp"]);


/**
 * 지금 어느 셸을 쓸지.
 *
 * 두 셸을 CSS로만 감추면 둘 다 마운트돼서 미리보기가 두 벌 돌아간다 — 캔버스 DOM도, 크기를
 * 지켜보는 ResizeObserver도, 줌·이동 상태도 두 개다. 감춰진 쪽은 크기가 0이라 배율 계산이
 * 엉뚱한 값으로 돌고, 화면 폭이 바뀌어 셸이 교대하면 그 값이 그대로 나타난다.
 *
 * 다이얼로그는 열 때 비로소 마운트되는 클라이언트 전용 트리라 서버 렌더 값이 쓰일 일이 없다.
 * 그래도 `useSyncExternalStore`를 쓰는 것은 첫 클라이언트 렌더부터 올바른 값을 읽어 한 프레임의
 * 깜빡임을 없애기 위해서다.
 */
export const desktopShellQuery = "(min-width: 1024px)";


export function useDesktopShell() {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(desktopShellQuery);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(desktopShellQuery).matches,
    () => true,
  );
}


/**
 * "이번에 무언가 바꿨는가"를 재는 지문.
 *
 * `updatedAt`은 뺀다 — 값이 그대로여도 손대는 순간마다 올라가서, 넣어 두면 늘 바뀐 것이 된다.
 * 올린 원본 파일도 함께 센다. 이미지 세 장을 얹고 닫으면 그 세 장이 통째로 사라지는데,
 * 디자인 값만 보면 레이어가 지워진 경우와 구분되지 않는다.
 */
export function getBubbleEditSignature(spec: BubbleFamilyDesignSpec, decorationFiles: DecorationFiles) {
  const files = Object.entries(decorationFiles)
    .filter((entry): entry is [string, File] => Boolean(entry[1]))
    .map(([layerId, file]) => `${layerId}:${file.name}:${file.size}:${file.lastModified}`)
    .sort();
  return JSON.stringify({ design: spec.design, files });
}
