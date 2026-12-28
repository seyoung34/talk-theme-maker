import type { ThemeProjectFile } from "@/lib/theme/project/types";
import { loadNinePatchBlob } from "@/lib/theme/android/ninepatch";
import { androidMarkersToBubbleGeometry, resolveBubbleGeometry } from "@/lib/theme/bubbleGeometry";
import { themeColorRgbHex } from "@/lib/theme/color";
import type { BubbleGeometry, Insets, Markers, StretchPoint, ThemePlatform } from "@/lib/theme/types";

export type ImageColorPalette = {
  representative: string;
  average: string;
  top: string;
  bottom: string;
  accent: string;
  /** 잠금화면 안내 문구가 놓이는 영역의 색. 다른 이미지에서는 쓰지 않는다. 투명해서 읽을 수 없으면 없다. */
  passcodeText?: PasscodeTextArea;
  /** 말풍선 글자가 놓이는 자리의 색. 말풍선 분석을 요청했을 때만 있다. */
  textSurface?: string;
};

/** 분석할 이미지가 말풍선일 때, 글자 자리를 찾는 재료. */
export type BubbleTextSource = {
  platform: ThemePlatform;
  /** 나인패치 판정에 쓰는 원본 이름. 미리보기와 같은 값이어야 한다. */
  name: string;
  /** 저장한 말풍선 조정값. 없으면 이미지의 marker를 쓴다. */
  edit?: { geometry?: BubbleGeometry; markers?: Markers; insets?: Insets; stretch?: StretchPoint };
};

/** 영역의 평균색과, 그 안에서 어두운 쪽·밝은 쪽을 대표하는 색(밝기 10%·90% 자리). */
export type PasscodeTextArea = { average: string; dark: string; light: string };

/**
 * 반투명한 부분만 배경색과 섞고, **알파는 그대로 남긴다.**
 *
 * 예전에는 캔버스를 배경색으로 칠한 뒤 이미지를 그렸다. 그러면 모든 픽셀이 불투명해져서
 * 아래 집계 함수들의 `alpha < 0.15` 걸러내기가 무력해지고, **투명한 여백이 배경색 표로 전부
 * 집계된다.** 말풍선에서 이게 치명적이었다 — 나인패치 아트보드는 실제 말풍선보다 훨씬 커서
 * (빌더 기본값이 250×230 캔버스에 95×80 본체, 즉 13%) 평균의 대부분이 채팅방 배경이 됐다.
 * 그 평균으로 글자색을 정하니 "말풍선이 아니라 채팅방 배경에 대비되는 색"이 나왔다.
 *
 * 배경을 섞는 것 자체는 필요하다. 반투명한 말풍선은 뒤에 깔린 것과 합쳐진 색으로 보이기
 * 때문이다. 다만 그 판정에 **완전히 투명한 자리가 한 표를 행사하면 안 된다.**
 */
export function compositeOverBackground(pixels: Uint8ClampedArray, backgroundColor: string) {
  const background = hexRgb(themeColorRgbHex(backgroundColor));
  for (let index = 0; index < pixels.length; index += 4) {
    const alpha = pixels[index + 3] / 255;
    if (alpha >= 1) continue;
    pixels[index] = pixels[index] * alpha + background.red * (1 - alpha);
    pixels[index + 1] = pixels[index + 1] * alpha + background.green * (1 - alpha);
    pixels[index + 2] = pixels[index + 2] * alpha + background.blue * (1 - alpha);
  }
}

export async function extractThemeImagePalette(file: ThemeProjectFile, options: { backgroundColor?: string; bubble?: BubbleTextSource } = {}): Promise<ImageColorPalette> {
  /**
   * 바이트 → 원본 URL → 미리보기 URL 순으로 찾는다.
   *
   * catalog 참조 슬롯에는 앞의 둘이 없다. 바이트를 내려받지 않는 것이 그 최적화의 목적이고,
   * 업로드를 고른 상태라 template 기본 URL도 잡히지 않는다. 미리보기까지 보지 않으면 자동 색상이
   * "분석할 배경 이미지가 없습니다"로 실패한다.
   *
   * 미리보기는 축소본일 수 있지만 팔레트 추출에는 문제가 없다 — 이 함수는 픽셀을 리샘플해 대표색을
   * 고르므로 해상도가 아니라 색 분포가 근거다. 원본이 있으면 여전히 원본을 먼저 쓴다.
   */
  const remoteUrl = file.sourceUrl ?? file.previewUrl;
  const blob = file.file ?? (remoteUrl ? await fetch(remoteUrl).then((response) => {
    if (!response.ok) throw new Error("배경 이미지를 불러오지 못했습니다.");
    return response.blob();
  }) : null);
  if (!blob) throw new Error("분석할 배경 이미지가 없습니다.");

  const bitmap = await createImageBitmap(blob);
  try {
    const width = Math.max(1, Math.min(64, bitmap.width));
    const height = Math.max(1, Math.min(64, Math.round((bitmap.height / Math.max(1, bitmap.width)) * width)));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("이미지 색상을 분석할 수 없습니다.");
    context.drawImage(bitmap, 0, 0, width, height);
    const pixels = context.getImageData(0, 0, width, height).data;
    if (options.backgroundColor) compositeOverBackground(pixels, options.backgroundColor);
    const topRows = Math.max(1, Math.ceil(height * 0.15));
    const bottomStart = Math.max(0, height - topRows);
    const average = averageColor(pixels, width, height);
    return {
      representative: dominantColor(pixels, width, height),
      average,
      top: dominantColor(pixels, width, topRows),
      bottom: dominantColor(pixels, width, topRows, bottomStart),
      accent: accentColor(pixels, width, height, average),
      passcodeText: passcodeTextArea(pixels, width, height),
      ...(options.bubble ? { textSurface: await bubbleTextSurface(blob, options.bubble, options.backgroundColor) } : {}),
    };
  } finally {
    bitmap.close();
  }
}

/**
 * 말풍선 글자 상자(content inset) 안에서 가장 넓은 색. 그림 전체를 평균하면 몸통 밖의 캐릭터 장식이 섞여,
 * 어두운 말풍선에 큰 흰 캐릭터가 있으면 밝은 말풍선으로 보인다. 읽지 못하면 `undefined`이고 호출부가 평균색을 쓴다.
 */
async function bubbleTextSurface(blob: Blob, { platform, name, edit }: BubbleTextSource, backgroundColor?: string): Promise<string | undefined> {
  try {
    const asset = await loadNinePatchBlob(blob, name, "me");
    const { width, height } = asset.innerCanvas;
    const own = androidMarkersToBubbleGeometry(asset.markers, width, height);
    const { contentInsets } = edit
      ? resolveBubbleGeometry({ platform, ...edit, fallbackMarkers: asset.markers, fallbackInsets: own.contentInsets, fallbackStretch: own.stretch, width, height })
      : own;
    const boxWidth = Math.max(1, width - contentInsets.left - contentInsets.right);
    const boxHeight = Math.max(1, height - contentInsets.top - contentInsets.bottom);
    const context = asset.innerCanvas.getContext("2d", { willReadFrequently: true });
    if (!context) return undefined;
    const pixels = context.getImageData(contentInsets.left, contentInsets.top, boxWidth, boxHeight).data;
    if (backgroundColor) compositeOverBackground(pixels, backgroundColor);
    // 글자 자리가 비어 있으면(테두리만 있는 말풍선) 글자는 뒤의 채팅방 배경 위에 놓인다.
    const hasBody = pixels.some((alpha, index) => index % 4 === 3 && alpha >= 0.15 * 255);
    if (!hasBody) return backgroundColor ? themeColorRgbHex(backgroundColor) : undefined;
    return dominantColor(pixels, boxWidth, boxHeight);
  } catch {
    return undefined;
  }
}

/**
 * 잠금화면 이미지에서 "암호" 제목·안내 문구·입력 표시가 덮는 자리.
 *
 * 이미지는 키패드 위쪽 영역(대략 3:4)에 가운데를 맞춰 채워지므로 먼저 보이는 부분을 구하고, 그 안의 가운데 띠를 읽는다.
 * 띠의 비율은 미리보기(`PasscodePreview`)와 엔진의 `measureLockPreviewOverlap`이 쓰는 자리와 같다.
 */
export function passcodeTextArea(pixels: Uint8ClampedArray, width: number, height: number): PasscodeTextArea | undefined {
  const visibleWidth = Math.min(width, height * 0.75);
  const visibleHeight = Math.min(height, width / 0.75);
  const left = (width - visibleWidth) / 2;
  const top = (height - visibleHeight) / 2;
  const colors: { red: number; green: number; blue: number; luminance: number }[] = [];
  for (let y = Math.floor(top + visibleHeight * 0.38); y < Math.min(height, Math.ceil(top + visibleHeight * 0.62)); y += 1) {
    for (let x = Math.floor(left + visibleWidth * 0.2); x < Math.min(width, Math.ceil(left + visibleWidth * 0.8)); x += 1) {
      const index = (y * width + x) * 4;
      if (pixels[index + 3] < 0.15 * 255) continue;
      const [red, green, blue] = [pixels[index], pixels[index + 1], pixels[index + 2]];
      const linear = [red, green, blue].map((value) => (value / 255 <= 0.03928 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
      colors.push({ red, green, blue, luminance: linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722 });
    }
  }
  if (!colors.length) return undefined;
  colors.sort((a, b) => a.luminance - b.luminance);
  const at = (ratio: number) => { const { red, green, blue } = colors[Math.round((colors.length - 1) * ratio)]; return toHex(red, green, blue); };
  const mean = (channel: "red" | "green" | "blue") => colors.reduce((sum, color) => sum + color[channel], 0) / colors.length;
  return { average: toHex(mean("red"), mean("green"), mean("blue")), dark: at(0.1), light: at(0.9) };
}

function dominantColor(pixels: Uint8ClampedArray, width: number, rows: number, startRow = 0) {
  const buckets = new Map<string, { weight: number; red: number; green: number; blue: number }>();
  const start = Math.min(pixels.length, width * startRow * 4);
  const length = Math.min(pixels.length, start + width * rows * 4);
  for (let index = start; index < length; index += 4) {
    const alpha = pixels[index + 3] / 255;
    if (alpha < 0.15) continue;
    const red = pixels[index];
    const green = pixels[index + 1];
    const blue = pixels[index + 2];
    const key = `${red >> 5}-${green >> 5}-${blue >> 5}`;
    const bucket = buckets.get(key) ?? { weight: 0, red: 0, green: 0, blue: 0 };
    bucket.weight += alpha;
    bucket.red += red * alpha;
    bucket.green += green * alpha;
    bucket.blue += blue * alpha;
    buckets.set(key, bucket);
  }
  const selected = Array.from(buckets.values()).sort((left, right) => right.weight - left.weight)[0];
  if (!selected || selected.weight < 1) throw new Error("불투명한 픽셀이 부족해 대표색을 찾지 못했습니다.");
  return toHex(selected.red / selected.weight, selected.green / selected.weight, selected.blue / selected.weight);
}

function accentColor(pixels: Uint8ClampedArray, width: number, rows: number, average: string) {
  const buckets = new Map<string, { weight: number; red: number; green: number; blue: number }>();
  const length = Math.min(pixels.length, width * rows * 4);
  for (let index = 0; index < length; index += 4) {
    const alpha = pixels[index + 3] / 255;
    if (alpha < 0.15) continue;
    const red = pixels[index];
    const green = pixels[index + 1];
    const blue = pixels[index + 2];
    const key = `${red >> 4}-${green >> 4}-${blue >> 4}`;
    const bucket = buckets.get(key) ?? { weight: 0, red: 0, green: 0, blue: 0 };
    bucket.weight += alpha;
    bucket.red += red * alpha;
    bucket.green += green * alpha;
    bucket.blue += blue * alpha;
    buckets.set(key, bucket);
  }

  const averageRgb = hexRgb(average);
  const ranked = Array.from(buckets.values())
    .map((bucket) => {
      const red = bucket.red / bucket.weight;
      const green = bucket.green / bucket.weight;
      const blue = bucket.blue / bucket.weight;
      const maximum = Math.max(red, green, blue);
      const minimum = Math.min(red, green, blue);
      const saturation = maximum <= 0 ? 0 : (maximum - minimum) / maximum;
      const distance = Math.sqrt((red - averageRgb.red) ** 2 + (green - averageRgb.green) ** 2 + (blue - averageRgb.blue) ** 2) / 441.67;
      return { red, green, blue, score: Math.sqrt(bucket.weight) * (0.35 + saturation) * (0.6 + distance) };
    })
    .sort((left, right) => right.score - left.score);
  const selected = ranked[0];
  return selected ? toHex(selected.red, selected.green, selected.blue) : average;
}

function averageColor(pixels: Uint8ClampedArray, width: number, rows: number) {
  const length = Math.min(pixels.length, width * rows * 4);
  let weight = 0;
  let red = 0;
  let green = 0;
  let blue = 0;
  for (let index = 0; index < length; index += 4) {
    const alpha = pixels[index + 3] / 255;
    if (alpha < 0.15) continue;
    weight += alpha;
    red += pixels[index] * alpha;
    green += pixels[index + 1] * alpha;
    blue += pixels[index + 2] * alpha;
  }
  if (weight < 1) throw new Error("불투명한 픽셀이 부족해 평균색을 찾지 못했습니다.");
  return toHex(red / weight, green / weight, blue / weight);
}

function toHex(red: number, green: number, blue: number) {
  return `#${[red, green, blue].map((value) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

function hexRgb(value: string) {
  const normalized = value.replace("#", "");
  return {
    red: Number.parseInt(normalized.slice(0, 2), 16),
    green: Number.parseInt(normalized.slice(2, 4), 16),
    blue: Number.parseInt(normalized.slice(4, 6), 16),
  };
}
