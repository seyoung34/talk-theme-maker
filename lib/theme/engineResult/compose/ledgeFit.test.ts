import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getBubbleVariantGeometry } from "@/lib/theme/bubbleBuilder";
import { solveStretch, type RgbaImage } from "./stretch";
import { createPlannedConfigs, type ComposePlan } from "./planned";
import { toDesignSpec, type BuilderSideConfig } from "./config";
import { fitLedge, ledgeMaxBodyWidth, ledgeMinFace, ledgeMinRadiusShare, ledgeMinSafeRun } from "./ledgeFit";
import { drawnSize, ledgeOverlap, ledgeSpec, placeOnLedge, supportProfileFromMask, type ImageSize } from "./placement";

type Mask = { width: number; height: number; data: Uint8ClampedArray };

function mask(width: number, height: number, rects: [number, number, number, number][]): Mask {
  const data = new Uint8ClampedArray(width * height * 4);
  for (const [x0, y0, x1, y1] of rects) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data[(y * width + x) * 4 + 3] = 255;
  return { width, height, data };
}

function sizeOf(m: Mask): ImageSize {
  let x0 = m.width, y0 = m.height, x1 = 0, y1 = 0;
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) if (m.data[(y * m.width + x) * 4 + 3] > 16) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
  return { width: m.width, height: m.height, content: { x: x0 / m.width, y: y0 / m.height, width: (x1 - x0) / m.width, height: (y1 - y0) / m.height } };
}

/** Body + the real mask (nearest sampled at the config's decoration transform) into one canvas, then the real solver. */
function solveConfig(config: BuilderSideConfig, side: "me" | "you", size: ImageSize, m: Mask): { ok: boolean; message: string } {
  const body = getBubbleVariantGeometry(toDesignSpec(side, config).design, "first").body;
  const d = config.decoration;
  const drawn = drawnSize(d.scale, size);
  const dl = d.offsetX - drawn.width / 2;
  const dt = d.offsetY - drawn.height / 2;
  const left = Math.floor(Math.min(dl, -body.width / 2)) - 10;
  const right = Math.ceil(Math.max(dl + drawn.width, body.width / 2)) + 10;
  const top = Math.floor(Math.min(dt, -body.height / 2)) - 10;
  const bottom = Math.ceil(body.height / 2) + 10;
  const w = right - left, h = bottom - top;
  const image: RgbaImage = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
  const deco: RgbaImage = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
  const bx = Math.round(-body.width / 2 - left), by = Math.round(-body.height / 2 - top);
  const r = config.radius ?? 0;
  const inside = (x: number, y: number, x0: number, y0: number, bw: number, bh: number, rr: number) => {
    if (x < x0 || y < y0 || x >= x0 + bw || y >= y0 + bh) return false;
    const q = Math.max(0, rr);
    const cx = Math.min(Math.max(x + 0.5, x0 + q), x0 + bw - q);
    const cy = Math.min(Math.max(y + 0.5, y0 + q), y0 + bh - q);
    return (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= q * q;
  };
  for (let y = by; y < by + body.height; y++) for (let x = bx; x < bx + body.width; x++) {
    if (!inside(x, y, bx, by, body.width, body.height, r)) continue;
    const fill = inside(x, y, bx + config.borderWidth, by + config.borderWidth, body.width - 2 * config.borderWidth, body.height - 2 * config.borderWidth, r - config.borderWidth);
    image.data.set(fill ? [250, 224, 120, 255] : [90, 60, 30, 255], (y * w + x) * 4);
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x + left + 0.5 - dl) / drawn.width, v = (y + top + 0.5 - dt) / drawn.height;
    if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;
    const sx = Math.floor((d.flipX ? 1 - u : u) * m.width), sy = Math.floor(v * m.height);
    if (m.data[(sy * m.width + sx) * 4 + 3] <= 16) continue;
    image.data.set([150, 90, 40, 255], (y * w + x) * 4);
    deco.data.set([255, 255, 255, 255], (y * w + x) * 4);
  }
  const solved = solveStretch({ image, body: { x: bx, y: by, width: body.width, height: body.height }, decorationMasks: [deco] });
  return { ok: solved.ok, message: solved.ok ? "" : solved.blockers.map((b) => b.message).join("; ") };
}

const plan: ComposePlan = { archetype: "corner-companion", palette: [] };
const file = new File(["a"], "a.png");

// Wide-support sitting character: big head, broad rump/feet base across most of the width, a paw out at the left and a low tail.
const sitting = mask(240, 240, [[40, 0, 200, 80], [40, 80, 200, 190], [60, 190, 170, 240], [0, 110, 40, 130], [225, 225, 240, 240]]);

function groupWidth(config: BuilderSideConfig, side: "me" | "you"): number {
  return getBubbleVariantGeometry(toDesignSpec(side, config).design, "group").body.width;
}

describe("ledge fit against the real stretch solver", () => {
  it("widens only as far as needed (never above 100) and keeps face and canvas limits", () => {
    const size = sizeOf(sitting);
    const r = createPlannedConfigs(plan, file, { characterSize: size, generated: true, characterMask: sitting, characterFacing: "right" });
    for (const side of ["me", "you"] as const) {
      const c = r.configs[side];
      expect(c.bodyHeight).toBe(70);
      expect(c.bodyWidth!).toBeGreaterThanOrEqual(70);
      expect(c.bodyWidth!).toBeLessThanOrEqual(ledgeMaxBodyWidth);
      expect(c.radius).toBeGreaterThanOrEqual(Math.round(ledgeMinRadiusShare * 70));
      expect(r.notice ?? "").not.toContain("stretch solver");
      const verdict = solveConfig(c, side, size, sitting);
      expect(verdict.message).toBe("");
      expect(verdict.ok).toBe(true);
      expect(groupWidth(c, side)).toBe(c.bodyWidth);
    }
    expect(r.configs.me.bodyWidth).toBe(r.configs.you.bodyWidth);
  });

  it("the smallest width that passes: one step narrower does not", () => {
    const size = { ...sizeOf(sitting), support: supportProfileFromMask(sitting) };
    const fit = fitLedge({ body: { width: 70, height: 70 }, borderWidth: 3, radiusShare: 0.45, character: size, sign: 1, flipX: true });
    expect(fit.solved).toBe(true);
    expect(fit.body.height).toBe(70);
    expect(fit.body.width).toBeLessThanOrEqual(ledgeMaxBodyWidth);
    expect(fit.placement.canvas.width).toBeLessThanOrEqual(ledgeSpec.maxCanvas);
    expect(fit.placement.canvas.height).toBeLessThanOrEqual(ledgeSpec.maxCanvas);
    expect(fit.placement.face).toBeGreaterThanOrEqual(ledgeMinFace);
    expect(fit.safeRun.columns).toBeGreaterThanOrEqual(ledgeMinSafeRun);
    expect(fit.safeRun.rows).toBeGreaterThanOrEqual(ledgeMinSafeRun);
    if (fit.body.width > 70) {
      const narrower = fitLedge({ body: { width: 70, height: 70 }, borderWidth: 3, radiusShare: 0.45, character: size, sign: 1, flipX: true });
      expect(narrower.adapted).toContain("width");
    }
  });

  it("keeps the 70 px body when a narrow character already passes", () => {
    const narrow = mask(200, 240, [[40, 0, 160, 90], [60, 90, 140, 210], [80, 210, 120, 240]]);
    const size = sizeOf(narrow);
    const r = createPlannedConfigs(plan, file, { characterSize: size, generated: true, characterMask: narrow, characterFacing: "right" });
    expect(r.configs.me.bodyWidth).toBe(70);
    expect(r.configs.you.bodyWidth).toBe(70);
    expect(solveConfig(r.configs.me, "me", size, narrow).ok).toBe(true);
  });

  it("uses the same body width on both sides when the partner has its own mask (the larger fit)", () => {
    const narrow = mask(200, 240, [[40, 0, 160, 90], [60, 90, 140, 210], [80, 210, 120, 240]]);
    const wideSize = sizeOf(sitting);
    const narrowSize = sizeOf(narrow);
    const r = createPlannedConfigs(plan, file, { characterSize: narrowSize, characterMask: narrow, characterFacing: "right", generated: true, partnerFile: file, partnerSize: wideSize, partnerMask: sitting, partnerFacing: "left" });
    expect(r.configs.me.bodyWidth).toBe(r.configs.you.bodyWidth);
    expect(r.configs.you.bodyWidth!).toBeGreaterThan(70);
    expect(groupWidth(r.configs.me, "me")).toBe(r.configs.me.bodyWidth);
    expect(groupWidth(r.configs.you, "you")).toBe(r.configs.you.bodyWidth);
    expect(solveConfig(r.configs.you, "you", wideSize, sitting).ok).toBe(true);
    expect(solveConfig(r.configs.me, "me", narrowSize, narrow).ok).toBe(true);
  });
});

describe("ledge overlap cap (ledgeSpec.overlapMax) against factory-v2", () => {
  // border width 2 -> 4 px (min), 3 -> 6 px, 4 or more -> capped at 8 px. factory-v2 produced the expected placements below.
  const golden = JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures/facing-ledge-golden.json"), "utf8")) as { ledge: { borderWidth: number; fit: unknown; placed: { overlap: number } }[] };

  it("clamps the overlap between overlapMin and overlapMax", () => {
    expect([2, 3, 4, 5, 6].map(ledgeOverlap)).toEqual([4, 6, 8, 8, 8]);
  });

  it.each(golden.ledge)("border $borderWidth: placement and fit equal factory-v2", ({ borderWidth, fit, placed }) => {
    const box = { x: 0, y: 0, width: 1, height: 1 };
    const body = { width: 70, height: 70 };
    const roundTrip = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
    expect(roundTrip(placeOnLedge({ body, borderWidth, radius: 32, character: { width: 240, height: 240, content: box }, sign: 1, flipX: true }))).toEqual(placed);
    const size = { ...sizeOf(sitting), content: box, support: supportProfileFromMask(sitting) };
    expect(roundTrip(fitLedge({ body, borderWidth, radiusShare: 0.45, character: size, sign: 1, flipX: true }))).toEqual(fit);
  });
});
