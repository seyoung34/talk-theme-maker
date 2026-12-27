import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { check, domain, digest } from "./core.mjs";

export function mapFiles(platform, names) {
  const slots = domain
    .getThemeSlots(platform)
    .filter((s) => s.kind !== "color");
  const mapped = new Map();
  for (const name of names) {
    const file = path.basename(name);
    const slot = slots.find(
      (s) =>
        (s.role === "splash_landscape"
          ? "theme_splash_landscape_image.png"
          : s.fileName) === file ||
        (platform === "android" &&
          s.role.startsWith("bubble_") &&
          s.fileName.replace(".9.png", ".png") === file),
    );
    check(slot, "unmapped file: " + name);
    const prior = mapped.get(slot);
    if (prior) {
      check(
        platform === "android" &&
          slot.role.startsWith("bubble_") &&
          prior.replace(".9.png", ".png") === name.replace(".9.png", ".png") &&
          prior !== name,
        "duplicate slot: " + slot.id,
      );
      if (prior.endsWith(".9.png")) continue;
    }
    mapped.set(slot, name);
  }
  return mapped;
}
function border(data, w, h) {
  const result = {};
  for (const [side, length, index] of [
    ["top", w, (i) => i],
    ["bottom", w, (i) => w * (h - 1) + i],
    ["left", h, (i) => i * w],
    ["right", h, (i) => i * w + w - 1],
  ]) {
    let range;
    for (let i = 0; i < length; i++) {
      const k = index(i) * 4;
      if (!data[k + 3]) continue;
      check(
        i > 0 &&
          i < length - 1 &&
          data[k + 3] === 255 &&
          !data[k] &&
          !data[k + 1] &&
          !data[k + 2] &&
          (!range || range.end === i),
        "invalid nine-patch " + side,
      );
      range = { start: range?.start ?? i, end: i + 1 };
    }
    check(range, "missing marker " + side);
    result[side] = range;
  }
  return result;
}
export async function templateManifest(file, only) {
  const m = JSON.parse(readFileSync(file, "utf8"));
  const { value: title, error } = domain.validateTemplateName(m.title);
  check(!error, error);
  check(
    m.kind === "template" && m.version === 1 && m.baseTemplateId === "basic",
    "invalid template",
  );
  const { tags } = m;
  check(
    tags === undefined || (
    Array.isArray(tags) &&
      tags.length <= 20 &&
      tags.every(
        (t) =>
          typeof t === "string" &&
          t.trim() &&
          t.length <= 30 &&
          !/[\x00-\x1f\x7f]/.test(t),
      )),
    "invalid tags",
  );
 const colorRoles = new Map(["android","ios"].map(platform=>[
   platform,new Set(domain.getThemeSlots(platform).filter(s=>s.kind==="color").map(s=>s.role))
 ]))
 for(const [role,values] of Object.entries(m.colors??{})){
   check([...colorRoles.values()].some(roles=>roles.has(role)),"unknown color role: "+role)
   check(values && typeof values==="object" && !Array.isArray(values),"invalid color: "+role)
   for(const platform of Object.keys(values)){
     check(colorRoles.get(platform)?.has(role),"unknown color platform or role: "+platform+" "+role)
   }
 }
  for (const platform of Object.keys(m.platforms ?? {}))
    check(colorRoles.has(platform), "unknown platform: " + platform);
  const variants = [];
  for (const platform of only ? [only] : ["android", "ios"]) {
    const colors = {},
      files = [],
      bubbleEdits = {
        geometry: {},
        markers: {},
        insets: {},
        stretch: {},
        designs: {},
      };
    for (const s of domain
      .getThemeSlots(platform)
      .filter((s) => s.kind === "color")) {
      const v = m.colors?.[s.role]?.[platform];
      check(
        typeof v === "string" &&
          (s.role.endsWith("_alpha")
            ? /^(0(\.\d+)?|1(\.0+)?)$/
            : /^#[\da-f]{6}([\da-f]{2})?$/i
          ).test(v),
        "missing or invalid color: " + platform + " " + s.role,
      );
      colors[s.id] = v;
    }
    const spec = m.platforms?.[platform];
    check(spec?.dir, "missing dir: " + platform);
    const dir = path.resolve(path.dirname(file), spec.dir);
    const names = readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((d) => !d.isDirectory())
      .map((d) => path.relative(dir, path.join(d.parentPath, d.name)))
      .sort();
    check(names.length, "empty directory");
    for (const [s, name] of mapFiles(platform, names)) {
      const bytes = readFileSync(path.join(dir, name));
      const img = sharp(bytes, { limitInputPixels: 32000000 });
      check((await img.metadata()).format === "png", "invalid PNG: " + name);
      const {
        data,
        info: { width: w, height: h },
      } = await img
        .toColourspace("srgb")
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      if (platform === "android" && s.role.startsWith("bubble_")) {
        const nine = name.endsWith(".9.png"),
          width = nine ? w - 2 : w,
          height = nine ? h - 2 : h;
        const markers = nine ? border(data, w, h) : spec.markers?.[s.id];
        for (const side of ["top", "bottom", "left", "right"]) {
          const r = markers?.[side];
          check(
            Number.isInteger(r?.start) &&
              Number.isInteger(r.end) &&
              r.start >= 1 &&
              r.start < r.end &&
              r.end <= 1 + (["top", "bottom"].includes(side) ? width : height),
            "invalid markers: " + name,
          );
        }
        bubbleEdits.markers[s.id] = markers;
        bubbleEdits.geometry[s.id] = domain.androidMarkersToBubbleGeometry(
          markers,
          width,
          height,
        );
      }
      files.push({
        slot: s.id,
        name: path.basename(name),
        sha: digest(bytes),
        base64: bytes.toString("base64"),
      });
    }
    variants.push({ platform, colors, files, bubbleEdits });
  }
  return { title, tags, variants };
}
