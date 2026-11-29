import { analyzeStretchLines, resolveOptions, type ResolvedOptions } from "./analyze";
import { rectCrossesStretch } from "./compat";
import type {
  LineVerdict,
  PixelRect,
  Range,
  SafeGrade,
  SolveStretchInput,
  StretchAxis,
  StretchBlocker,
  StretchDiagnostics,
  StretchSolveResult,
} from "./types";

type Pick = { position: number; clearance: number };

/**
 * Stretch solver (design doc 5.3).
 *
 * 1. `analyzeStretchLines` marks every body column/row safe or unsafe (with a reason).
 * 2. A start line is valid when `androidSpan` consecutive lines are all safe. The solver takes the longest
 *    contiguous safe run (ties go to the run closest to the body center) and places the span in its middle.
 *    clearance = min distance (px) from the span to the run's end on either side.
 *    The result reports the worst neighbour-comparison grade (clean / soft) of the chosen lines.
 * 3. Content insets: the text box starts as the stretch span square and grows greedily, one pixel per side,
 *    inside the body interior (body shrunk by the detected edge thickness of the chosen lines plus
 *    `contentPadding`), never touching a decoration mask pixel. Three growth orders are tried (round-robin,
 *    horizontal-first, vertical-first) and the largest area meeting the minimum size is kept.
 */
export function solveStretch(input: SolveStretchInput): StretchSolveResult {
  const span = Math.max(1, Math.round(input.androidSpan ?? 2));
  const { image, body } = input;
  const analysis = analyzeStretchLines(input);
  const opts = resolveOptions(body, input.options);
  const masks = input.decorationMasks ?? [];

  const centerStretch = { x: body.x + Math.floor(body.width / 2), y: body.y + Math.floor(body.height / 2) };
  const crossedDecorations: number[] = [];
  masks.forEach((mask, index) => {
    const bounds = maskBounds(mask.data, mask.width, mask.height);
    if (bounds && rectCrossesStretch(bounds, centerStretch)) crossedDecorations.push(index);
  });

  const diagnostics: StretchDiagnostics = {
    androidSpan: span,
    maxEdgeThickness: analysis.maxEdgeThickness,
    colorTolerance: analysis.colorTolerance,
    softTolerance: analysis.softTolerance,
    bodyCenter: centerStretch,
    columns: analysis.columns,
    rows: analysis.rows,
    legacy: { centerStretch, crossedDecorations },
  };

  const xPick = pickPosition(analysis.columns, span, body.x);
  const yPick = pickPosition(analysis.rows, span, body.y);
  if (xPick) diagnostics.x = xPick;
  if (yPick) diagnostics.y = yPick;

  if (!xPick || !yPick) {
    const blockers: StretchBlocker[] = [];
    if (!yPick) blockers.push(...buildBlockers("horizontal", analysis.rows, span));
    if (!xPick) blockers.push(...buildBlockers("vertical", analysis.columns, span));
    return { ok: false, blockedAxis: !xPick && !yPick ? "both" : !yPick ? "horizontal" : "vertical", blockers, diagnostics };
  }

  const colVerdicts = analysis.columns.slice(xPick.position - body.x, xPick.position - body.x + span);
  const rowVerdicts = analysis.rows.slice(yPick.position - body.y, yPick.position - body.y + span);
  const content = computeContentRect({
    body,
    width: image.width,
    height: image.height,
    masks: masks.map((m) => m.data),
    x: xPick.position,
    y: yPick.position,
    span,
    colVerdicts,
    rowVerdicts,
    opts,
  });
  diagnostics.contentRect = content ?? undefined;

  if (!content) {
    const interior = interiorBounds(body, colVerdicts, rowVerdicts, opts);
    const horizontalSmall = interior.right - interior.left < opts.minContentSize;
    const verticalSmall = interior.bottom - interior.top < opts.minContentSize;
    const blockers: StretchBlocker[] = [];
    // Horizontal axis = rows, so a text box that is too short blocks the horizontal line placement.
    if (verticalSmall || !horizontalSmall) blockers.push(contentBlocker("horizontal", yPick.position, span, opts.minContentSize));
    if (horizontalSmall) blockers.push(contentBlocker("vertical", xPick.position, span, opts.minContentSize));
    const axes = new Set(blockers.map((b) => b.axis));
    return { ok: false, blockedAxis: axes.size === 2 ? "both" : blockers[0].axis, blockers, diagnostics };
  }

  return {
    ok: true,
    stretch: { x: xPick.position, y: yPick.position },
    contentInsets: {
      top: content.y,
      left: content.x,
      right: image.width - (content.x + content.width),
      bottom: image.height - (content.y + content.height),
    },
    safeColumns: safeRanges(analysis.columns),
    safeRows: safeRanges(analysis.rows),
    grade: worstGrade([...colVerdicts, ...rowVerdicts]),
    grades: { x: worstGrade(colVerdicts), y: worstGrade(rowVerdicts) },
    diagnostics,
  };
}

function contentBlocker(axis: StretchAxis, position: number, span: number, min: number): StretchBlocker {
  return {
    axis,
    lines: axis === "horizontal" ? "rows" : "columns",
    reason: "content-too-small",
    ranges: [[position, position + span - 1]],
    message: `text box ${axis === "horizontal" ? "height" : "width"} would be below ${min}px around ${axis === "horizontal" ? "row" : "column"} ${position}`,
  };
}

function pickPosition(verdicts: LineVerdict[], span: number, first: number): Pick | null {
  const run = pickLongestRun(verdicts, span);
  if (!run) return null;
  // Middle of the longest contiguous safe run: far from the border crossings on both sides.
  const runLength = run.end - run.start + 1;
  const s = run.start + Math.floor((runLength - span) / 2);
  const e = s + span - 1;
  const clearance = Math.min(s - (run.start - 1), run.end + 1 - e);
  return { position: first + s, clearance };
}

/** Longest run of consecutive safe lines that can hold `span` lines; ties go to the run closest to the center. */
function pickLongestRun(verdicts: LineVerdict[], span: number): { start: number; end: number } | null {
  const n = verdicts.length;
  const center = (n - 1) / 2;
  let best: { start: number; end: number; dist: number } | null = null;
  let i = 0;
  while (i < n) {
    if (!verdicts[i].safe) {
      i++;
      continue;
    }
    const start = i;
    while (i < n && verdicts[i].safe) i++;
    const end = i - 1;
    const length = end - start + 1;
    if (length < span) continue;
    const dist = Math.abs((start + end) / 2 - center);
    const bestLength = best ? best.end - best.start + 1 : 0;
    if (!best || length > bestLength || (length === bestLength && dist < best.dist)) best = { start, end, dist };
  }
  return best ? { start: best.start, end: best.end } : null;
}

function worstGrade(verdicts: LineVerdict[]): SafeGrade {
  return verdicts.some((v) => v.grade === "soft") ? "soft" : "clean";
}

function safeRanges(verdicts: LineVerdict[]): Range[] {
  const ranges: Range[] = [];
  for (const v of verdicts) {
    if (!v.safe) continue;
    const lastRange = ranges[ranges.length - 1];
    if (lastRange && lastRange[1] === v.index - 1) lastRange[1] = v.index;
    else ranges.push([v.index, v.index]);
  }
  return ranges;
}

function buildBlockers(axis: StretchAxis, verdicts: LineVerdict[], span: number): StretchBlocker[] {
  const lines = axis === "horizontal" ? "rows" : "columns";
  const other = axis === "horizontal" ? "columns" : "rows";
  type Group = { reason: StretchBlocker["reason"]; decorationIndex?: number; ranges: Range[]; extent?: Range };
  const groups = new Map<string, Group>();
  for (const v of verdicts) {
    if (v.safe || !v.reason) continue;
    const key = v.reason === "decoration" ? `decoration:${v.decorationIndex}` : v.reason;
    let group = groups.get(key);
    if (!group) {
      group = { reason: v.reason, decorationIndex: v.decorationIndex, ranges: [] };
      groups.set(key, group);
    }
    const lastRange = group.ranges[group.ranges.length - 1];
    if (lastRange && lastRange[1] === v.index - 1) lastRange[1] = v.index;
    else group.ranges.push([v.index, v.index]);
    if (v.decorationExtent) {
      group.extent = group.extent
        ? [Math.min(group.extent[0], v.decorationExtent[0]), Math.max(group.extent[1], v.decorationExtent[1])]
        : [...v.decorationExtent];
    }
  }
  let list = [...groups.values()];
  if (list.some((g) => g.reason !== "corner")) list = list.filter((g) => g.reason !== "corner");

  const blockers: StretchBlocker[] = list.map((g) => {
    const rangeText = g.ranges.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(", ");
    const subject = axis === "horizontal" ? "horizontal line" : "vertical line";
    let message: string;
    if (g.reason === "decoration") {
      const extent = g.extent ? ` at ${other} ${g.extent[0]}-${g.extent[1]}` : "";
      message = `${subject} (${lines} ${rangeText}) crosses decoration ${g.decorationIndex}${extent}`;
    } else {
      message = `${subject} (${lines} ${rangeText}) is ${g.reason}`;
    }
    const blocker: StretchBlocker = { axis, lines, reason: g.reason, ranges: g.ranges, message };
    if (g.decorationIndex !== undefined) blocker.decorationIndex = g.decorationIndex;
    if (g.extent) blocker.crossExtent = g.extent;
    return blocker;
  });

  // safe lines exist but never `span` in a row
  const safe = safeRanges(verdicts);
  if (safe.length > 0 && span > 1) {
    blockers.push({
      axis,
      lines,
      reason: "span-too-narrow",
      ranges: safe,
      message: `${subjectOf(axis)}: safe ${lines} ${safe.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(", ")} are narrower than the required ${span}px span`,
    });
  }
  return blockers;
}

function subjectOf(axis: StretchAxis) {
  return axis === "horizontal" ? "horizontal line" : "vertical line";
}

function maskBounds(data: ArrayLike<number>, width: number, height: number): PixelRect | null {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        maxY = y;
      }
    }
  }
  return maxX < 0 ? null : { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

type Bounds = { left: number; top: number; right: number; bottom: number }; // right/bottom exclusive

function interiorBounds(body: PixelRect, cols: LineVerdict[], rows: LineVerdict[], opts: ResolvedOptions): Bounds {
  const pad = opts.contentPadding;
  let left = body.x;
  let right = body.x + body.width;
  let top = body.y;
  let bottom = body.y + body.height;
  for (const r of rows) {
    left = Math.max(left, (r.runStart ?? 0) + (r.edgeStart ?? 0) + pad);
    right = Math.min(right, (r.runEnd ?? 0) + 1 - (r.edgeEnd ?? 0) - pad);
  }
  for (const c of cols) {
    top = Math.max(top, (c.runStart ?? 0) + (c.edgeStart ?? 0) + pad);
    bottom = Math.min(bottom, (c.runEnd ?? 0) + 1 - (c.edgeEnd ?? 0) - pad);
  }
  return { left, top, right, bottom };
}

function computeContentRect(args: {
  body: PixelRect;
  width: number;
  height: number;
  masks: ArrayLike<number>[];
  x: number;
  y: number;
  span: number;
  colVerdicts: LineVerdict[];
  rowVerdicts: LineVerdict[];
  opts: ResolvedOptions;
}): PixelRect | null {
  const { width, height, x, y, span, opts } = args;
  const bounds = interiorBounds(args.body, args.colVerdicts, args.rowVerdicts, opts);
  if (x < bounds.left || x + span > bounds.right || y < bounds.top || y + span > bounds.bottom) return null;

  // summed-area table of the union of decoration masks
  const stride = width + 1;
  const sat = new Int32Array(stride * (height + 1));
  for (let py = 0; py < height; py++) {
    let rowSum = 0;
    for (let px = 0; px < width; px++) {
      let hit = 0;
      for (const m of args.masks) {
        if (m[(py * width + px) * 4 + 3] > 0) {
          hit = 1;
          break;
        }
      }
      rowSum += hit;
      sat[(py + 1) * stride + px + 1] = sat[py * stride + px + 1] + rowSum;
    }
  }
  const free = (l: number, t: number, r: number, b: number) =>
    sat[b * stride + r] - sat[t * stride + r] - sat[b * stride + l] + sat[t * stride + l] === 0;

  type R = { l: number; t: number; r: number; b: number };
  const start: R = { l: x, t: y, r: x + span, b: y + span };
  const grow = (rect: R, side: "l" | "r" | "t" | "b"): boolean => {
    if (side === "l") {
      if (rect.l - 1 < bounds.left || !free(rect.l - 1, rect.t, rect.l, rect.b)) return false;
      rect.l--;
    } else if (side === "r") {
      if (rect.r + 1 > bounds.right || !free(rect.r, rect.t, rect.r + 1, rect.b)) return false;
      rect.r++;
    } else if (side === "t") {
      if (rect.t - 1 < bounds.top || !free(rect.l, rect.t - 1, rect.r, rect.t)) return false;
      rect.t--;
    } else {
      if (rect.b + 1 > bounds.bottom || !free(rect.l, rect.b, rect.r, rect.b + 1)) return false;
      rect.b++;
    }
    return true;
  };
  const exhaust = (rect: R, sides: ("l" | "r" | "t" | "b")[]) => {
    for (const s of sides) while (grow(rect, s));
  };

  const candidates: R[] = [];
  {
    const rect = { ...start };
    let progressed = true;
    while (progressed) {
      progressed = false;
      for (const s of ["l", "r", "t", "b"] as const) if (grow(rect, s)) progressed = true;
    }
    candidates.push(rect);
  }
  {
    const rect = { ...start };
    exhaust(rect, ["l", "r"]);
    exhaust(rect, ["t", "b"]);
    candidates.push(rect);
  }
  {
    const rect = { ...start };
    exhaust(rect, ["t", "b"]);
    exhaust(rect, ["l", "r"]);
    candidates.push(rect);
  }

  let best: R | null = null;
  let bestArea = -1;
  for (const c of candidates) {
    const w = c.r - c.l;
    const h = c.b - c.t;
    if (w < opts.minContentSize || h < opts.minContentSize) continue;
    if (w * h > bestArea) {
      best = c;
      bestArea = w * h;
    }
  }
  return best ? { x: best.l, y: best.t, width: best.r - best.l, height: best.b - best.t } : null;
}
