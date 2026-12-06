import { getOpaqueContentBox } from "@/lib/theme/bubbleBuilder";
import type { ImageSize } from "../placement";

/**
 * Browser only: read the pixel size of an image file and the box its opaque pixels cover.
 * `content` falls back to the full box where pixels cannot be read, which keeps the old file-box sizing.
 * factory-v2 `src/harness/compose/imageSize.ts`의 복사 이식이다.
 */
export async function readImageSize(file: Blob): Promise<ImageSize> {
  const bitmap = await createImageBitmap(file);
  try {
    const content = getOpaqueContentBox(bitmap, bitmap.width, bitmap.height);
    return { width: bitmap.width, height: bitmap.height, content };
  } finally {
    bitmap.close();
  }
}
