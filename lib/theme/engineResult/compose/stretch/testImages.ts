import type { RgbaImage } from "./types";

export type Color = [number, number, number];

export function createImage(width: number, height: number): RgbaImage {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}

function put(img: RgbaImage, x: number, y: number, c: Color, a = 255) {
  const p = (y * img.width + x) * 4;
  img.data[p] = c[0];
  img.data[p + 1] = c[1];
  img.data[p + 2] = c[2];
  img.data[p + 3] = a;
}

export type RoundedRectOptions = {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
  border: number;
  borderColor: Color;
  /** Constant color or per-pixel function (for gradients). */
  fill: Color | ((x: number, y: number) => Color);
};

function insideRounded(px: number, py: number, x: number, y: number, w: number, h: number, r: number) {
  const cx = px + 0.5;
  const cy = py + 0.5;
  if (cx < x || cx > x + w || cy < y || cy > y + h) return false;
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  const dx = Math.max(x + rr - cx, 0, cx - (x + w - rr));
  const dy = Math.max(y + rr - cy, 0, cy - (y + h - rr));
  return dx * dx + dy * dy <= rr * rr;
}

/** Hard-edged rounded rectangle with a border ring. */
export function drawRoundedRect(img: RgbaImage, o: RoundedRectOptions) {
  for (let py = o.y; py < o.y + o.height; py++) {
    for (let px = o.x; px < o.x + o.width; px++) {
      if (!insideRounded(px, py, o.x, o.y, o.width, o.height, o.radius)) continue;
      const inner = insideRounded(px, py, o.x + o.border, o.y + o.border, o.width - 2 * o.border, o.height - 2 * o.border, o.radius - o.border);
      put(img, px, py, inner ? (typeof o.fill === "function" ? o.fill(px, py) : o.fill) : o.borderColor);
    }
  }
}

export function drawRect(img: RgbaImage, x: number, y: number, w: number, h: number, c: Color) {
  for (let py = Math.max(0, y); py < Math.min(img.height, y + h); py++) {
    for (let px = Math.max(0, x); px < Math.min(img.width, x + w); px++) put(img, px, py, c);
  }
}

export function drawEllipse(img: RgbaImage, cx: number, cy: number, rx: number, ry: number, c: Color) {
  for (let py = Math.max(0, cy - ry); py <= Math.min(img.height - 1, cy + ry); py++) {
    for (let px = Math.max(0, cx - rx); px <= Math.min(img.width - 1, cx + rx); px++) {
      const nx = (px + 0.5 - cx) / rx;
      const ny = (py + 0.5 - cy) / ry;
      if (nx * nx + ny * ny <= 1) put(img, px, py, c);
    }
  }
}

/** Draw the same shape on the artwork (in color) and on a fresh mask (opaque white). Returns the mask. */
export function drawDecoration(
  art: RgbaImage,
  draw: (img: RgbaImage, color: Color) => void,
  color: Color = [150, 90, 40],
): RgbaImage {
  const mask = createImage(art.width, art.height);
  draw(art, color);
  draw(mask, [255, 255, 255]);
  return mask;
}

export const BODY_FILL: Color = [250, 224, 120];
export const BODY_BORDER: Color = [90, 60, 30];

/** Standard test bubble: 200x160 canvas, body at (20,30) 140x90, radius 24, border 2. */
export const STD = { width: 200, height: 160, body: { x: 20, y: 30, width: 140, height: 90 } };

export function standardBubble(): RgbaImage {
  const img = createImage(STD.width, STD.height);
  drawRoundedRect(img, { ...STD.body, radius: 24, border: 2, borderColor: BODY_BORDER, fill: BODY_FILL });
  return img;
}
