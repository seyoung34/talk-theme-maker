import { generateBubbleAsset, type BubbleBuilderVariant, type BubbleDecorationLayer, type BubbleFamilyDesignSpec } from "@/lib/theme/bubbleBuilder";
import type { RgbaImage } from "../stretch";
import { specForMode, type ArtworkMode, type ArtworkRenderer } from "../autoStretch";

/**
 * 브라우저 전용(canvas, `createImageBitmap`). 서버·Workers 번들에 들어가면 안 된다.
 * factory-v2 `src/harness/compose/domArtwork.ts`의 복사 이식이다(import 경로만 원본에 맞췄다).
 */

/** Reads a PNG file back as RGBA pixels. The one place that touches `createImageBitmap` and `getImageData`. */
export async function fileToRgba(file: Blob): Promise<RgbaImage> {
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("캔버스를 준비하지 못했습니다.");
    context.drawImage(bitmap, 0, 0);
    const { data, width, height } = context.getImageData(0, 0, bitmap.width, bitmap.height);
    return { width, height, data };
  } finally {
    bitmap.close();
  }
}

/**
 * Browser renderer for `autoStretchVariant`: renders through the bubble builder's own generator (iOS output = plain
 * artwork, no 9-patch border), so the pixels are exactly what the final asset contains.
 * `layersFor` says which layers the variant draws; `files` are the decoration files by layer id.
 */
export function createDomArtworkRenderer(
  files: Readonly<Record<string, File | undefined>>,
  layersFor: (spec: BubbleFamilyDesignSpec, variant: BubbleBuilderVariant) => readonly BubbleDecorationLayer[],
): ArtworkRenderer {
  return async (spec, variant, mode: ArtworkMode) => {
    const layers = layersFor(spec, variant);
    const modeSpec = specForMode(spec, variant, mode, layers);
    // `all` has no variant override of its own: pin the layers so first/group draw exactly what the caller says.
    const pinned: BubbleFamilyDesignSpec =
      mode === "all"
        ? { ...modeSpec, design: { ...modeSpec.design, variants: { ...modeSpec.design.variants, [variant]: { ...modeSpec.design.variants?.[variant], decorations: [...layers] } } } }
        : modeSpec;
    const decorationFiles = Object.fromEntries(Object.entries(files).filter(([, f]) => f)) as Record<string, File>;
    const { asset } = await generateBubbleAsset({ spec: pinned, platform: "ios", variant, decorationFiles });
    return fileToRgba(asset.file);
  };
}

/** Draws a code-made part (three small dots growing toward the character) as a 46x46 PNG in body colors. */
export async function drawPartFile(id: string, drawn: { kind: "thought-dots"; fill: string; stroke: string }): Promise<File> {
  const size = 46;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("캔버스를 준비하지 못했습니다.");
  // Two dots, small near the body (top left) and larger toward the character (bottom right).
  const dots = [
    { x: 11, y: 11, r: 5 },
    { x: 30, y: 30, r: 8 },
  ];
  for (const dot of dots) {
    context.beginPath();
    context.arc(dot.x, dot.y, dot.r, 0, Math.PI * 2);
    context.fillStyle = drawn.fill;
    context.fill();
    context.lineWidth = 2;
    context.strokeStyle = drawn.stroke;
    context.stroke();
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("부속 이미지를 만들지 못했습니다.");
  return new File([blob], `${id}.png`, { type: "image/png" });
}
