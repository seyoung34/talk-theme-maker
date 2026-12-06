import type { BubbleGeometry } from "./types";

/** Deterministic bounds checks for artwork coordinates (9-patch border excluded). */
export function validateBubbleGeometry(geometry: BubbleGeometry, width: number, height: number): string[] {
  const errors: string[] = [];
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 2 || height < 2) return ["Canvas must be at least 2 by 2 pixels."];
  const { stretch, contentInsets: i } = geometry;
  if (![stretch.x, stretch.y, i.top, i.right, i.bottom, i.left].every((n) => Number.isInteger(n) && n >= 0)) errors.push("Geometry values must be non-negative integers.");
  if (stretch.x + 1 >= width || stretch.y + 1 >= height) errors.push("Stretch point must leave room for a two-pixel Android marker.");
  if (i.left + i.right >= width || i.top + i.bottom >= height) errors.push("Content insets must leave a positive area.");
  if (stretch.x < i.left || stretch.x >= width - i.right || stretch.y < i.top || stretch.y >= height - i.bottom) errors.push("Content area must contain the stretch point.");
  return errors;
}
