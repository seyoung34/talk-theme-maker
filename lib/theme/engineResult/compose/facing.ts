import type { RgbaImage } from "./stretch";
import type { Facing } from "./placement";

/** Alpha above this counts as character (matches the opaque-box measurement used elsewhere). */
const opaqueAlpha = 16;
/** The top share of the opaque box taken as "head and upper body". */
const topShare = 0.4;
/** Head-mass shift (fraction of box width) from the whole-body centroid below which the pose reads as centered. */
const decisiveShift = 0.025;
/** Fewer opaque pixels than this: no estimate. */
const minPixels = 64;

export type FacingEstimate = {
  facing: Facing;
  /**
   * Horizontal centroid of the opaque pixels in the top 40% of the opaque box minus the centroid of all opaque pixels,
   * as a fraction of the box width. Positive: the upper mass (head) leans right. `0` when there is no estimate.
   */
  score: number;
  /** Opaque box in pixels, when any pixel was found. */
  box?: { x: number; y: number; width: number; height: number };
};

/**
 * Which side of the picture the character's head is on, from the opaque mask alone (pure; usable in the browser and node).
 * A lying or sitting character's head is the tall, round mass at one end while the body trails off low at the other, so the
 * upper part of the silhouette sits toward the head side. Returns "front" (inconclusive) when the shift is under 2.5% of the width.
 */
export function estimateFacingFromMask(image: RgbaImage): FacingEstimate {
  const { width, height, data } = image;
  let x0 = width, y0 = height, x1 = -1, y1 = -1, count = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3]! > opaqueAlpha) {
        count++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (count < minPixels) return { facing: "front", score: 0 };
  const box = { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
  const topEnd = y0 + Math.max(1, Math.floor(box.height * topShare));
  let sumAll = 0, sumTop = 0, nTop = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (data[(y * width + x) * 4 + 3]! > opaqueAlpha) {
        sumAll += x;
        if (y < topEnd) { sumTop += x; nTop++; }
      }
    }
  }
  if (nTop === 0) return { facing: "front", score: 0, box };
  const score = (sumTop / nTop - sumAll / count) / box.width;
  const rounded = Math.round(score * 1000) / 1000;
  return { facing: score > decisiveShift ? "right" : score < -decisiveShift ? "left" : "front", score: rounded, box };
}

export type FacingDecision = {
  facing: Facing | undefined;
  /** Who decided: the judge's answer, the mask estimate (judge inconclusive or missing), or nobody. */
  source: "judge" | "mask" | "none";
  /** Mask estimate when one was computed. */
  estimate?: FacingEstimate;
};

/** Judge answer first; the mask only when the judge said "front" (neither or both) or has no answer. */
export function resolveFacing(judged: Facing | undefined, estimate?: FacingEstimate): FacingDecision {
  if (judged === "left" || judged === "right") return { facing: judged, source: "judge", ...(estimate ? { estimate } : {}) };
  if (estimate && estimate.facing !== "front") return { facing: estimate.facing, source: "mask", estimate };
  if (judged === "front") return { facing: "front", source: "judge", ...(estimate ? { estimate } : {}) };
  return { facing: estimate?.facing, source: estimate ? "mask" : "none", ...(estimate ? { estimate } : {}) };
}
