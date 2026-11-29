import { solveStretch, type RgbaImage } from "./stretch";
import { drawnSize, ledgeSpec, placeOnLedge, type ImageSize, type LedgePlacement } from "./placement";

/** Body width ceiling when widening the body for the stretch solver (px, builder @3x); the height never changes. */
export const ledgeMaxBodyWidth = 100;
/** Width steps (px) the fit widens the body by. */
const widthStep = 8;
/** Smallest corner radius (share of body height) the fit falls back to; still a rounded rectangle. */
export const ledgeMinRadiusShare = 0.15;
/** The fit never shrinks the face below this diameter (px). */
export const ledgeMinFace = 45;
/** Shortest safe column / row run (px) the fit accepts from the solver. */
export const ledgeMinSafeRun = 8;

export type LedgeFitInput = {
  body: { width: number; height: number };
  borderWidth: number;
  /** Starting corner radius share of the body height (default 0.45). */
  radiusShare?: number;
  character?: ImageSize;
  sign: 1 | -1;
  flipX: boolean;
};

export type LedgeFit = {
  placement: LedgePlacement;
  body: { width: number; height: number };
  /** Corner radius in px for this body. */
  radius: number;
  /** The real stretch solver found a stretch point on the composed canvas. */
  solved: boolean;
  /** Which knobs moved, in order: radius, outward, width, shrink. */
  adapted: string[];
  /** Safe column / row run (px) the real solver reported; 0 when it blocked. */
  safeRun: { columns: number; rows: number };
  /** Set when no candidate passed and the fit fell back. */
  notice?: string;
};

const fillColor = [250, 224, 120] as const;
const borderColor = [90, 60, 30] as const;

function insideRounded(px: number, py: number, x: number, y: number, w: number, h: number, r: number): boolean {
  if (px < x || py < y || px >= x + w || py >= y + h) return false;
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  const cx = px + 0.5 < x + rr ? x + rr : px + 0.5 > x + w - rr ? x + w - rr : px + 0.5;
  const cy = py + 0.5 < y + rr ? y + rr : py + 0.5 > y + h - rr ? y + h - rr : py + 0.5;
  return (px + 0.5 - cx) ** 2 + (py + 0.5 - cy) ** 2 <= rr * rr;
}

/**
 * Run the real stretch solver on body + character as the 9-patch sees them. The character is drawn from its silhouette profile
 * (each column from the box top to its lowest opaque pixel, which over-covers a little: conservative).
 * Pure; the solver is `harness/stretch` unchanged.
 */
export function stretchRuns(args: { placement: LedgePlacement; body: { width: number; height: number }; radius: number; borderWidth: number; character: ImageSize; flipX: boolean }): { ok: boolean; columns: number; rows: number } {
  const { placement, body, radius, borderWidth, character } = args;
  const raw = character.support?.bottoms;
  if (!raw || raw.length === 0) return { ok: true, columns: 0, rows: 0 };
  const bottoms = args.flipX ? [...raw].reverse() : raw;
  const drawn = drawnSize(placement.scale, character);
  const margin = 10;
  const left = Math.floor(Math.min(placement.visible.left, -body.width / 2)) - margin;
  const right = Math.ceil(Math.max(placement.visible.right, body.width / 2)) + margin;
  const top = Math.floor(Math.min(placement.visible.top, -body.height / 2)) - margin;
  const bottom = Math.ceil(body.height / 2) + margin;
  const width = right - left;
  const height = bottom - top;
  const image: RgbaImage = { width, height, data: new Uint8ClampedArray(width * height * 4) };
  const mask: RgbaImage = { width, height, data: new Uint8ClampedArray(width * height * 4) };
  const bx = Math.round(-body.width / 2 - left);
  const by = Math.round(-body.height / 2 - top);
  for (let y = by; y < by + body.height; y++) {
    for (let x = bx; x < bx + body.width; x++) {
      if (!insideRounded(x, y, bx, by, body.width, body.height, radius)) continue;
      const c = insideRounded(x, y, bx + borderWidth, by + borderWidth, body.width - 2 * borderWidth, body.height - 2 * borderWidth, radius - borderWidth) ? fillColor : borderColor;
      image.data.set([c[0], c[1], c[2], 255], (y * width + x) * 4);
    }
  }
  const n = bottoms.length;
  const boxTop = Math.round(placement.visible.top - top);
  const originX = placement.offsetX - drawn.width / 2 - left;
  const originY = placement.offsetY - drawn.height / 2 - top;
  for (let i = 0; i < n; i++) {
    if (bottoms[i] <= 0) continue;
    const x0 = Math.floor(originX + (drawn.width * i) / n);
    const x1 = Math.max(x0 + 1, Math.ceil(originX + (drawn.width * (i + 1)) / n));
    const y1 = Math.ceil(originY + drawn.height * bottoms[i]);
    for (let x = Math.max(0, x0); x < Math.min(width, x1); x++) {
      for (let y = Math.max(0, boxTop); y < Math.min(height, y1); y++) {
        const p = (y * width + x) * 4;
        image.data.set([150, 90, 40, 255], p);
        mask.data.set([255, 255, 255, 255], p);
      }
    }
  }
  const solved = solveStretch({ image, body: { x: bx, y: by, width: body.width, height: body.height }, decorationMasks: [mask] });
  const longest = (ranges: [number, number][]) => ranges.reduce((best, [lo, hi]) => Math.max(best, hi - lo + 1), 0);
  if (!solved.ok) {
    const analysed = solved.diagnostics;
    const runs = (verdicts: { safe: boolean }[]) => { let best = 0, cur = 0; for (const v of verdicts) { cur = v.safe ? cur + 1 : 0; best = Math.max(best, cur); } return best; };
    return { ok: false, columns: runs(analysed.columns), rows: runs(analysed.rows) };
  }
  const columns = longest(solved.safeColumns);
  const rows = longest(solved.safeRows);
  // Margin against render differences (antialiasing, the editor's own canvas): the safe runs must be wider than the 2 px span.
  return { ok: columns >= ledgeMinSafeRun && rows >= ledgeMinSafeRun, columns, rows };
}

/**
 * Ledge placement that the real stretch solver accepts (8 px safe runs and a decoration-free text box). The input body is the
 * starting size; only its width may grow, to `ledgeMaxBodyWidth`. Candidates, in preference order:
 * 1. start width, corner radius down to `ledgeMinRadiusShare` x height;
 * 2. start width, support pushed outward (10%, 5% of the body width);
 * 3. wider body in 8 px steps at the minimum radius (outward push as needed), the smallest width that passes;
 * 4. widest body, smaller character, never below face `ledgeMinFace`;
 * 5. otherwise the candidate with the longest safe column run if it beats the start, with a notice.
 * Without a silhouette profile, or for a wide character, the starting geometry is kept.
 */
export function fitLedge(input: LedgeFitInput): LedgeFit {
  const startShare = input.radiusShare ?? 0.45;
  const radiusOf = (share: number) => Math.round(share * input.body.height);
  const profile = input.character?.support;
  const make = (width: number, share: number, extra: { minSupportDist?: number; scaleFactor?: number }, adapted: string[]): LedgeFit => {
    const body = { width, height: input.body.height };
    const radius = radiusOf(share);
    const placement = placeOnLedge({ body, borderWidth: input.borderWidth, radius, character: input.character, sign: input.sign, flipX: input.flipX, ...extra });
    const runs = profile && input.character ? stretchRuns({ placement, body, radius, borderWidth: input.borderWidth, character: input.character, flipX: input.flipX }) : { ok: true, columns: 0, rows: 0 };
    return { placement, body, radius, solved: runs.ok, adapted, safeRun: { columns: runs.columns, rows: runs.rows } };
  };
  const baseWidth = input.body.width;
  const start = make(baseWidth, startShare, {}, []);
  if (start.solved || !profile || start.placement.support === undefined) return start;
  const fits = (f: LedgeFit) => f.placement.canvas.width <= ledgeSpec.maxCanvas && f.placement.canvas.height <= ledgeSpec.maxCanvas && f.placement.face >= ledgeMinFace;
  const tried: LedgeFit[] = [];
  const tryFit = (f: LedgeFit): LedgeFit | undefined => {
    if (!fits(f)) return undefined;
    tried.push(f);
    return f.solved ? f : undefined;
  };
  const minShare = Math.min(startShare, ledgeMinRadiusShare);
  for (const share of [0.4, 0.35, 0.3, 0.25, 0.2, ledgeMinRadiusShare].filter((x) => x < startShare && x >= ledgeMinRadiusShare)) {
    const f = tryFit(make(baseWidth, share, {}, ["radius"]));
    if (f) return f;
  }
  for (const dist of [0.1, 0.05]) {
    const f = tryFit(make(baseWidth, minShare, { minSupportDist: dist }, ["radius", "outward"]));
    if (f) return f;
  }
  const widths: number[] = [];
  for (let w = baseWidth + widthStep; w < ledgeMaxBodyWidth; w += widthStep) widths.push(w);
  if (baseWidth < ledgeMaxBodyWidth) widths.push(ledgeMaxBodyWidth);
  for (const width of widths) {
    for (const extra of [{}, { minSupportDist: 0.1 }, { minSupportDist: 0.05 }]) {
      const f = tryFit(make(width, minShare, extra, ["radius", ...("minSupportDist" in extra ? ["outward"] : []), "width"]));
      if (f) return f;
    }
  }
  const widest = Math.max(baseWidth, ledgeMaxBodyWidth);
  for (let factor = 0.95; factor >= 0.5; factor -= 0.05) {
    const g = make(widest, minShare, { minSupportDist: 0.05, scaleFactor: factor }, ["radius", "outward", "width", "shrink"]);
    if (g.placement.face < ledgeMinFace) break;
    const f = tryFit(g);
    if (f) return f;
  }
  const best = tried.reduce<LedgeFit | undefined>((a, b) => (!a || b.safeRun.columns > a.safeRun.columns ? b : a), undefined);
  if (best && best.safeRun.columns > start.safeRun.columns) return { ...best, notice: `no ledge placement passed the stretch solver; kept the closest one (face >= ${ledgeMinFace} px)` };
  return { ...start, notice: "no ledge placement passed the stretch solver; kept the starting placement" };
}
