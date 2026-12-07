import type { RoleDraft } from "@/lib/theme/role/projection";
import type { CanonicalRole } from "@/lib/theme/role/registry";

async function decode(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally { URL.revokeObjectURL(url); }
}
function draw(ctx: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, w: number, h: number, cover = false) {
  const scale = (cover ? Math.max : Math.min)(w / image.naturalWidth, h / image.naturalHeight);
  const iw = image.naturalWidth * scale, ih = image.naturalHeight * scale;
  ctx.drawImage(image, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
}
async function render(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas unavailable");
  paint(ctx);
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("encode failed")), "image/png"));
}
/** Optional browser artwork: a failed composition preserves template defaults. */
export async function composeAndroidArtwork(draft: RoleDraft): Promise<RoleDraft> {
  try { if (!document.createElement("canvas").getContext("2d")) return draft; } catch { return draft; }
  let next = draft;
  const source = (role: string) => {
    const key = role as CanonicalRole;
    return draft.uploads[key]?.find(entry => entry.id === draft.selections[key])?.file;
  };
  const put = (role: CanonicalRole, blob: Blob) => {
    const id = `android-composed-${role}`;
    next = { ...next, selections: { ...next.selections, [role]: id }, uploads: { ...next.uploads, [role]: [{ id, file: new File([blob], role + ".png", { type: "image/png" }), source: "user" }] } };
  };
  try {
    const profile = source("profile_image_1");
    if (profile) {
      const image = await decode(profile);
      put("theme_icon", await render(144, 144, ctx => draw(ctx, image, 0, 0, 144, 144, true)));
    }
  } catch { /* Preserve imported icon. */ }
  try {
    const background = source("passcode_background");
    if (!background) return next;
    const results = await composeAndroidSplashes(background);
    put("splash", results[0]); put("splash_landscape", results[1]);
  } catch { /* Keep template splash when materials or canvas are unavailable. */ }
  return next;
}

export async function composeAndroidSplashes(background: Blob): Promise<Blob[]> {
  const bg = await decode(background);
  const results = await Promise.all([false, true].map(async landscape => {
    const width = landscape ? 2560 : 1440, height = landscape ? 1440 : 2560;
    return render(width, height, ctx => draw(ctx, bg, 0, 0, width, height, true));
  }));
  return results;
}
