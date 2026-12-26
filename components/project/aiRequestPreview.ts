import type { AiPromptTemplate } from "@/lib/theme/aiPromptTemplates";
import { MAX_REFERENCES } from "@/lib/theme/engineResult/referenceLimits";

type Preview = { card?: Pick<AiPromptTemplate, "thumbnail" | "title">; photos: string[] };
const key = "talktheme:ai-request-previews:v1";
let latest: { id: string; preview: Preview } | undefined;

async function thumbnail(file: File) {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 144 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return "";
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/webp", 0.8);
  } finally {
    bitmap.close();
  }
}

function readCache(): [string, Preview][] {
  try {
    const entries = JSON.parse(sessionStorage.getItem(key) ?? "[]");
    return Array.isArray(entries) ? entries.filter((entry: unknown): entry is [string, Preview] =>
      Array.isArray(entry) && typeof entry[0] === "string" && Array.isArray(entry[1]?.photos)
    ).slice(0, 8) : [];
  } catch { return []; }
}

// Keep originals out of both project autosave and the one-shot start handoff.
export async function saveRequestPreview(id: string, files: readonly File[], card?: AiPromptTemplate) {
  const photos: string[] = [];
  for (const file of files.slice(0, MAX_REFERENCES)) {
    const url = await thumbnail(file).catch(() => "");
    if (url) photos.push(url);
  }
  const preview = { card: card && { title: card.title, thumbnail: card.thumbnail }, photos };
  latest = { id, preview };
  const entries = readCache().filter(([jobId]) => jobId !== id).slice(0, 7);
  try { sessionStorage.setItem(key, JSON.stringify([[id, preview], ...entries])); }
  catch { /* Storage can be full or disabled. Keep the live preview. */ }
}

export function readRequestPreview(id: string): Preview | undefined {
  if (latest?.id === id) return latest.preview;
  const preview = readCache().find(([jobId]) => jobId === id)?.[1];
  if (!preview || !Array.isArray(preview.photos)) return;
  const { card } = preview;
  return {
    card: typeof card?.title === "string" && typeof card.thumbnail === "string" && /^(https:\/\/|\/images\/ai-templates\/)/.test(card.thumbnail) ? card : undefined,
    photos: preview.photos.slice(0, MAX_REFERENCES).filter(url => typeof url === "string" && /^data:image\/(webp|png);base64,/.test(url)),
  };
}
