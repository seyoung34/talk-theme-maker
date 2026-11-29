import type { BubbleGeometry } from "../types";

/** Raw RGBA pixels, row-major, 4 bytes per pixel. */
export type RgbaImage = {
  width: number;
  height: number;
  data: Uint8ClampedArray | Uint8Array;
};

export type PixelRect = { x: number; y: number; width: number; height: number };

/** Inclusive `[start, end]` index range. */
export type Range = [number, number];

export type StretchSolveOptions = {
  /** Max px of border/antialias skipped at each end of a line run. Default: 12% of the body shorter side, min 2. */
  maxEdgeThickness?: number;
  /** Max per-channel difference to the neighbour lines graded `clean` (also the border-detection tolerance). Default 6. */
  colorTolerance?: number;
  /** Max per-channel difference to the neighbour lines graded `soft` (safe, warning). Default 12. */
  softTolerance?: number;
  /** Opaque run must cover at least this share of the body extent, else the line hits a rounded corner. Default 0.9. */
  minRunRatio?: number;
  /** Padding between detected border and the text box, in px. Default 6. */
  contentPadding?: number;
  /** Minimum text box width and height (talktheme minimum). Default 24. */
  minContentSize?: number;
  /**
   * A row may cross decoration (a character standing beside the body) when it is the same as the rows around it, so stretching it
   * only lengthens what is already uniform there (straight legs, a flat shirt). Columns stay strict. Default false.
   */
  allowDecorationRows?: boolean;
};

export type SolveStretchInput = {
  image: RgbaImage;
  /** Body rectangle in image pixels. */
  body: PixelRect;
  /** One mask per decoration, same size as `image`; alpha > 0 marks a decoration pixel. */
  decorationMasks?: RgbaImage[];
  /** Number of adjacent lines that must be safe. Android 9-patch marker span is 2 (default), iOS is 1. */
  androidSpan?: number;
  options?: StretchSolveOptions;
};

/** `clean` and `soft` lines are safe; `textured` lines are not. */
export type StretchGrade = "clean" | "soft" | "textured";

export type LineReason = "decoration" | "non-contiguous" | "non-uniform" | "corner" | "transparent";

/** Verdict for one pixel column (`index` = x) or row (`index` = y). */
export type LineVerdict = {
  index: number;
  safe: boolean;
  reason?: LineReason;
  /** Neighbour-line comparison grade (set once the line passed the geometric checks). */
  grade?: StretchGrade;
  /** Largest per-channel difference to the lines at +-1..3 over the compared span. */
  maxNeighbourDiff?: number;
  /** Lowest-index decoration touching this line (reason "decoration"). */
  decorationIndex?: number;
  /** Extent along the line where decorations touch it, as `[min, max]` pixel indices. */
  decorationExtent?: Range;
  /** Opaque run along the line (inclusive), when one exists. */
  runStart?: number;
  runEnd?: number;
  /** Border/antialias pixels skipped at each end of the run before the flat interior (safe lines only). */
  edgeStart?: number;
  edgeEnd?: number;
};

export type StretchLineAnalysis = {
  /** Verdicts for body columns, `index` is absolute x. */
  columns: LineVerdict[];
  /** Verdicts for body rows, `index` is absolute y. */
  rows: LineVerdict[];
  maxEdgeThickness: number;
  colorTolerance: number;
  softTolerance: number;
};

/**
 * Axis naming follows design doc 5.3: a "horizontal" blocker means no horizontal stretch LINE (a row, y)
 * can be placed; "vertical" means no vertical line (a column, x). `lines` repeats this unambiguously.
 */
export type StretchAxis = "horizontal" | "vertical";

export type StretchBlocker = {
  axis: StretchAxis;
  lines: "rows" | "columns";
  reason: LineReason | "span-too-narrow" | "content-too-small";
  /** Blocked line indices (rows for horizontal, columns for vertical), merged into inclusive ranges. */
  ranges: Range[];
  decorationIndex?: number;
  /** For decoration blockers: where along the OTHER dimension the decoration touches these lines. */
  crossExtent?: Range;
  message: string;
};

export type StretchDiagnostics = {
  androidSpan: number;
  maxEdgeThickness: number;
  colorTolerance: number;
  softTolerance: number;
  bodyCenter: { x: number; y: number };
  columns: LineVerdict[];
  rows: LineVerdict[];
  /** Chosen position per axis (when found): start index and clearance to nearest unsafe line / body bound. */
  x?: { position: number; clearance: number };
  y?: { position: number; clearance: number };
  /** Talktheme rectangle-based check for comparison, using the body-center stretch point. */
  legacy: { centerStretch: { x: number; y: number }; crossedDecorations: number[] };
  /** Text box chosen, when computed. Absolute pixel rect. */
  contentRect?: PixelRect;
};

export type SafeGrade = Exclude<StretchGrade, "textured">;

export type StretchSolveOk = {
  ok: true;
  stretch: { x: number; y: number };
  contentInsets: { top: number; right: number; bottom: number; left: number };
  safeColumns: Range[];
  safeRows: Range[];
  /** Worst grade of the chosen lines: `soft` is a tolerated seam risk the caller may show as a warning. */
  grade: SafeGrade;
  /** Grade of the chosen line per axis. */
  grades: { x: SafeGrade; y: SafeGrade };
  diagnostics: StretchDiagnostics;
};

export type StretchSolveBlocked = {
  ok: false;
  blockedAxis: StretchAxis | "both";
  blockers: StretchBlocker[];
  diagnostics: StretchDiagnostics;
};

export type StretchSolveResult = StretchSolveOk | StretchSolveBlocked;

export type { BubbleGeometry };
