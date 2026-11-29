import type {
  LineReason,
  LineVerdict,
  PixelRect,
  RgbaImage,
  SolveStretchInput,
  StretchGrade,
  StretchLineAnalysis,
  StretchSolveOptions,
} from "./types";

/** How many lines on each side of a stretch line are compared with it (x-3..x+3). */
export const NEIGHBOUR_RADIUS = 3;
/** Body pixels count as opaque from this alpha up (PNG exports leave 252-254 on solid areas). */
export const OPAQUE_MIN_ALPHA = 240;
/** Max per-channel difference to the neighbour lines graded `clean`. */
export const CLEAN_MAX_DIFF = 6;
/** Max per-channel difference to the neighbour lines graded `soft` (warning, still safe). Larger is `textured`. */
export const SOFT_MAX_DIFF = 12;
/** Pixels skipped beyond the detected border thickness at each end of a line (the border crossings). */
export const BORDER_EXCLUSION_MARGIN = 2;
/** Signed difference to the neighbour mean that counts as a texture sample (above export noise of +-2). */
export const PERIODIC_SIGNIFICANT_DIFF = 3;
/** A line needs at least this many texture samples before it is checked for alternation. */
export const PERIODIC_MIN_SAMPLES = 8;
/** Share of consecutive texture samples that flip sign at or above which the line counts as periodic. */
export const PERIODIC_FLIP_RATIO = 0.8;

export type ResolvedOptions = Required<StretchSolveOptions>;

export function resolveOptions(body: PixelRect, options: StretchSolveOptions = {}): ResolvedOptions {
  return {
    maxEdgeThickness: options.maxEdgeThickness ?? Math.max(2, Math.round(0.12 * Math.min(body.width, body.height))),
    colorTolerance: options.colorTolerance ?? CLEAN_MAX_DIFF,
    softTolerance: options.softTolerance ?? SOFT_MAX_DIFF,
    minRunRatio: options.minRunRatio ?? 0.9,
    contentPadding: options.contentPadding ?? 6,
    minContentSize: options.minContentSize ?? 24,
    allowDecorationRows: options.allowDecorationRows ?? false,
  };
}

export function validateInput(input: SolveStretchInput): void {
  const { image, body } = input;
  if (image.data.length < image.width * image.height * 4) throw new Error("image data is smaller than width*height*4");
  for (const mask of input.decorationMasks ?? []) {
    if (mask.width !== image.width || mask.height !== image.height) throw new Error("decoration mask size must match the image");
    if (mask.data.length < mask.width * mask.height * 4) throw new Error("mask data is smaller than width*height*4");
  }
  if (body.width < 1 || body.height < 1 || body.x < 0 || body.y < 0 || body.x + body.width > image.width || body.y + body.height > image.height) {
    throw new Error("body rect must lie inside the image");
  }
}

/**
 * Classify every body column and row. A column is judged across the FULL image height, a row across the
 * full width. Safe means: no decoration pixel, one contiguous opaque run, run covers >= minRunRatio of the
 * body extent (otherwise the line hits a rounded corner), and the line equals its neighbour lines.
 *
 * KakaoTalk duplicates the stretch line, so the question is "is this line the same as the lines next to it"
 * (x-3..x+3 for a column, y-3..y+3 for a row), not "is it uniform along its own length". Border crossings
 * (detected border thickness + BORDER_EXCLUSION_MARGIN px at each end) are excluded. The largest per-channel
 * difference grades the line: clean / soft (both safe) / textured (unsafe, reason "non-uniform").
 */
export function analyzeStretchLines(input: SolveStretchInput): StretchLineAnalysis {
  validateInput(input);
  const { image, body } = input;
  const opts = resolveOptions(body, input.options);
  const masks = input.decorationMasks ?? [];
  const columns: LineVerdict[] = [];
  const rows: LineVerdict[] = [];
  for (let x = body.x; x < body.x + body.width; x++) {
    columns.push(analyzeLine(image, masks, x * 4, image.width * 4, image.height, body.height, opts, x, 4, image.width));
  }
  for (let y = body.y; y < body.y + body.height; y++) {
    rows.push(analyzeLine(image, masks, y * image.width * 4, 4, image.width, body.width, opts, y, image.width * 4, image.height, opts.allowDecorationRows));
  }
  return {
    columns,
    rows,
    maxEdgeThickness: opts.maxEdgeThickness,
    colorTolerance: opts.colorTolerance,
    softTolerance: opts.softTolerance,
  };
}

function analyzeLine(
  image: RgbaImage,
  masks: RgbaImage[],
  offset: number,
  stride: number,
  length: number,
  bodyExtent: number,
  opts: ResolvedOptions,
  index: number,
  lineStep: number,
  lineCount: number,
  allowDecoration = false,
): LineVerdict {
  const d = image.data;

  // 1. decoration contact
  let decorationIndex: number | undefined;
  let hitMin = Infinity;
  let hitMax = -Infinity;
  for (let m = 0; m < masks.length; m++) {
    const md = masks[m].data;
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0, p = offset + 3; i < length; i++, p += stride) {
      if (md[p] > 0) {
        if (i < min) min = i;
        max = i;
      }
    }
    if (max >= 0) {
      if (decorationIndex === undefined) decorationIndex = m;
      hitMin = Math.min(hitMin, min);
      hitMax = Math.max(hitMax, max);
    }
  }

  // 2. opaque runs
  let runs = 0;
  let first = -1;
  let last = -1;
  let prevOpaque = false;
  for (let i = 0, p = offset + 3; i < length; i++, p += stride) {
    const opaque = d[p] > 0;
    if (opaque) {
      if (!prevOpaque) runs++;
      if (first < 0) first = i;
      last = i;
    }
    prevOpaque = opaque;
  }

  const base: LineVerdict = { index, safe: false };
  if (runs > 0) {
    base.runStart = first;
    base.runEnd = last;
  }
  const fail = (reason: LineReason): LineVerdict => ({ ...base, reason });

  const crossing = decorationIndex !== undefined;
  if (crossing && !allowDecoration) {
    return { ...base, reason: "decoration", decorationIndex, decorationExtent: [hitMin, hitMax] };
  }
  if (runs === 0) return fail("transparent");
  if (crossing) {
    // The line runs through artwork next to the body (a character standing beside it). Only the body is judged: the longest opaque
    // run is the body (artwork may be separated from it by a transparent gap), and decoration pixels are left out of the
    // comparison. What the line does to the artwork (its legs get longer) is reported by the caller for review.
    let best = { start: -1, end: -1 };
    let start = -1;
    for (let i = 0, p = offset + 3; i <= length; i++, p += stride) {
      const opaque = i < length && d[p] > 0;
      if (opaque && start < 0) start = i;
      if (!opaque && start >= 0) {
        if (i - start > best.end - best.start + 1) best = { start, end: i - 1 };
        start = -1;
      }
    }
    if (best.end - best.start + 1 < opts.minRunRatio * bodyExtent) return fail("corner");
    return judgeBodyRun({ image, masks, offset, stride, base, first: best.start, last: best.end, opts, index, lineStep, lineCount, lenient: true });
  }
  if (runs > 1) return fail("non-contiguous");
  const runLength = last - first + 1;
  if (runLength < opts.minRunRatio * bodyExtent) return fail("corner");

  return judgeBodyRun({ image, masks, offset, stride, base, first, last, opts, index, lineStep, lineCount, lenient: false });
}

/** Steps 3 and 4 for the body run [first, last] of a line: border crossings, then the comparison with the neighbour lines. */
function judgeBodyRun(args: {
  image: RgbaImage;
  masks: RgbaImage[];
  offset: number;
  stride: number;
  base: LineVerdict;
  first: number;
  last: number;
  opts: ResolvedOptions;
  index: number;
  lineStep: number;
  lineCount: number;
  lenient: boolean;
}): LineVerdict {
  const { image, masks, offset, stride, base, first, last, opts, index, lineStep, lineCount, lenient } = args;
  const d = image.data;
  const fail = (reason: LineReason): LineVerdict => ({ ...base, reason });
  // 3. border crossings: skip pixels that differ from the body color just inside the maximum border thickness
  const tol = opts.colorTolerance;
  const mid = Math.floor((first + last) / 2);
  const refIndex = Math.min(first + opts.maxEdgeThickness + 1, mid);
  const rp = offset + refIndex * stride;
  if (d[rp + 3] < OPAQUE_MIN_ALPHA) return fail("non-uniform");
  const r = d[rp];
  const g = d[rp + 1];
  const b = d[rp + 2];
  const matches = (i: number) => {
    const p = offset + i * stride;
    return d[p + 3] >= OPAQUE_MIN_ALPHA && Math.abs(d[p] - r) <= tol && Math.abs(d[p + 1] - g) <= tol && Math.abs(d[p + 2] - b) <= tol;
  };
  let lo = first;
  while (lo <= last && lo - first < opts.maxEdgeThickness && !matches(lo)) lo++;
  let hi = last;
  while (hi >= lo && last - hi < opts.maxEdgeThickness && !matches(hi)) hi--;
  if (lo > hi) return fail("non-uniform");

  // 4. compare with the neighbour lines, border crossings excluded
  const from = lo + BORDER_EXCLUSION_MARGIN;
  const to = hi - BORDER_EXCLUSION_MARGIN;
  if (from > to) return fail("non-uniform");
  const comparison = compareWithNeighbours({ image, masks, offset, stride, from, to, index, lineStep, lineCount, lenient });
  const grade = gradeDifference(comparison.maxDiff, comparison.periodic, opts);
  const detail = { grade, maxNeighbourDiff: comparison.maxDiff };
  if (grade === "textured") return { ...base, ...detail, reason: "non-uniform" };

  return { ...base, ...detail, safe: true, edgeStart: lo - first, edgeEnd: last - hi };
}

export function gradeDifference(
  maxDiff: number,
  periodic: boolean,
  tolerances: { colorTolerance: number; softTolerance: number },
): StretchGrade {
  if (periodic) return "textured";
  if (maxDiff <= tolerances.colorTolerance) return "clean";
  if (maxDiff <= tolerances.softTolerance) return "soft";
  return "textured";
}

type NeighbourComparison = { maxDiff: number; periodic: boolean };

function compareWithNeighbours(args: {
  image: RgbaImage;
  masks: RgbaImage[];
  offset: number;
  stride: number;
  from: number;
  to: number;
  index: number;
  lineStep: number;
  lineCount: number;
  /** Skip pixels that are not opaque in either line instead of failing the whole line (rows through artwork). */
  lenient?: boolean;
}): NeighbourComparison {
  const { image, masks, offset, stride, from, to, index, lineStep, lineCount, lenient = false } = args;
  const d = image.data;
  let maxDiff = 0;
  // Signed difference to the neighbour mean (mean channel), per position, for the periodicity test.
  const signed: number[] = [];
  for (let i = from; i <= to; i++) {
    const p = offset + i * stride;
    if (lenient && isDecorationPixel(masks, p + 3)) continue;
    if (d[p + 3] < OPAQUE_MIN_ALPHA) {
      if (lenient) continue;
      return { maxDiff: 255, periodic: false };
    }
    let neighbourSum = 0;
    let neighbourCount = 0;
    for (let k = -NEIGHBOUR_RADIUS; k <= NEIGHBOUR_RADIUS; k++) {
      if (k === 0) continue;
      const neighbourIndex = index + k;
      if (neighbourIndex < 0 || neighbourIndex >= lineCount) continue;
      const q = p + k * lineStep;
      // Decoration pixels are not body: the decoration rule handles them, not the neighbour comparison (a lenient line compares them).
      if (!lenient && isDecorationPixel(masks, q + 3)) continue;
      if (d[q + 3] < OPAQUE_MIN_ALPHA) {
        if (lenient) continue;
        return { maxDiff: 255, periodic: false };
      }
      const channelDiff = Math.max(Math.abs(d[p] - d[q]), Math.abs(d[p + 1] - d[q + 1]), Math.abs(d[p + 2] - d[q + 2]));
      maxDiff = Math.max(maxDiff, channelDiff, Math.abs(d[p + 3] - d[q + 3]));
      neighbourSum += d[q] + d[q + 1] + d[q + 2];
      neighbourCount++;
    }
    if (neighbourCount > 0) {
      const own = (d[p] + d[p + 1] + d[p + 2]) / 3;
      signed.push(own - neighbourSum / neighbourCount / 3);
    }
  }
  return { maxDiff, periodic: isPeriodic(signed) };
}

function isDecorationPixel(masks: RgbaImage[], alphaIndex: number): boolean {
  for (const mask of masks) {
    if (mask.data[alphaIndex] > 0) return true;
  }
  return false;
}

/** Differences (above export noise) that keep flipping sign mean a regular texture, not a gradient. */
function isPeriodic(signed: number[]): boolean {
  const significant = signed.filter((v) => Math.abs(v) > PERIODIC_SIGNIFICANT_DIFF);
  if (significant.length < PERIODIC_MIN_SAMPLES) return false;
  let flips = 0;
  for (let i = 1; i < significant.length; i++) {
    if (Math.sign(significant[i]) !== Math.sign(significant[i - 1])) flips++;
  }
  return flips / (significant.length - 1) >= PERIODIC_FLIP_RATIO;
}
