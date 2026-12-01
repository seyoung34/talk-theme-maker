"use client";

import { useLayoutEffect, useRef } from "react";
import { prefersReducedMotion, spring } from "@/lib/motion";

type Edge = "left" | "right" | "top" | "bottom";
const edges: Edge[] = ["left", "right", "top", "bottom"];

// Sample the same mass-1 spring steps into WAAPI's linear() easing. The lead
// settles quickly while the lower-stiffness trailing edge keeps stretching.
function springEasing(stiffness: number, damping: number, duration: number) {
  const halfDamping = damping / 2;
  const frequency = Math.sqrt(stiffness - halfDamping ** 2);
  const samples = Array.from({ length: 25 }, (_, index) => {
    if (index === 24) return 1;
    const t = (index / 24) * duration / 1000;
    return Number((1 - Math.exp(-halfDamping * t) * (Math.cos(frequency * t) + halfDamping / frequency * Math.sin(frequency * t))).toFixed(4));
  });
  return `linear(${samples.join(", ")})`;
}

const lead = { duration: 500, easing: springEasing(spring.dockLead.stiffness, spring.dockLead.damping, 500) };
const trail = { duration: 850, easing: springEasing(spring.dockTrail.stiffness, spring.dockTrail.damping, 850) };

/** Parent is positioned; its active direct child has data-indicator-active. */
export function SelectionIndicator({ activeKey, className = "" }: { activeKey: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const initialized = useRef(false);

  useLayoutEffect(() => {
    const indicator = ref.current;
    const parent = indicator?.parentElement;
    const target = parent?.querySelector<HTMLElement>(":scope > [data-indicator-active]");
    if (!indicator || !parent || !target) return;
    let animations: Animation[] = [];

    // Freeze the visible box before cancellation, including an interrupted move.
    const stop = () => {
      if (!animations.length) return;
      const current = getComputedStyle(indicator);
      const values = Object.fromEntries(edges.map((edge) => [edge, current[edge]]));
      const opacity = current.opacity;
      animations.forEach((animation) => animation.cancel());
      animations = [];
      Object.assign(indicator.style, values, { opacity });
    };

    const update = (animateMove: boolean) => {
      stop();
      const p = parent.getBoundingClientRect();
      const t = target.getBoundingClientRect();
      const next = { left: t.left - p.left + parent.scrollLeft - parent.clientLeft, right: p.right - t.right - parent.scrollLeft - parent.clientLeft, top: t.top - p.top + parent.scrollTop - parent.clientTop, bottom: p.bottom - t.bottom - parent.scrollTop - parent.clientTop };
      const previous = Object.fromEntries(edges.map((edge) => [edge, parseFloat(indicator.style[edge]) || 0])) as Record<Edge, number>;
      const shouldAnimate = initialized.current && animateMove && typeof indicator.animate === "function";
      const reduced = prefersReducedMotion();
      for (const edge of edges) indicator.style[edge] = `${next[edge]}px`;
      indicator.style.opacity = "1";
      if (shouldAnimate && reduced) {
        animations.push(indicator.animate([{ opacity: 0 }, { opacity: 1 }], { duration: spring.reduced.duration * 1000 }));
      } else if (shouldAnimate) {
        const movingRight = next.left > previous.left;
        const movingDown = next.top > previous.top;
        for (const edge of edges) {
          if (previous[edge] === next[edge]) continue;
          const isLead = edge === "left" ? movingRight : edge === "right" ? !movingRight : edge === "top" ? movingDown : !movingDown;
          try {
            animations.push(indicator.animate([{ [edge]: `${previous[edge]}px` }, { [edge]: `${next[edge]}px` }], isLead ? lead : trail));
          } catch {
            // Browsers without linear() still show the selected state immediately.
          }
        }
      }
      initialized.current = true;
      parent.dataset.indicatorReady = "";
    };
    update(true);
    let firstObservation = true;
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => {
      if (firstObservation) { firstObservation = false; return; }
      update(false);
    });
    observer?.observe(parent);
    observer?.observe(target);
    return () => { observer?.disconnect(); stop(); };
  }, [activeKey]);

  return <span ref={ref} aria-hidden="true" className={`pointer-events-none absolute ${className}`} style={{ opacity: 0 }} />;
}
