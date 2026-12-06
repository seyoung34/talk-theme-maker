import type { RoleDraft } from "@/lib/theme/role/projection";
import type { CanonicalRole } from "@/lib/theme/role/registry";
import { androidSplashLayout, selectDockRoles } from "../androidSplashLayout";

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
    const background = source("passcode_background") ?? source("main_background");
    const roles = selectDockRoles(new Set(Object.keys(draft.uploads).filter(role => source(role))));
    if (!background || roles.length < 4) return next;
    const results = await composeAndroidSplashes(background, roles.map(role => source(role)!));
    put("splash", results[0]); put("splash_landscape", results[1]);
  } catch { /* Keep template splash when materials or canvas are unavailable. */ }
  return next;
}

export async function composeAndroidSplashes(background: Blob, iconFiles: readonly Blob[]): Promise<Blob[]> {
    if (iconFiles.length < 4) throw new Error("탭 아이콘이 4개 이상 필요합니다.");
    const bg = await decode(background);
    const icons = await Promise.all(iconFiles.map(file => decode(file)));
    const results = await Promise.all([false, true].map(async landscape => {
      const layout = androidSplashLayout(landscape, icons.length);
      return render(layout.width, layout.height, ctx => {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, layout.width, layout.height);
        draw(ctx, bg, 0, 0, layout.width, layout.height, true);
        ctx.fillStyle = "rgba(255,255,255,0.65)";
        const p = layout.pad;
        ctx.beginPath(); ctx.roundRect(p.x, p.y, p.width, p.height, p.height / 2); ctx.fill();
        icons.forEach((icon, i) => { const r = layout.icons[i]; draw(ctx, icon, r.x, r.y, r.width, r.height); });
      });
    }));
    return results;
}
