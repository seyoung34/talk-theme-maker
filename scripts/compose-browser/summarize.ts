/**
 * 브라우저 합성 확인(`scripts/verify-compose-browser.mjs`)의 페이지 쪽 도우미. 합성 결과(`GeneratedBubbleSet`)를 JSON으로 옮긴다.
 * 원본 번들과 factory 번들이 같은 함수를 써서 같은 모양으로 내보낸다. 타입은 두 저장소의 모양이 같아서 구조만 본다.
 */

type SetLike = {
  bubbles: {
    role: string; side: string; variant: string; file: File; geometry?: unknown;
    warnings: unknown[]; geometryErrors: string[]; assetWarnings: string[]; fit: unknown;
  }[];
  textColor: unknown;
  recipes: Record<string, unknown>;
  decorationSources: Record<string, Record<string, File>>;
};

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export async function summarizeSet(set: SetLike) {
  const bubbles = [];
  for (const bubble of set.bubbles) {
    const bitmap = await createImageBitmap(bubble.file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    bubbles.push({
      role: bubble.role, side: bubble.side, variant: bubble.variant, geometry: bubble.geometry ?? null, fit: bubble.fit,
      warnings: bubble.warnings, geometryErrors: bubble.geometryErrors, assetWarnings: bubble.assetWarnings,
      size, type: bubble.file.type, png: await toBase64(bubble.file),
    });
  }
  return {
    bubbles,
    textColor: set.textColor,
    recipes: set.recipes,
    decorationSources: Object.fromEntries(Object.entries(set.decorationSources).map(([side, files]) => [side, Object.keys(files).sort()])),
  };
}

export function base64ToFile(name: string, base64: string): File {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new File([bytes], name, { type: "image/png" });
}

/** 골든 설정(`{__file:name}` 자리표시자) → 실제 `File`을 넣은 설정. */
export function reviveConfig(config: Record<string, unknown>, files: Record<string, File>): Record<string, unknown> {
  const revive = (value: unknown): unknown => {
    if (value && typeof value === "object" && "__file" in value) return files[(value as { __file: string }).__file] ?? null;
    return value;
  };
  return { ...config, decorationFile: revive(config.decorationFile), accentFile: revive(config.accentFile) };
}
