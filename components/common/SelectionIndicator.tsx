"use client";

import { animate, motion, useMotionValue } from "motion/react";
import { useLayoutEffect, useRef } from "react";
import { prefersReducedMotion, spring } from "@/lib/motion";

/** Parent is positioned; its active direct child has data-indicator-active. */
export function SelectionIndicator({ activeKey, className = "" }: { activeKey: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const left = useMotionValue(0);
  const right = useMotionValue(0);
  const top = useMotionValue(0);
  const bottom = useMotionValue(0);
  const opacity = useMotionValue(0);
  const initialized = useRef(false);

  useLayoutEffect(() => {
    const parent = ref.current?.parentElement;
    const target = parent?.querySelector<HTMLElement>(":scope > [data-indicator-active]");
    if (!parent || !target) return;
    let controls: Array<{ stop: () => void }> = [];
    const update = (animateMove: boolean) => {
      controls.forEach((control) => control.stop());
      const p = parent.getBoundingClientRect();
      const t = target.getBoundingClientRect();
      const next = { left: t.left - p.left + parent.scrollLeft - parent.clientLeft, right: p.right - t.right - parent.scrollLeft - parent.clientLeft, top: t.top - p.top + parent.scrollTop - parent.clientTop, bottom: p.bottom - t.bottom - parent.scrollTop - parent.clientTop };
      const reduced = prefersReducedMotion();
      if (!initialized.current || !animateMove || reduced) {
        left.set(next.left); right.set(next.right); top.set(next.top); bottom.set(next.bottom);
        // Motion values render on the next frame; apply the measured box now so the
        // server-rendered fallback can be removed without a blank frame.
        if (ref.current) {
          Object.assign(ref.current.style, { left: `${next.left}px`, right: `${next.right}px`, top: `${next.top}px`, bottom: `${next.bottom}px`, opacity: initialized.current && animateMove && reduced ? "0" : "1" });
        }
        if (initialized.current && animateMove && reduced) {
          opacity.set(0);
          controls.push(animate(opacity, 1, spring.reduced));
        } else opacity.set(1);
      } else {
        const movingRight = next.left > left.get();
        const movingDown = next.top > top.get();
        controls = [animate(left, next.left, movingRight ? spring.dockLead : spring.dockTrail), animate(right, next.right, movingRight ? spring.dockTrail : spring.dockLead), animate(top, next.top, movingDown ? spring.dockLead : spring.dockTrail), animate(bottom, next.bottom, movingDown ? spring.dockTrail : spring.dockLead)];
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
    return () => { observer?.disconnect(); controls.forEach((control) => control.stop()); };
  }, [activeKey, left, right, top, bottom, opacity]);

  return <motion.span ref={ref} aria-hidden="true" className={`pointer-events-none absolute ${className}`} style={{ left, right, top, bottom, opacity }} />;
}
