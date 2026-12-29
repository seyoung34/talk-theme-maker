import { extractThemeImagePalette, type BubbleTextSource, type ImageColorPalette } from "@/lib/theme/colorPalette";
import type { ThemeProjectFile } from "@/lib/theme/project/types";

const byFile = new WeakMap<File, Map<string, Promise<ImageColorPalette>>>();
const remoteInFlight = new Map<string, Promise<ImageColorPalette>>();

/** Share in-flight decoding between the editor, gallery and export. Failed reads remain retryable. */
export function readThemeImagePalette(source: ThemeProjectFile, backgroundColor?: string, bubble?: BubbleTextSource): Promise<ImageColorPalette> {
  const optionsKey = `${backgroundColor ?? ""}|${bubble ? JSON.stringify(bubble) : ""}`;
  const options = { ...(backgroundColor ? { backgroundColor } : {}), ...(bubble ? { bubble } : {}) };
  if (source.file) {
    let cache = byFile.get(source.file);
    if (!cache) { cache = new Map(); byFile.set(source.file, cache); }
    const existing = cache.get(optionsKey);
    if (existing) return existing;
    const promise = extractThemeImagePalette(source, options).catch(error => { cache.delete(optionsKey); throw error; });
    cache.set(optionsKey, promise);
    return promise;
  }
  const key = `${source.sourceUrl ?? source.previewUrl ?? source.path}|${optionsKey}`;
  const existing = remoteInFlight.get(key);
  if (existing) return existing;
  const promise = extractThemeImagePalette(source, options).finally(() => remoteInFlight.delete(key));
  remoteInFlight.set(key, promise);
  return promise;
}
