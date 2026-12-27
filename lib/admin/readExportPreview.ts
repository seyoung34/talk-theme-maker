import { maxBytes, partialInfo } from "./previewRange";
import { getThemeSlots } from "@/lib/theme/templates";
import type { BubbleEditState } from "@/lib/theme/project/stateTypes";
import type { ThemeProjectAnalysis } from "@/lib/theme/project/types";
import type { ThemePlatform, ThemeResourceRole } from "@/lib/theme/types";
import { androidResourceColors } from "./androidResourceColors";
import { iosBubbleEdits, ninePatchChunkEdit } from "./exportBubbleGeometry";

const MiB = 1024 * 1024;
const decoder = new TextDecoder();

type Chunk = { start: number; buffer: ArrayBuffer };
type Entry = { local: number; compressed: number; method: number; size: number };
class FullDownload extends Error {}

function directory({ buffer, start }: Chunk) {
  const view = new DataView(buffer);
  const u16 = (i: number) => view.getUint16(i, true);
  const u32 = (i: number) => view.getUint32(i, true);
  const end = buffer.byteLength - 22;
  if (end < 0 || start + buffer.byteLength > maxBytes || u32(end) !== 0x06054b50) throw Error("invalid_zip");
  let count = u16(end + 10);
  let central = u32(end + 16);
  let limit = end;
  if (end >= 20 && u32(end - 20) === 0x07064b50) {
    if (start) throw new FullDownload();
    limit = Number(view.getBigUint64(end - 12, true));
    if (u32(limit) !== 0x06064b50) throw Error("invalid_zip");
    count = Number(view.getBigUint64(limit + 32, true));
    central = Number(view.getBigUint64(limit + 48, true));
  }
  if (count > 2048 || central > start + limit) throw Error("invalid_zip");
  if (central < start) throw new FullDownload();
  let pos = central - start;
  let total = 0;
  let compressedTotal = 0;
  const entries = new Map<string, Entry>();
  for (let i = 0; i < count; i++) {
    if (u32(pos) !== 0x02014b50 || u16(pos + 28) > 512) throw Error("invalid_entry");
    const path = decoder.decode(new Uint8Array(buffer, pos + 46, u16(pos + 28)));
    const method = u16(pos + 10);
    let compressed = u32(pos + 20);
    let size = u32(pos + 24);
    let local = u32(pos + 42);
    // ZIP64 extra values appear only for fields containing the sentinel.
    if ([size, compressed, local].includes(0xffffffff) && u16(pos + 30)) {
      if (start) throw new FullDownload();
      let field = pos + 46 + u16(pos + 28);
      const stop = field + u16(pos + 30);
      while (field + 4 <= stop) {
        const tag = u16(field);
        const next = field + 4 + u16(field + 2);
        if (next > stop) throw Error("invalid_entry");
        if (tag === 1) {
          field += 4;
          const value = (raw: number) => {
            if (raw !== 0xffffffff) return raw;
            if (field + 8 > next) throw Error("invalid_entry");
            field += 8;
            return Number(view.getBigUint64(field - 8, true));
          };
          size = value(size);
          compressed = value(compressed);
          local = value(local);
          break;
        }
        field = next;
      }
    }
    total += size;
    compressedTotal += compressed;
    if (compressedTotal > start + buffer.byteLength) throw Error("compressed_limit");
    if (total > maxBytes || size > 12 * MiB || local + 30 + compressed > central || entries.has(path)) throw Error("entry_limit");
    pos += 46 + u16(pos + 28) + u16(pos + 30) + u16(pos + 32);
    entries.set(path, { local, compressed, size, method });
  }
  if (pos !== limit) throw Error("invalid_directory");
  return { entries, central };
}

async function extract({ local, compressed, method, size }: Entry, chunk: Chunk, central: number) {
  const { buffer } = chunk;
  const view = new DataView(buffer);
  const headerOffset = local - chunk.start;
  if (view.getUint32(headerOffset, true) !== 0x04034b50) throw Error("invalid_entry");
  const start = headerOffset + 30 + view.getUint16(headerOffset + 26, true) + view.getUint16(headerOffset + 28, true);
  if (chunk.start + start + compressed > central) throw Error("entry_limit");
  if (start + compressed > buffer.byteLength) throw new FullDownload();
  const input = new Uint8Array(buffer, start, compressed);
  if (method === 0 && compressed === size) return input;
  if (method !== 8) throw Error("unsupported_method");
  const reader = new Blob([input]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const output = new Uint8Array(size);
  let offset = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      output.set(value, offset); // throws before copying beyond the declared size
      offset += value.length;
    }
    if (offset !== size) throw Error("truncated");
    return output;
  } finally {
    await reader.cancel();
  }
}

function readCss(bytes: Uint8Array) {
  if (bytes.length > 256 * 1024) throw Error("css_limit");
  return decoder.decode(bytes).replace(/\/\*[\s\S]*?(?:\*\/|$)/g, "");
}

function cssColors(css: string) {
  const colors = new Map<string, string>();
  for (const block of css.split("}")) {
    const [name, body] = block.split("{");
    for (const line of body?.split(";") ?? []) {
      const [property, raw] = line.split(":");
      const hex = raw?.trim();
      if (property.trim().endsWith("-alpha") && /^(?:0(?:\.\d+)?|1(?:\.0+)?)$/.test(hex)) {
        colors.set(name.trim() + ":" + property.trim(), hex);
      } else if (/^#[a-f\d]{6}([a-f\d]{2})?$/i.test(hex)) {
        colors.set(name.trim() + ":" + property.trim(), hex.length === 9 ? "#" + hex.slice(7) + hex.slice(1, 7) : hex);
      }
    }
  }
  return colors;
}

export async function readExportPreview(buffer: ArrayBuffer, platform: ThemePlatform) {
  return parse({ start: 0, buffer }, platform);
}

type Read = (range: string) => Promise<Chunk>;

export async function fetchExportPreview(url: string, platform: ThemePlatform, signal: AbortSignal) {
  let full: ArrayBuffer | undefined;
  let total: number | undefined;
  async function download(range?: string): Promise<Chunk> {
    const response = await fetch(url, { signal, headers: range ? { Range: range } : undefined });
    if (range && [400, 416, 501, 502].includes(response.status)) throw new FullDownload();
    if (!response.ok) throw Error(String(response.status));
    if (Number(response.headers.get("content-length")) > maxBytes) throw Error("413");
    if (response.status === 200) {
      full = await response.arrayBuffer();
      if (range) throw new FullDownload();
      return { start: 0, buffer: full };
    }
    const info = range && response.status === 206 && partialInfo(response.headers, range);
    if (!info || (total !== undefined && info.total !== total)) throw Error("invalid_range");
    total = info.total;
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength !== info.length) throw Error("truncated");
    return { start: info.start, buffer };
  }
  try {
    return await parse(await download("bytes=-131072"), platform, download);
  } catch (error) {
    if (!(error instanceof FullDownload)) throw error;
    signal.throwIfAborted();
    return readExportPreview(full ?? (await download()).buffer, platform);
  }
}

// Include local header, filename and alignment padding. Merge nearby entries,
// but skip unrelated payloads and the APK signing block.
async function chunksFor(entries: Entry[], tail: Chunk, central: number, read?: Read) {
  const chunks = [tail];
  if (!tail.start || !read) return chunks;
  const spans: { start: number; end: number }[] = [];
  for (const { local, compressed } of entries.sort((a, b) => a.local - b.local)) {
    if (local >= tail.start) continue;
    const end = Math.min(central, local + compressed + 8192);
    const last = spans.at(-1);
    if (last && local <= last.end + 65536) last.end = Math.max(last.end, end);
    else spans.push({ start: local, end });
  }
  // Bound signed requests even for heavily fragmented archives.
  if (spans.length > 12) throw new FullDownload();
  for (const { start, end } of spans) chunks.push(await read(`bytes=${start}-${end - 1}`));
  return chunks;
}

async function parse(tail: Chunk, platform: ThemePlatform, read?: Read, nested = false) {
  const { entries, central } = directory(tail);
  const wrapper = [...entries.keys()].find(path => /\.(apk|ktheme)$/i.test(path));
  if (wrapper && !nested && !entries.has("resources.arsc") && !entries.has("KakaoTalkTheme.css")) {
    if (tail.start) throw new FullDownload();
    const bytes = await extract(entries.get(wrapper)!, tail, central);
    return parse({ start: 0, buffer: bytes.slice().buffer }, platform, undefined, true);
  }
  const ios = platform === "ios";
  const metadata = entries.get(ios ? "KakaoTalkTheme.css" : "resources.arsc");
  const images = new Map<string, string>();
  for (const path of entries.keys()) {
    if (!(ios ? /^Images\/[^/]+\.png$/ : /^res\/(drawable|mipmap)[^/]*\/[^/]+\.png$/).test(path)) continue;
    const name = path.split("/").pop()!.replace(/@[23]x\.png$/, ".png");
    if (!images.has(name) || path.includes("@3x") || path.includes("xxhdpi")) images.set(name, path);
  }
  const slots = getThemeSlots(platform);
  const imagePath = (name?: string) => images.get(name?.replace(/@[23]x\.png$/, ".png") ?? "");
  const needed = new Set<Entry>();
  if (metadata) needed.add(metadata);
  for (const slot of slots) {
    const path = imagePath(slot.fileName);
    if (path) needed.add(entries.get(path)!);
  }
  const chunks = await chunksFor([...needed], tail, central, read);
  function load(entry: Entry) {
    const chunk = chunks.find(c => c.start <= entry.local && c.start + c.buffer.byteLength > entry.local)!;
    return extract(entry, chunk, central);
  }
  const css = ios && metadata ? readCss(await load(metadata)) : "";
  const palette = !metadata ? new Map<string, string>() : ios ? cssColors(css) : androidResourceColors(await load(metadata));
  const bubbleEdits: Partial<Record<ThemeResourceRole, BubbleEditState>> = {};
  const chunkEdits = new Map<string, BubbleEditState>();
  const imageScales = new Map<ThemeResourceRole, number>();
  const analysis: ThemeProjectAnalysis = {
    summary: { platform, rootName: "Export", screens: [], resourceCount: 0, diagnosticsCount: 0 },
    resources: [], files: [], diagnostics: [],
  };
  const colors: Record<string, string> = {};
  let pixels = 0;
  for (const slot of slots) {
    if (slot.kind === "color") {
      const keys = ios ? [slot.cssSelector].flat().map(name => name + ":" + slot.cssProperty) : [slot.colorKey ?? ""];
      const color = keys.map(key => palette.get(key)).find(Boolean);
      if (color) colors[slot.id] = color;
      continue;
    }
    const path = imagePath(slot.fileName);
    if (!path) continue;
    if (!analysis.files.some(file => file.path === path)) {
      const bytes = await load(entries.get(path)!);
      const png = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
      if (png.getUint32(0) !== 0x89504e47 || png.getUint32(12) !== 0x49484452) throw Error("invalid_png");
      pixels += png.getUint32(16) * png.getUint32(20);
      if (pixels > 40_000_000) throw Error("pixel_limit");
      // AAPT has already stripped the one-pixel nine-patch border.
      const chunkEdit = ios ? undefined : ninePatchChunkEdit(bytes);
      if (chunkEdit) chunkEdits.set(path, chunkEdit);
      const name = path.split("/").pop()!.replace(".9.png", ".png");
      analysis.files.push({ path, name, file: new File([bytes], name, { type: "image/png" }), size: bytes.length });
    }
    if (slot.role.startsWith("bubble_")) {
      const edit = chunkEdits.get(path);
      if (edit) bubbleEdits[slot.role] = edit;
      imageScales.set(slot.role, Number(/@([23])x\.png$/.exec(path)?.[1] ?? 1));
    }
    analysis.resources.push({ id: slot.id, slotId: slot.id, platform, role: slot.role, screen: slot.screen, filePath: path });
  }
  analysis.summary.resourceCount = analysis.resources.length;
  if (!analysis.files.length && !Object.keys(colors).length) throw Error("empty_preview");
  if (ios) Object.assign(bubbleEdits, iosBubbleEdits(css, role => imageScales.get(role)));
  return { analysis, colors, bubbleEdits };
}
