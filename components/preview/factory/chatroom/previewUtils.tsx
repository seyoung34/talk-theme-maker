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


// 갤러리 모달과 구운 미리보기도 같은 판정을 쓴다.
export { getContrastingHeaderColor, getReadableTextColor, normalizeHexForContrast } from "@/lib/theme/preview/headerContrast";
