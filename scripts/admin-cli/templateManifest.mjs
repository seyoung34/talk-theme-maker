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
  // 공통 role은 양쪽 파일을 함께 봐야 맞출 수 있어, --only여도 반대 플랫폼이 선언돼 있으면 같이 읽는다.
  for (const platform of ["android", "ios"].filter(
    (p) => !only || p === only || m.platforms?.[p],
  )) {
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
    const mapped = mapFiles(platform, names);
    const deriveLauncher = platform === "android" && spec.deriveLauncherFromThemeIcon === true;
    for (const [s, name] of mapped) {
      if (deriveLauncher && s.role.startsWith("launcher_")) continue;
      let bytes = readFileSync(path.join(dir, name)),
        fileName = path.basename(name);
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
        if (nine) {
          // 테두리째 올리면 편집 화면에 검은 가이드 선이 보인다. 일반 PNG + marker로 올리고
          // .9.png는 Android export가 만든다.
          const plain = name.replace(/\.9\.png$/, ".png");
          if (names.includes(plain)) {
            bytes = readFileSync(path.join(dir, plain));
            const size = await sharp(bytes).metadata();
            check(
              size.format === "png" &&
                size.width === width &&
                size.height === height,
              "plain bubble does not match nine-patch: " + plain,
            );
          } else
            bytes = await sharp(bytes)
              .extract({ left: 1, top: 1, width, height })
              .png()
              .toBuffer();
          fileName = path.basename(plain);
        }
        bubbleEdits.markers[s.id] = markers;
        bubbleEdits.geometry[s.id] = domain.androidMarkersToBubbleGeometry(
          markers,
          width,
          height,
        );
      }
      const size = await sharp(bytes).metadata();
      files.push({
        slot: s.id,
        role: s.role,
        name: fileName,
        width: size.width,
        height: size.height,
        bytes,
      });
    }
    if (deriveLauncher) check(files.some((f) => f.role === "theme_icon"), "missing icon.png");
    variants.push({ platform, colors, files, bubbleEdits });
  }
  shareRoles(variants);
  for (const v of variants)
    v.files = v.files.map(({ slot, name, bytes }) => ({
      slot,
      name,
      sha: digest(bytes),
      base64: bytes.toString("base64"),
    }));
  return {
    title,
    tags,
    variants: only ? variants.filter((v) => v.platform === only) : variants,
  };
}
// 편집 화면의 병합(sameRemoteContent)은 이름·바이트 수·크기로 "같은 그림"을 판정한다.
// 양쪽에 있는 role은 같은 그림이면 같은 파일명과 말풍선 값을 쓴다.
function shareRoles(variants) {
  if (variants.length !== 2) return;
  const [android, ios] = variants;
  for (const a of android.files) {
    const i = ios.files.find((f) => f.role === a.role);
    if (!i) continue;
    // 정사각인데 크기만 다르면 앱의 병합 규칙처럼 큰 쪽을 함께 쓴다(Android export가 다시 줄인다).
    // 말풍선은 marker·geometry가 그림의 픽셀 좌표라 그림만 바꾸면 어긋난다. 그대로 두고 차이로 알린다.
    if (
      !a.role.startsWith("bubble_") &&
      a.width === a.height &&
      i.width === i.height &&
      a.width !== i.width
    ) {
      const [from, to] = a.width > i.width ? [a, i] : [i, a];
      to.bytes = from.bytes;
      to.width = from.width;
      to.height = from.height;
    }
    if (!a.bytes.equals(i.bytes)) continue;
    a.name = i.name = a.role + ".png";
    for (const key of ["markers", "geometry"]) {
      const value = android.bubbleEdits[key][a.slot];
      if (value) ios.bubbleEdits[key][i.slot] = value;
    }
  }
}
