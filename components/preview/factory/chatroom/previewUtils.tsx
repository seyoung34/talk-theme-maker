"use client";

import { findBestFile } from "@/components/preview/previewResourceUtils";
import type { ThemeProjectAnalysis, ThemeProjectFile } from "@/lib/theme/project/types";
import type { BubbleAsset } from "@/lib/theme/types";

export function fileSignature(file?: ThemeProjectFile) {
  if (!file) return "";
  return `${file.path}:${file.size}:${file.file?.lastModified ?? file.sourceUrl ?? ""}:${file.previewUrl ?? ""}:${file.previewName ?? ""}`;
}


export function mapMarkersToPreview(source: BubbleAsset, preview: BubbleAsset) {
  return {
    top: mapMarkerRange(source.markers.top, source.innerCanvas.width, preview.innerCanvas.width),
    bottom: mapMarkerRange(source.markers.bottom, source.innerCanvas.width, preview.innerCanvas.width),
    left: mapMarkerRange(source.markers.left, source.innerCanvas.height, preview.innerCanvas.height),
    right: mapMarkerRange(source.markers.right, source.innerCanvas.height, preview.innerCanvas.height),
  };
}


export function mapMarkerRange(range: { start: number; end: number }, sourceInnerSize: number, previewInnerSize: number) {
  const scale = previewInnerSize / Math.max(1, sourceInnerSize);
  return {
    start: clamp(Math.round((range.start - 1) * scale) + 1, 1, previewInnerSize),
    end: clamp(Math.round((range.end - 1) * scale) + 1, 1, previewInnerSize),
  };
}


export function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}


export function selectPreviewFiles(analysis: ThemeProjectAnalysis) {
  return {
    chat_background: findBestFile(analysis, "chat_background"),
    bubble_me_1: findBestFile(analysis, "bubble_me_1"),
    bubble_me_2: findBestFile(analysis, "bubble_me_2"),
    bubble_you_1: findBestFile(analysis, "bubble_you_1"),
    bubble_you_2: findBestFile(analysis, "bubble_you_2"),
  };
}


export function hexToRgba(hex: string, alpha: number) {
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
