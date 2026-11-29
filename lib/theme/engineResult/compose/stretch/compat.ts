import { crossesBubbleStretch } from "@/lib/theme/bubbleBuilder";
import type { BubbleGeometry, PixelRect, StretchSolveOk } from "./types";

/**
 * talktheme `crossesBubbleStretch` (rectangle-based): true when the rect straddles the stretch point on either
 * axis. Delegates to the exported talktheme function so the legacy verdict is never reimplemented.
 */
export function rectCrossesStretch(rect: PixelRect, stretch: { x: number; y: number }): boolean {
  return crossesBubbleStretch(rect, stretch);
}

/** Contract geometry (`stretch` + `contentInsets`) for a successful solve. */
export function toBubbleGeometry(result: StretchSolveOk): BubbleGeometry {
  return {
    stretch: { x: result.stretch.x, y: result.stretch.y },
    contentInsets: { ...result.contentInsets },
  };
}
