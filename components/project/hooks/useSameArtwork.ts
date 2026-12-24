"use client";

import { useEffect, useState } from "react";
import { isSameArtwork, type ArtworkPixels } from "../aiArtworkIdentity";

const SIZE = 96;

async function readPixels(url: string): Promise<ArtworkPixels | undefined> {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return undefined;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, SIZE, SIZE);
  context.drawImage(image, 0, 0, SIZE, SIZE);
  return context.getImageData(0, 0, SIZE, SIZE);
}

/** 두 이미지가 같은 그림인지 화면에서 확인한다. 읽지 못하면 다른 그림으로 본다. */
export function useSameArtwork(a: string | undefined, b: string | undefined, knownSame = false): boolean {
  const [same, setSame] = useState<string>();
  const key = a && b ? `${a}\n${b}` : undefined;
  // URL이나 sha256이 같으면 픽셀을 읽을 필요가 없다.
  const identical = knownSame || Boolean(a && a === b);
  useEffect(() => {
    if (!a || !b || identical) return;
    let active = true;
    void Promise.all([readPixels(a), readPixels(b)])
      .then(([first, second]) => { if (active && first && second && isSameArtwork(first, second)) setSame(`${a}\n${b}`); })
      .catch(() => { /* 비교하지 못하면 두 칸으로 보여 준다. */ });
    return () => { active = false; };
  }, [a, b, identical]);
  return identical || (key !== undefined && same === key);
}
