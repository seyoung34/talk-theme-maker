import { getThemeSlots } from "@/lib/theme/templates";
import type { ThemeProjectAnalysis } from "@/lib/theme/project/types";
import type { ThemePlatform } from "@/lib/theme/types";
import { androidResourceColors } from "./androidResourceColors";

const MiB = 1024 * 1024;
const decoder = new TextDecoder();

function directory(buffer: ArrayBuffer) {
  const view = new DataView(buffer);
  const u16 = (i: number) => view.getUint16(i, true);
  const u32 = (i: number) => view.getUint32(i, true);
  // Both builders emit archives without a ZIP comment. APK signing blocks
  // precede the central directory, so use its offsets instead of scanning.
  const end = buffer.byteLength - 22;
  if (end < 0 || end > 32 * MiB || u32(end) !== 0x06054b50 || u16(end + 10) > 2048) throw Error("invalid_zip");
  let pos = u32(end + 16);
  let total = 0;
  let compressedTotal = 0;
  const entries = new Map<string, () => Promise<Uint8Array<ArrayBuffer>>>();
  for (let i = 0; i < u16(end + 10); i++) {
    if (u32(pos) !== 0x02014b50 || u16(pos + 28) > 512) throw Error("invalid_entry");
    const path = decoder.decode(new Uint8Array(buffer, pos + 46, u16(pos + 28)));
    const method = u16(pos + 10);
    const compressed = u32(pos + 20);
    const size = u32(pos + 24);
    const local = u32(pos + 42);
    const start = local + 30 + u16(local + 26) + u16(local + 28);
    total += size;
    compressedTotal += compressed;
    if (compressedTotal > buffer.byteLength) throw Error("compressed_limit");
    if (total > 64 * MiB || size > 12 * MiB || u32(local) !== 0x04034b50 || start + compressed > u32(end + 16)) throw Error("entry_limit");
    pos += 46 + u16(pos + 28) + u16(pos + 30) + u16(pos + 32);
    entries.set(path, async () => {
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
    });
  }
  if (pos !== end) throw Error("invalid_directory");
  return entries;
}

function cssColors(bytes: Uint8Array) {
  if (bytes.length > 256 * 1024) throw Error("css_limit");
  const colors = new Map<string, string>();
  const css = decoder.decode(bytes).replace(/\/\*[\s\S]*?(?:\*\/|$)/g, "");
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
  const entries = directory(buffer);
  const ios = platform === "ios";
  const metadata = entries.get(ios ? "KakaoTalkTheme.css" : "resources.arsc");
  const palette = !metadata ? new Map<string, string>() : ios ? cssColors(await metadata()) : androidResourceColors(await metadata());
  const images = new Map<string, string>();
  for (const path of entries.keys()) {
    if (!(ios ? /^Images\/[^/]+\.png$/ : /^res\/(drawable|mipmap)[^/]*\/[^/]+\.png$/).test(path)) continue;
    const name = path.split("/").pop()!.replace(/@[23]x\.png$/, ".png");
    if (!images.has(name) || path.includes("@3x") || path.includes("xxhdpi")) images.set(name, path);
  }
  const analysis: ThemeProjectAnalysis = {
    summary: { platform, rootName: "Export", screens: [], resourceCount: 0, diagnosticsCount: 0 },
    resources: [], files: [], diagnostics: [],
  };
  const colors: Record<string, string> = {};
  let pixels = 0;
  for (const slot of getThemeSlots(platform)) {
    if (slot.kind === "color") {
      const keys = ios ? [slot.cssSelector].flat().map(name => name + ":" + slot.cssProperty) : [slot.colorKey ?? ""];
      const color = keys.map(key => palette.get(key)).find(Boolean);
      if (color) colors[slot.id] = color;
      continue;
    }
    const path = images.get(slot.fileName?.replace(/@[23]x\.png$/, ".png") ?? "");
    if (!path) continue;
    if (!analysis.files.some(file => file.path === path)) {
      const bytes = await entries.get(path)!();
      const png = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
      if (png.getUint32(0) !== 0x89504e47 || png.getUint32(12) !== 0x49484452) throw Error("invalid_png");
      pixels += png.getUint32(16) * png.getUint32(20);
      if (pixels > 40_000_000) throw Error("pixel_limit");
      // AAPT has already stripped the one-pixel nine-patch border.
      const name = path.split("/").pop()!.replace(".9.png", ".png");
      analysis.files.push({ path, name, file: new File([bytes], name, { type: "image/png" }), size: bytes.length });
    }
    analysis.resources.push({ id: slot.id, slotId: slot.id, platform, role: slot.role, screen: slot.screen, filePath: path });
  }
  analysis.summary.resourceCount = analysis.resources.length;
  if (!analysis.files.length && !Object.keys(colors).length) throw Error("empty_preview");
  return { analysis, colors };
}
