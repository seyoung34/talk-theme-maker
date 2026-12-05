// Spring steps for the `motion` library. The single place that defines spring numbers;
// call sites pick a step by name. Values follow factory-v2 app/motion.ts (docs/design-provenance.md).
// `mass` is left at the default (1), except drawer. CSS press uses quick easing
// with --tt-press-scale and the durations in tool-ui.css; sampled CSS mappings
// and their source parameters are recorded alongside the curves in tokens.css.
const pressSpring = { type: "spring", stiffness: 520, damping: 18 } as const;
export const spring = {
  /** Icons, pills, small controls. Fast, clearly bouncy. */
  quick: pressSpring,
  /** CSS tt-press return curve; see --tt-ease-quick in tokens.css. */
  press: pressSpring,
  /** Indicators and highlights that travel. Fast, little overshoot. */
  snappy: { type: "spring", stiffness: 640, damping: 32 },
  /** Windows, toasts, popovers. */
  panel: { type: "spring", stiffness: 440, damping: 26 },
  /** Large surfaces: screen change, drawer width, layout shifts. Calm. */
  settle: { type: "spring", stiffness: 340, damping: 32 },
  /** Cards and empty states arriving: soft, visible overshoot. */
  bounce: { type: "spring", stiffness: 300, damping: 22 },
  /** Editor drawer width; CSS inner surface uses --tt-ease-panel separately. */
  drawer: { type: "spring", stiffness: 380, damping: 34, mass: 0.9 },
  /** Reduced-motion settings: a short fade instead of travel. */
  reduced: { duration: 0.1 },
  /** Reduced-motion where the old code already used an effectively instant change. */
  instant: { duration: 0.01 },
  /** No animation for reduced motion or direct manipulation. */
  immediate: { duration: 0 },
} as const;

const segmented = { type: "spring", stiffness: 500, damping: 38 } as const;
const calm = { type: "spring", stiffness: 340, damping: 32 } as const;
export const selectionPresets = {
  segmented: { lead: segmented, trail: segmented },
  calm: { lead: calm, trail: calm },
  tab: { lead: { type: "spring", stiffness: 620, damping: 40 }, trail: { type: "spring", stiffness: 170, damping: 19 } },
} as const;

/**
 * Reduced-motion preference for JS-driven motion. The global CSS rule in app/tool-ui.css only
 * covers CSS animations and transitions, so anything that animates from script (smooth scrolling,
 * and later the `motion` library via `reducedMotion="user"`) asks here. Safe to call during SSR.
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** `behavior` for scrollTo / scrollIntoView: instant when the user asked for reduced motion. */
export function scrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? "auto" : "smooth";
}
