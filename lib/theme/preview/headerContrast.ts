// 채팅방 헤더의 글자색. 편집기 프리뷰, 갤러리 모달, 구운 화면(`screenPreview.ts`)이 함께 쓴다.

export function getReadableTextColor(hex: string) {
  const normalized = normalizeHexForContrast(hex);
  const value = Number.parseInt(normalized, 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? "#111827" : "#FFFFFF";
}

export function getContrastingHeaderColor(image: HTMLImageElement) {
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

export function normalizeHexForContrast(hex: string) {
  const normalized = hex.replace("#", "");
  if (normalized.length === 3) {
    return normalized.split("").map((char) => `${char}${char}`).join("");
  }
  if (normalized.length === 8) {
    return normalized.slice(2);
  }
  return normalized.slice(-6);
}
