import { describe, expect, it } from "vitest";
import { isBubbleGeometry } from "../types";
import { crossesBubbleStretch } from "@/lib/theme/bubbleBuilder";
import {
  BORDER_EXCLUSION_MARGIN,
  CLEAN_MAX_DIFF,
  NEIGHBOUR_RADIUS,
  SOFT_MAX_DIFF,
  analyzeStretchLines,
  rectCrossesStretch,
  solveStretch,
  toBubbleGeometry,
} from "./index";
import type { Color } from "./testImages";
import type { LineVerdict, PixelRect, RgbaImage, StretchSolveOk } from "./index";
import {
  BODY_BORDER,
  STD,
  createImage,
  drawDecoration,
  drawEllipse,
  drawRect,
  drawRoundedRect,
  standardBubble,
} from "./testImages";

function expectOk(result: ReturnType<typeof solveStretch>): StretchSolveOk {
  if (!result.ok) throw new Error(`expected ok, got blocked: ${JSON.stringify(result.blockers)}`);
  return result;
}

function bounds(mask: RgbaImage): PixelRect {
  let minX = mask.width;
  let minY = mask.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < mask.height; y++) {
    for (let x = 0; x < mask.width; x++) {
      if (mask.data[(y * mask.width + x) * 4 + 3] > 0) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
    }
  }
  return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

function maskTouches(mask: RgbaImage, axis: "column" | "row", start: number, span: number) {
  for (let i = start; i < start + span; i++) {
    const length = axis === "column" ? mask.height : mask.width;
    for (let k = 0; k < length; k++) {
      const x = axis === "column" ? i : k;
      const y = axis === "column" ? k : i;
      if (mask.data[(y * mask.width + x) * 4 + 3] > 0) return true;
    }
  }
  return false;
}

describe("solveStretch", () => {
  it("solves a plain rounded body near the center", () => {
    const image = standardBubble();
    const result = expectOk(solveStretch({ image, body: STD.body }));
    const cx = STD.body.x + STD.body.width / 2;
    const cy = STD.body.y + STD.body.height / 2;
    expect(Math.abs(result.stretch.x - cx)).toBeLessThanOrEqual(3);
    expect(Math.abs(result.stretch.y - cy)).toBeLessThanOrEqual(3);
    const span = (ranges: [number, number][]) => Math.max(...ranges.map(([a, b]) => b - a + 1));
    expect(span(result.safeColumns)).toBeGreaterThanOrEqual(2);
    expect(span(result.safeRows)).toBeGreaterThanOrEqual(2);
    const { top, right, bottom, left } = result.contentInsets;
    expect(left).toBeGreaterThanOrEqual(STD.body.x + 2);
    expect(top).toBeGreaterThanOrEqual(STD.body.y + 2);
    expect(image.width - left - right).toBeGreaterThanOrEqual(24);
    expect(image.height - top - bottom).toBeGreaterThanOrEqual(24);
    expect(left).toBeLessThanOrEqual(result.stretch.x);
    expect(image.width - right).toBeGreaterThan(result.stretch.x + 1);
    expect(top).toBeLessThanOrEqual(result.stretch.y);
    expect(image.height - bottom).toBeGreaterThan(result.stretch.y + 1);
    expect(isBubbleGeometry(toBubbleGeometry(result))).toBe(true);
  });

  it("moves the stretch point away from a head overlapping the top-left", () => {
    const image = standardBubble();
    const head = drawDecoration(image, (img, c) => drawEllipse(img, 50, 40, 45, 30, c));
    const result = expectOk(solveStretch({ image, body: STD.body, decorationMasks: [head] }));

    const center = { x: STD.body.x + 70, y: STD.body.y + 45 };
    // The app only looks at the bounding rectangle with the center point: it reports a crossing.
    expect(crossesBubbleStretch(bounds(head), center)).toBe(true);
    expect(result.diagnostics.legacy.crossedDecorations).toEqual([0]);
    // The solver's point is clear of the head on both axes.
    expect(result.stretch.x).toBeGreaterThan(95);
    expect(result.stretch.y).toBeGreaterThan(70);
    expect(rectCrossesStretch(bounds(head), result.stretch)).toBe(false);
    expect(maskTouches(head, "column", result.stretch.x, 2)).toBe(false);
    expect(maskTouches(head, "row", result.stretch.y, 2)).toBe(false);
    // The text box contains the stretch point and misses the head.
    const rect = result.diagnostics.contentRect!;
    expect(rect.x).toBeLessThanOrEqual(result.stretch.x);
    expect(rect.y).toBeLessThanOrEqual(result.stretch.y);
    expect(rect.x + rect.width).toBeGreaterThan(result.stretch.x + 1);
    expect(rect.y + rect.height).toBeGreaterThan(result.stretch.y + 1);
    for (let y = rect.y; y < rect.y + rect.height; y++) {
      for (let x = rect.x; x < rect.x + rect.width; x++) {
        expect(head.data[(y * head.width + x) * 4 + 3]).toBe(0);
      }
    }
  });

  it("lets the mask beat the bounding rectangle in a hug layout", () => {
    const image = standardBubble();
    const dots = drawDecoration(image, (img, c) => {
      drawEllipse(img, 45, 45, 5, 5, c);
      drawEllipse(img, 125, 95, 5, 5, c);
    });
    const box = bounds(dots);
    const center = { x: STD.body.x + 70, y: STD.body.y + 45 };
    expect(crossesBubbleStretch(box, center)).toBe(true);

    const result = expectOk(solveStretch({ image, body: STD.body, decorationMasks: [dots] }));
    expect(maskTouches(dots, "column", result.stretch.x, 2)).toBe(false);
    expect(maskTouches(dots, "row", result.stretch.y, 2)).toBe(false);
    // The bounding rectangle still straddles the chosen point; pixels do not.
    expect(rectCrossesStretch(box, result.stretch)).toBe(true);
    expect(result.diagnostics.x!.clearance).toBeGreaterThan(20);
  });

  it("blocks vertical lines when a ribbon crosses the whole body width", () => {
    const image = standardBubble();
    const ribbon = drawDecoration(image, (img, c) => drawRect(img, 0, 60, STD.width, 16, c));
    const result = solveStretch({ image, body: STD.body, decorationMasks: [ribbon] });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    // Every column crosses the ribbon (no vertical line fits); rows outside the ribbon are still fine.
    expect(result.blockedAxis).toBe("vertical");
    const blocker = result.blockers.find((b) => b.reason === "decoration")!;
    expect(blocker).toMatchObject({ axis: "vertical", lines: "columns", decorationIndex: 0 });
    expect(blocker.ranges).toEqual([[STD.body.x, STD.body.x + STD.body.width - 1]]);
    expect(blocker.crossExtent).toEqual([60, 75]);
    expect(blocker.message).toContain("decoration 0");
    expect(blocker.message).toContain("rows 60-75");
    expect(result.diagnostics.y).toBeDefined();
  });

  it("blocks the horizontal axis when a bar crosses the whole body height", () => {
    const image = standardBubble();
    const bar = drawDecoration(image, (img, c) => drawRect(img, 90, 0, 16, STD.height, c));
    const second = createImage(STD.width, STD.height);
    const result = solveStretch({ image, body: STD.body, decorationMasks: [second, bar] });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.blockedAxis).toBe("horizontal");
    const blocker = result.blockers.find((b) => b.reason === "decoration")!;
    expect(blocker).toMatchObject({ axis: "horizontal", lines: "rows", decorationIndex: 1 });
    expect(blocker.crossExtent).toEqual([90, 105]);
  });

  it("blocks a striped body as textured on both axes", () => {
    const image = createImage(STD.width, STD.height);
    drawRoundedRect(image, {
      ...STD.body,
      radius: 24,
      border: 2,
      borderColor: BODY_BORDER,
      fill: (x, y) => ((x + y) % 8 < 4 ? [100, 140, 200] : [140, 140, 200]),
    });
    const result = solveStretch({ image, body: STD.body });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.blockedAxis).toBe("both");
    expect(result.blockers.map((b) => b.reason)).toEqual(["non-uniform", "non-uniform"]);
    const lines = analyzeStretchLines({ image, body: STD.body });
    expect(lines.columns.some((v) => v.reason === "non-uniform")).toBe(true);
  });

  it("needs a 2px safe span on Android but accepts 1px on iOS", () => {
    const image = standardBubble();
    const gap = 90;
    const left = drawDecoration(image, (img, c) => drawRect(img, 0, 5, gap, 10, c));
    const right = drawDecoration(image, (img, c) => drawRect(img, gap + 1, 5, STD.width - gap - 1, 10, c));
    const masks = [left, right];

    const android = solveStretch({ image, body: STD.body, decorationMasks: masks });
    expect(android.ok).toBe(false);
    if (android.ok) return;
    expect(android.blockedAxis).toBe("vertical");
    const narrow = android.blockers.find((b) => b.reason === "span-too-narrow")!;
    expect(narrow.ranges).toEqual([[gap, gap]]);

    const ios = expectOk(solveStretch({ image, body: STD.body, decorationMasks: masks, androidSpan: 1 }));
    expect(ios.stretch.x).toBe(gap);
  });

  it("reports content-too-small when the body leaves no room for text", () => {
    const image = createImage(56, 80);
    const body = { x: 10, y: 10, width: 36, height: 60 };
    drawRoundedRect(image, { ...body, radius: 8, border: 2, borderColor: BODY_BORDER, fill: [250, 224, 120] });
    const result = solveStretch({ image, body });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.blockers[0].reason).toBe("content-too-small");
    expect(result.blockedAxis).toBe("vertical");
  });

  it("rejects a mask whose size differs from the image", () => {
    const image = standardBubble();
    expect(() => solveStretch({ image, body: STD.body, decorationMasks: [createImage(10, 10)] })).toThrow();
  });

  it("solves a 300x300 image quickly (under 250 ms even on a loaded machine)", () => {
    const image = createImage(300, 300);
    const body = { x: 10, y: 10, width: 280, height: 280 };
    drawRoundedRect(image, { ...body, radius: 40, border: 3, borderColor: BODY_BORDER, fill: [200, 220, 255] });
    const mask = drawDecoration(image, (img, c) => drawEllipse(img, 60, 50, 50, 40, c));
    solveStretch({ image, body, decorationMasks: [mask] }); // warm-up
    const start = performance.now();
    const result = solveStretch({ image, body, decorationMasks: [mask] });
    const elapsed = performance.now() - start;
    expect(result.ok).toBe(true);
    expect(elapsed).toBeLessThan(250);
  });
});

type Fill = (x: number, y: number) => Color;

function bubbleWith(fill: Fill): RgbaImage {
  const image = createImage(STD.width, STD.height);
  drawRoundedRect(image, { ...STD.body, radius: 24, border: 2, borderColor: BODY_BORDER, fill });
  return image;
}

function middleColumn(image: RgbaImage): LineVerdict {
  const lines = analyzeStretchLines({ image, body: STD.body });
  return lines.columns[Math.floor(lines.columns.length / 2)];
}

function middleRow(image: RgbaImage): LineVerdict {
  const lines = analyzeStretchLines({ image, body: STD.body });
  return lines.rows[Math.floor(lines.rows.length / 2)];
}

/** Deterministic pseudo noise in [-amplitude, amplitude]. */
function noise(x: number, y: number, amplitude: number): number {
  const h = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  const unit = h - Math.floor(h);
  return Math.round((unit * 2 - 1) * amplitude);
}

describe("neighbour-line grading", () => {
  it("exposes the thresholds as named constants", () => {
    expect(CLEAN_MAX_DIFF).toBe(6);
    expect(SOFT_MAX_DIFF).toBe(12);
    expect(NEIGHBOUR_RADIUS).toBe(3);
    expect(BORDER_EXCLUSION_MARGIN).toBe(2);
  });

  it("grades +-2 level export noise as clean", () => {
    const image = bubbleWith((x, y) => [251 + noise(x, y, 2), 251 + noise(y, x, 2), 251 + noise(x + 7, y, 2)]);
    expect(middleColumn(image)).toMatchObject({ safe: true, grade: "clean" });
    expect(middleRow(image)).toMatchObject({ safe: true, grade: "clean" });
  });

  it("grades a gradient along the line as clean when the neighbours are identical", () => {
    const vertical = bubbleWith((_x, y) => [100 + y, 140, 200]);
    expect(middleColumn(vertical)).toMatchObject({ safe: true, grade: "clean", maxNeighbourDiff: 0 });
    const horizontal = bubbleWith((x) => [100 + x, 140, 200]);
    expect(middleRow(horizontal)).toMatchObject({ safe: true, grade: "clean", maxNeighbourDiff: 0 });
  });

  it("grades a difference of 7-12 levels as soft and keeps it safe", () => {
    // One step of 9 levels at x=90: column 91 sees it within 3px.
    const image = bubbleWith((x) => (x >= 90 ? [209, 200, 200] : [200, 200, 200]));
    const column = analyzeStretchLines({ image, body: STD.body }).columns.find((v) => v.index === 91)!;
    expect(column).toMatchObject({ safe: true, grade: "soft", maxNeighbourDiff: 9 });
    const solved = expectOk(solveStretch({ image, body: STD.body, androidSpan: 1 }));
    expect(solved.grades.x === "soft" || solved.grades.x === "clean").toBe(true);
  });

  it("reports soft in the solver result when only soft lines exist", () => {
    // Soft seam everywhere along x: 6px bands that differ by 9 levels, so every column sees a band edge within 3px.
    const image = bubbleWith((x) => (x % 12 < 6 ? [200, 200, 200] : [209, 200, 200]));
    const solved = expectOk(solveStretch({ image, body: STD.body, androidSpan: 1 }));
    expect(solved.grades.x).toBe("soft");
    expect(solved.grade).toBe("soft");
  });

  it("grades a larger step as textured", () => {
    const image = bubbleWith((x) => (x >= 90 ? [230, 200, 200] : [200, 200, 200]));
    const column = analyzeStretchLines({ image, body: STD.body }).columns.find((v) => v.index === 91)!;
    expect(column).toMatchObject({ safe: false, grade: "textured", reason: "non-uniform" });
  });

  it("grades vertical stripes as textured", () => {
    const image = bubbleWith((x) => (x % 6 < 3 ? [200, 200, 200] : [240, 240, 240]));
    const column = middleColumn(image);
    expect(column.safe).toBe(false);
    expect(column.grade).toBe("textured");
  });

  it("grades a low-contrast periodic texture as textured even within the soft range", () => {
    const image = bubbleWith((x, y) => ((x + y) % 2 === 0 ? [200, 200, 200] : [208, 208, 208]));
    const column = middleColumn(image);
    expect(column.safe).toBe(false);
    expect(column.grade).toBe("textured");
  });

  it("excludes the border crossings from the comparison", () => {
    // A bright notch right below the top border would differ from the neighbours; it sits inside the excluded band.
    const image = bubbleWith((x, y) => (x === 90 && y === STD.body.y + 3 ? [255, 0, 0] : [200, 200, 200]));
    expect(middleColumn(image)).toMatchObject({ safe: true, grade: "clean" });
    // The same notch well inside the body is caught.
    const inside = bubbleWith((x, y) => (x === 90 && y === STD.body.y + 20 ? [255, 0, 0] : [200, 200, 200]));
    const column = analyzeStretchLines({ image: inside, body: STD.body }).columns.find((v) => v.index === 90)!;
    expect(column.safe).toBe(false);
  });

  it("still forbids lines that cross a decoration mask", () => {
    const image = standardBubble();
    const mask = drawDecoration(image, (img, c) => drawRect(img, 60, 5, 20, 10, c));
    const lines = analyzeStretchLines({ image, body: STD.body, decorationMasks: [mask] });
    expect(lines.columns.find((v) => v.index === 70)).toMatchObject({ safe: false, reason: "decoration" });
    expect(lines.columns.find((v) => v.index === 100)).toMatchObject({ safe: true, grade: "clean" });
  });

  it("places the stretch point in the middle of the longest safe run", () => {
    const image = standardBubble();
    // Two decorations leave a short safe run [20..49] and a long one [80..159]; the long run wins and gets its middle.
    const left = drawDecoration(image, (img, c) => drawRect(img, 50, 5, 30, 10, c));
    const solved = expectOk(solveStretch({ image, body: STD.body, decorationMasks: [left], androidSpan: 1 }));
    const run = solved.safeColumns.reduce((best, r) => (r[1] - r[0] > best[1] - best[0] ? r : best));
    expect(run[0]).toBeGreaterThanOrEqual(80);
    expect(solved.stretch.x).toBe(run[0] + Math.floor((run[1] - run[0]) / 2));
  });
});

describe("rows through a character beside the body (allowDecorationRows)", () => {
  // A tall figure to the left of the body, separated by a gap, running the whole height of the image: every row crosses it.
  function bubbleWithStander() {
    const art = standardBubble();
    const mask = drawDecoration(art, (img, color) => drawRect(img, 2, 0, 12, art.height, color));
    return { art, mask };
  }
  it("blocks every row by default, because each row crosses the figure", () => {
    const { art, mask } = bubbleWithStander();
    const result = solveStretch({ image: art, body: STD.body, decorationMasks: [mask], androidSpan: 3 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.blockers.some(b => b.axis === "horizontal" && b.reason === "decoration")).toBe(true);
  });
  it("accepts a row that crosses the figure when the option is on, judging the body only, and keeps columns strict", () => {
    const { art, mask } = bubbleWithStander();
    const result = expectOk(solveStretch({ image: art, body: STD.body, decorationMasks: [mask], androidSpan: 3, options: { allowDecorationRows: true } }));
    expect(result.stretch.y).toBeGreaterThanOrEqual(STD.body.y);
    expect(result.stretch.y + 3).toBeLessThanOrEqual(STD.body.y + STD.body.height);
    // a figure ABOVE the body crossing the columns still blocks them
    const art2 = standardBubble();
    const mask2 = drawDecoration(art2, (img, color) => drawRect(img, STD.body.x, 0, STD.body.width, 20, color));
    const columns = solveStretch({ image: art2, body: STD.body, decorationMasks: [mask2], androidSpan: 3, options: { allowDecorationRows: true } });
    expect(columns.ok).toBe(false);
    if (!columns.ok) expect(columns.blockers.some(b => b.axis === "vertical" && b.reason === "decoration")).toBe(true);
  });
  it("still rejects a body whose own row is not uniform even with the option on", () => {
    const art = standardBubble();
    // horizontal stripes inside the body: every row differs from its neighbours
    for (let y = STD.body.y + 4; y < STD.body.y + STD.body.height - 4; y++) drawRect(art, STD.body.x + 4, y, STD.body.width - 8, 1, y % 2 ? [200, 60, 60] : [60, 60, 200]);
    const mask = drawDecoration(art, (img, color) => drawRect(img, 2, 0, 12, art.height, color));
    const result = solveStretch({ image: art, body: STD.body, decorationMasks: [mask], androidSpan: 3, options: { allowDecorationRows: true } });
    expect(result.ok).toBe(false);
  });
});
