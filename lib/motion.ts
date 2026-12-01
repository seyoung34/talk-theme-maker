// Spring steps for the `motion` library. The single place that defines spring numbers;
// call sites pick a step by name. Values follow factory-v2 app/motion.ts (docs/design-provenance.md).
// `mass` is left at the default (1).
export const spring = {
  /** Icons, pills, small controls. Fast, clearly bouncy. */
  quick: { type: "spring", stiffness: 520, damping: 18 },
  /** Indicators and highlights that travel. Fast, little overshoot. */
  snappy: { type: "spring", stiffness: 640, damping: 32 },
  /** Windows, toasts, popovers. */
  panel: { type: "spring", stiffness: 440, damping: 26 },
  /** Large surfaces: screen change, drawer width, layout shifts. Calm. */
  settle: { type: "spring", stiffness: 340, damping: 32 },
  /** Cards and empty states arriving: soft, visible overshoot. */
  bounce: { type: "spring", stiffness: 300, damping: 22 },
  /** Rubber dock: the leading edge moves fast, the trailing edge lags so the indicator stretches. */
  dockLead: { type: "spring", stiffness: 600, damping: 36 },
  dockTrail: { type: "spring", stiffness: 140, damping: 15 },
  /** Reduced-motion settings: a short fade instead of travel. */
  reduced: { duration: 0.1 },
  /** Reduced-motion where the old code already used an effectively instant change. */
  instant: { duration: 0.01 },
} as const;
