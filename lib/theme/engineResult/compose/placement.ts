import { bubbleDecorationMaxScale, getBubbleDecorationSize } from "@/lib/theme/bubbleBuilder";

/** Opaque part of an artwork as fractions (0-1) of its pixel box. */
export type ContentBox = { x: number; y: number; width: number; height: number };

/**
 * Pixel size of an artwork file. Unknown size is treated as the 96 px square talktheme assumes.
 * `content` is the opaque bounding box; when present, presence targets apply to the visible character, not the file box.
 */
export type ImageSize = { width: number; height: number; content?: ContentBox; support?: SupportProfile };

/**
 * Compact silhouette descriptor: for each of N equal column buckets of the file, the lowest opaque pixel's bottom edge as a
 * fraction (0-1) of the file height, 0 for an empty bucket. Lets ledge mode find where a character really stands.
 */
export type SupportProfile = { bottoms: number[] };

const profileColumns = 96;
const profileAlpha = 16;

/** Build a `SupportProfile` from RGBA pixels (alpha above 16 counts as opaque). */
export function supportProfileFromMask(mask: { width: number; height: number; data: ArrayLike<number> }): SupportProfile {
  const n = Math.max(1, Math.min(profileColumns, mask.width));
  const bottoms: number[] = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    const x0 = Math.floor((i * mask.width) / n);
    const x1 = Math.max(x0 + 1, Math.floor(((i + 1) * mask.width) / n));
    let low = -1;
    for (let y = mask.height - 1; y >= 0 && low < 0; y--) {
      for (let x = x0; x < x1; x++) {
        if (mask.data[(y * mask.width + x) * 4 + 3] > profileAlpha) { low = y; break; }
      }
    }
    bottoms[i] = low < 0 ? 0 : (low + 1) / mask.height;
  }
  return { bottoms };
}

/** Fractions below this are noise (a stray pixel row): fall back to the full box rather than divide by ~0. */
const minContentFraction = 0.05;

function contentOf(source?: ImageSize): { width: number; height: number } {
  const c = source?.content;
  if (!c || c.width < minContentFraction || c.height < minContentFraction) return { width: 1, height: 1 };
  return { width: Math.min(1, c.width), height: Math.min(1, c.height) };
}

/** Size of the visible (opaque) part of artwork drawn at a scale. */
export function visibleSize(scale: number, source?: ImageSize): { width: number; height: number } {
  const drawn = getBubbleDecorationSize({ scale }, source);
  const c = contentOf(source);
  return { width: drawn.width * c.width, height: drawn.height * c.height };
}

const minScale = 0.1;

function clampScale(scale: number): number {
  const clamped = Math.min(bubbleDecorationMaxScale, Math.max(minScale, scale));
  return Math.round(clamped * 1000) / 1000;
}

/** Size in builder px at scale 1, as the talktheme renderer draws it. */
function unitSize(source?: ImageSize): ImageSize {
  return getBubbleDecorationSize({ scale: 1 }, source);
}

/**
 * Decoration scale that gives the visible (opaque) part of the artwork `targetHeight` px, never wider than `maxWidth`
 * when given. Without `content` the file box counts, as before.
 */
export function scaleForHeight(source: ImageSize | undefined, targetHeight: number, maxWidth?: number): number {
  const unit = unitSize(source);
  const c = contentOf(source);
  let scale = targetHeight / (unit.height * c.height);
  if (maxWidth !== undefined && unit.width * c.width * scale > maxWidth) {
    scale = maxWidth / (unit.width * c.width);
  }
  return clampScale(scale);
}

/** Decoration scale that gives the artwork a drawn area of `targetArea` px squared. */
export function scaleForArea(source: ImageSize | undefined, targetArea: number): number {
  const unit = unitSize(source);
  const c = contentOf(source);
  return clampScale(Math.sqrt(targetArea / (unit.width * c.width * unit.height * c.height)));
}

/** Drawn size of artwork at a scale. */
export function drawnSize(scale: number, source?: ImageSize): ImageSize {
  return getBubbleDecorationSize({ scale }, source);
}

/** Round to one decimal so offsets stay readable in saved recipes. */
export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Content aspect (visible width / visible height) from which a character counts as wide (a lying pose). */
export const wideAspect = 1.2;

/** Visible width / height of the artwork in pixels; content box when known. */
export function contentAspect(source?: ImageSize): number {
  const unit = unitSize(source);
  const c = contentOf(source);
  return (unit.width * c.width) / (unit.height * c.height);
}

/**
 * Decoration scale that gives the visible part of the artwork `targetWidth` px, never taller than `maxHeight`
 * when given. The counterpart of `scaleForHeight` for wide artwork.
 */
export function scaleForWidth(source: ImageSize | undefined, targetWidth: number, maxHeight?: number): number {
  const unit = unitSize(source);
  const c = contentOf(source);
  let scale = targetWidth / (unit.width * c.width);
  if (maxHeight !== undefined && unit.height * c.height * scale > maxHeight) {
    scale = maxHeight / (unit.height * c.height);
  }
  return clampScale(scale);
}

// ---------- ledge mode: a lying character rests on the body's top edge ----------

/** Which way the character's head points, in the picture as drawn (before any flip). */
export type Facing = "left" | "right" | "front";

/**
 * Numbers of the ledge placement (bubble-reference-findings sections 2.1 and 4). All px are builder px (@3x).
 * Face size is an estimate: the model does not report it, so it is a fixed share of the visible character.
 */
export const ledgeSpec = {
  /** Target face diameter at conversation size (findings 4 item 4: 60 px = 20 pt). */
  faceTarget: 62,
  /** Face diameter / visible width of a wide (lying) character; / visible height of an upright one. */
  faceShareWide: 0.3,
  faceShareUpright: 0.4,
  /** First-message canvas ceiling (findings 4 item 8: over 240 is score 1) and the margin the canvas fit adds around the union of body and character. */
  maxCanvas: 240,
  canvasMargin: 18,
  /** Upright characters stay within this multiple of the body width. */
  maxWidthOfBody: 2.6,
  /** Character bottom overlaps the body's top border by 2 x border width, kept within 4-8 px. */
  overlapMin: 4,
  overlapMax: 8,
  /**
   * Outer top corner cell of the body (findings 2.1): the character's opaque box may overlap the body only in the outer
   * 30% of its width and top 30% of its height. The inner visible edge sits `cellInset` px inside that cell's inner edge.
   */
  cornerCell: 0.3,
  cellInset: 1,
  /** Free body columns / rows (after corner and border exclusions) the stretch lines need; findings: stretch point >= 8-12 px from the character. */
  minFreeRun: 20,
  /** Stretch point for the `me` side as fractions of the body (lower-left, away from the character); `you` mirrors x. */
  stretchBias: { x: 0.38, y: 0.62 },
  /**
   * Support mode (upright character with a silhouette profile): the support is the opaque part in the lowest `supportBand` of the
   * visible height; gaps under `supportGapShare` of the visible width merge, runs under `supportMinShare` (a tail tip) are ignored.
   * The support centre sits `supportDist` x body width from the outer side edge.
   */
  supportBand: 0.1,
  supportGapShare: 0.06,
  supportMinShare: 0.08,
  supportDist: { min: 0.15, max: 0.25 },
  /** Corner cell share for the stretch check in support mode: the feet are wider than the 30% cell, so the outer half counts. */
  supportCornerCell: 0.5,
  /** Extra px above the overlap that count as "the part that really overlaps the body" in the stretch self-check. */
  stripExtra: 4,
} as const;

/** Bottom overlap with the body's top border in px for a border width. */
export function ledgeOverlap(borderWidth: number): number {
  return Math.min(ledgeSpec.overlapMax, Math.max(ledgeSpec.overlapMin, 2 * borderWidth));
}

export type LedgeInput = {
  body: { width: number; height: number };
  borderWidth: number;
  /** Corner radius in px; default 0.45 x body height (the corner-companion layout). */
  radius?: number;
  character?: ImageSize;
  /** +1: character at the top-right of the body (me); -1: top-left (you). */
  sign: 1 | -1;
  flipX: boolean;
  /** Support mode: lowest share of the body width the support centre may sit from the outer edge (default `ledgeSpec.supportDist.min`). */
  minSupportDist?: number;
  /** Multiplier on the face-target scale, below 1 shrinks the character (default 1). */
  scaleFactor?: number;
};

export type Run = { start: number; end: number; length: number };

/** Result of the stretch self-check; columns are counted from the body's left edge, rows from its top edge. */
export type LedgeStretchCheck = {
  ok: boolean;
  /** Longest run of body columns no character pixel can occupy (any canvas row), corner and border columns excluded. */
  freeColumns: Run | null;
  /** Longest run of body rows below the character's lowest pixel, corner and border rows excluded. */
  freeRows: Run | null;
  /** Width and height in px of the character's opaque box inside the body. */
  overlapWidth: number;
  overlapHeight: number;
  /** The box overlaps the body only inside the outer top corner cell. */
  inCornerCell: boolean;
  issues: string[];
};

/** Columns/rows next to the character that the solver's neighbour comparison (x-3..x+3) treats as dirty. */
const neighbourPad = 3;

function longestRun(safe: boolean[]): Run | null {
  let best: Run | null = null;
  let i = 0;
  while (i < safe.length) {
    if (!safe[i]) { i++; continue; }
    const start = i;
    while (i < safe.length && safe[i]) i++;
    if (!best || i - start > best.length) best = { start, end: i - 1, length: i - start };
  }
  return best;
}

/** Lines at each end of a rounded body the solver rejects: the border band, then rounded-corner lines whose opaque run is under 90% of the extent. */
function edgeLinesExcluded(extent: number, other: number, radius: number, borderWidth: number): number {
  const r = Math.min(radius, extent / 2, other / 2);
  let excluded = 0;
  for (let d = 0; d < extent / 2; d++) {
    const inset = r - d - 0.5;
    const loss = inset > 0 ? r - Math.sqrt(Math.max(0, r * r - inset * inset)) : 0;
    if (other - 2 * loss < 0.9 * other) excluded = d + 1;
  }
  return Math.max(excluded, borderWidth + neighbourPad);
}

/**
 * Self-check of a ledge geometry against the 9-patch stretch rule: a stretched column is copied over the full canvas height,
 * so a column the character occupies anywhere cannot be a vertical stretch line (rows likewise). Pure; coordinates relative to the body centre.
 */
export function checkLedgeStretch(args: {
  body: { width: number; height: number };
  borderWidth: number;
  radius: number;
  visible: { left: number; right: number; top: number; bottom: number };
  sign: 1 | -1;
  minRun?: number;
  /** Share of the body width / height that counts as the outer top corner cell; default `ledgeSpec.cornerCell`. */
  cornerCell?: number;
}): LedgeStretchCheck {
  const { body, visible, sign } = args;
  const minRun = args.minRun ?? ledgeSpec.minFreeRun;
  const colEdge = edgeLinesExcluded(body.width, body.height, args.radius, args.borderWidth);
  const rowEdge = edgeLinesExcluded(body.height, body.width, args.radius, args.borderWidth);
  const columns: boolean[] = [];
  for (let c = 0; c < body.width; c++) {
    const x = c - body.width / 2;
    const edgeOk = c >= colEdge && c < body.width - colEdge;
    const occupied = x + 1 + neighbourPad > visible.left && x - neighbourPad < visible.right;
    columns.push(edgeOk && !occupied);
  }
  const rows: boolean[] = [];
  for (let r = 0; r < body.height; r++) {
    const y = r - body.height / 2;
    const edgeOk = r >= rowEdge && r < body.height - rowEdge;
    rows.push(edgeOk && y - neighbourPad >= visible.bottom);
  }
  const freeColumns = longestRun(columns);
  const freeRows = longestRun(rows);
  const bodyLeft = -body.width / 2;
  const bodyRight = body.width / 2;
  const overlapWidth = Math.max(0, Math.min(visible.right, bodyRight) - Math.max(visible.left, bodyLeft));
  const overlapHeight = Math.max(0, Math.min(visible.bottom, body.height / 2) - Math.max(visible.top, -body.height / 2));
  const cell = args.cornerCell ?? ledgeSpec.cornerCell;
  const cellW = cell * body.width;
  const cellH = cell * body.height;
  const reachesInner = sign === 1 ? Math.max(visible.left, bodyLeft) < bodyRight - cellW - 0.01 : Math.min(visible.right, bodyRight) > bodyLeft + cellW + 0.01;
  const inCornerCell = overlapWidth === 0 || (!reachesInner && overlapHeight <= cellH + 0.01);
  const issues: string[] = [];
  if (!freeColumns || freeColumns.length < minRun) issues.push(`free column run ${freeColumns?.length ?? 0} px, need ${minRun}`);
  if (!freeRows || freeRows.length < minRun) issues.push(`free row run ${freeRows?.length ?? 0} px, need ${minRun}`);
  if (!inCornerCell) issues.push("character overlaps the body outside the outer top corner cell");
  return { ok: issues.length === 0, freeColumns, freeRows, overlapWidth: round1(overlapWidth), overlapHeight: round1(overlapHeight), inCornerCell, issues };
}

export type LedgePlacement = {
  /** Decoration transform, offsets from the body centre. */
  offsetX: number;
  offsetY: number;
  scale: number;
  /** Visible (opaque) character rectangle relative to the body centre. */
  visible: { left: number; right: number; top: number; bottom: number; width: number; height: number };
  /** Px the character's opaque bottom reaches into the body below its top edge. */
  overlap: number;
  /** Estimated face diameter in px. */
  face: number;
  /** True when the size was capped below the face target to keep the canvas within its ceiling. */
  faceCapped: boolean;
  /** Union of body and visible character, plus the canvas margin: the first-message canvas estimate. */
  canvas: { width: number; height: number };
  /** Stretch self-check of this geometry. `ok` false means no solver-compatible stretch line pair exists. */
  check: LedgeStretchCheck;
  /** Support mode only: horizontal extent and centre of the support relative to the body centre, and the body surface y under its centre. */
  support?: { left: number; right: number; centre: number; surfaceY: number };
};

type Group = { start: number; end: number };

/** Runs of columns whose bottom is at or below `threshold`; gaps up to `maxGap` merge, runs shorter than `minLen` drop (kept if none is longer). */
function lowGroups(bottoms: number[], threshold: number, maxGap: number, minLen: number): Group[] {
  const groups: Group[] = [];
  for (let i = 0; i < bottoms.length; i++) {
    if (bottoms[i] <= 0 || bottoms[i] < threshold) continue;
    const last = groups[groups.length - 1];
    if (last && i - last.end - 1 <= maxGap) last.end = i;
    else groups.push({ start: i, end: i });
  }
  const kept = groups.filter((g) => g.end - g.start + 1 >= minLen);
  if (kept.length > 0) return kept;
  return groups.length > 0 ? [groups.reduce((a, b) => (b.end - b.start > a.end - a.start ? b : a))] : [];
}

/** Body top surface y (relative to the body centre) at x: the top edge, lowered by the rounded corner near the side edges. */
function bodySurfaceY(body: { width: number; height: number }, radius: number, x: number): number {
  const r = Math.min(radius, body.width / 2, body.height / 2);
  const u = body.width / 2 - Math.abs(x);
  const drop = r > 0 && u < r ? r - Math.sqrt(Math.max(0, r * r - (r - u) * (r - u))) : 0;
  return -body.height / 2 + drop;
}

/**
 * "Rests on the corner": the character's opaque bottom lies `ledgeOverlap` px inside the body's top border and its inner
 * visible edge `cornerCell` x body width inside the outer side edge, so the opaque box touches the body only in the outer top
 * corner cell and the rest overhangs outward. The opposite columns and the rows below stay free for the stretch lines.
 * Drawn in front of the body. Size follows the face (see `ledgeSpec`), limited by the canvas ceiling.
 */
export function placeOnLedge(input: LedgeInput): LedgePlacement {
  const { body, sign, flipX } = input;
  const radius = input.radius ?? 0.45 * body.height;
  const overlap = ledgeOverlap(input.borderWidth);
  const cellWidth = ledgeSpec.cornerCell * body.width;
  const wide = input.character !== undefined && contentAspect(input.character) > wideAspect;
  const heightCap = ledgeSpec.maxCanvas - ledgeSpec.canvasMargin - body.height + overlap;
  // Canvas width = body + (character width - cell) + 2 margins.
  const widthCap = ledgeSpec.maxCanvas - 2 * ledgeSpec.canvasMargin - body.width + cellWidth;
  let scale: number;
  if (wide) {
    scale = scaleForWidth(input.character, Math.min(ledgeSpec.faceTarget / ledgeSpec.faceShareWide, widthCap), heightCap);
  } else {
    const wanted = Math.min(ledgeSpec.faceTarget / ledgeSpec.faceShareUpright, heightCap);
    scale = scaleForHeight(input.character, wanted, Math.min(ledgeSpec.maxWidthOfBody * body.width, widthCap));
  }
  if (input.scaleFactor !== undefined) scale = clampScale(scale * input.scaleFactor);
  const raw = input.character?.content;
  const c = raw && raw.width >= minContentFraction && raw.height >= minContentFraction ? raw : { x: 0, y: 0, width: 1, height: 1 };
  const cx = flipX ? 1 - (c.x + c.width) : c.x;
  const visBottom = -body.height / 2 + overlap;
  const rawBottoms = input.character?.support?.bottoms;
  const bottoms = !wide && rawBottoms && rawBottoms.length > 0 && Math.max(...rawBottoms) > 0 ? (flipX ? [...rawBottoms].reverse() : rawBottoms) : undefined;

  const build = (scale: number): LedgePlacement => {
    const drawn = drawnSize(scale, input.character);
    const vis = visibleSize(scale, input.character);
    const offsetY = visBottom - drawn.height * (c.y + c.height - 0.5);
    let offsetX: number;
    let support: LedgePlacement["support"];
    let strip: { left: number; right: number } | undefined;
    if (bottoms) {
      // Support mode: the lowest part of the silhouette stands on the body's top surface, inside the outer top corner half.
      const n = bottoms.length;
      const bMax = Math.max(...bottoms);
      const visH = Math.max(1e-6, bMax - c.y);
      const gap = Math.floor(ledgeSpec.supportGapShare * c.width * n);
      const minLen = Math.max(1, Math.ceil(ledgeSpec.supportMinShare * c.width * n));
      const groups = lowGroups(bottoms, bMax - ledgeSpec.supportBand * visH, gap, minLen);
      const main = groups.reduce((a, b) => (b.end - b.start > a.end - a.start ? b : a));
      const sLeft = main.start / n;
      const sRight = (main.end + 1) / n;
      const halfWidth = ((sRight - sLeft) / 2) * drawn.width;
      // Keep the support's inner edge in the corner cell when it fits, but the centre stays within the outer 15-25% of the body width.
      const dist = Math.min(ledgeSpec.supportDist.max, Math.max(input.minSupportDist ?? ledgeSpec.supportDist.min, (cellWidth - halfWidth - ledgeSpec.cellInset) / body.width)) * body.width;
      const centreX = sign * (body.width / 2 - dist);
      offsetX = centreX - drawn.width * ((sLeft + sRight) / 2 - 0.5);
      const surfaceY = bodySurfaceY(body, radius, centreX);
      // Feet bottom `overlap` px into the surface at the centre (the curved corner is lower than the top edge).
      const lowY = surfaceY + overlap;
      const y = lowY - drawn.height * (bMax - 0.5);
      // The part that really overlaps the body: columns whose bottom edge is below the body's top surface at that x.
      const hits = bottoms.map((b, i) => {
        const x = offsetX + drawn.width * ((i + 0.5) / n - 0.5);
        return b > 0 && Math.abs(x) < body.width / 2 && y + drawn.height * (b - 0.5) > bodySurfaceY(body, radius, x) + 0.5 ? 1 : 0;
      });
      const hitGroups = lowGroups(hits, 1, gap, minLen);
      const stripCols = hitGroups.length > 0 ? { start: hitGroups[0].start, end: hitGroups[hitGroups.length - 1].end } : main;
      strip = { left: offsetX + drawn.width * (stripCols.start / n - 0.5), right: offsetX + drawn.width * ((stripCols.end + 1) / n - 0.5) };
      support = { left: offsetX + drawn.width * (sLeft - 0.5), right: offsetX + drawn.width * (sRight - 0.5), centre: centreX, surfaceY };
      return finish(scale, drawn, vis, offsetX, y, support, strip, lowY);
    }
    if (sign === 1) {
      const edge = body.width / 2 - cellWidth + ledgeSpec.cellInset;
      offsetX = edge - drawn.width * (cx - 0.5);
    } else {
      const edge = -body.width / 2 + cellWidth - ledgeSpec.cellInset;
      offsetX = edge - drawn.width * (cx + c.width - 0.5);
    }
    return finish(scale, drawn, vis, offsetX, offsetY, undefined, undefined, visBottom);
  };

  const finish = (scale: number, drawn: ImageSize, vis: { width: number; height: number }, offsetX: number, offsetY: number, support: LedgePlacement["support"], strip: { left: number; right: number } | undefined, bottom: number): LedgePlacement => {
    const left = offsetX + drawn.width * (cx - 0.5);
    const top = offsetY + drawn.height * (c.y - 0.5);
    const visible = { left, right: left + vis.width, top, bottom: top + vis.height, width: vis.width, height: vis.height };
    const spanW = Math.max(visible.right, body.width / 2) - Math.min(visible.left, -body.width / 2);
    const spanH = body.height / 2 - Math.min(visible.top, -body.height / 2);
    const face = wide ? ledgeSpec.faceShareWide * vis.width : ledgeSpec.faceShareUpright * vis.height;
    // In support mode only the lowest strip of the character really overlaps the body.
    const checked = strip ? { left: strip.left, right: strip.right, top: bottom - overlap - ledgeSpec.stripExtra, bottom } : visible;
    return {
      offsetX: round1(offsetX),
      offsetY: round1(offsetY),
      scale,
      visible,
      overlap,
      face: round1(face),
      faceCapped: face < ledgeSpec.faceTarget - 1,
      canvas: { width: round1(spanW + ledgeSpec.canvasMargin), height: round1(spanH + ledgeSpec.canvasMargin) },
      check: checkLedgeStretch({ body, borderWidth: input.borderWidth, radius, visible: checked, sign, ...(strip ? { cornerCell: ledgeSpec.supportCornerCell } : {}) }),
      ...(support ? { support } : {}),
    };
  };

  let placed = build(scale);
  // Support mode can put the box's inner edge past the corner cell; shrink until the canvas fits its ceiling.
  while (bottoms && (placed.canvas.width > ledgeSpec.maxCanvas || placed.canvas.height > ledgeSpec.maxCanvas) && scale > minScale) {
    scale = clampScale(scale * 0.97);
    placed = build(scale);
  }
  return placed;
}

/** How the corner-companion character is placed. `ledge` pairs with the lying pose; `floating` is the legacy offset above the corner. */
export type PlacementMode = "ledge" | "floating";
