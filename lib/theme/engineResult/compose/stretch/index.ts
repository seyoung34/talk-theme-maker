export {
  BORDER_EXCLUSION_MARGIN,
  CLEAN_MAX_DIFF,
  NEIGHBOUR_RADIUS,
  SOFT_MAX_DIFF,
  analyzeStretchLines,
} from "./analyze";
export { solveStretch } from "./solve";
export { rectCrossesStretch, toBubbleGeometry } from "./compat";
export type {
  LineReason,
  LineVerdict,
  PixelRect,
  Range,
  RgbaImage,
  SolveStretchInput,
  StretchAxis,
  StretchBlocker,
  SafeGrade,
  StretchDiagnostics,
  StretchGrade,
  StretchLineAnalysis,
  StretchSolveBlocked,
  StretchSolveOk,
  StretchSolveOptions,
  StretchSolveResult,
} from "./types";
