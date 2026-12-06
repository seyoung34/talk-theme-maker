"use client";

import { useLayoutEffect, useRef } from "react";
import { prefersReducedMotion, selectionPresets } from "@/lib/motion";

import { animate, motionValue, type MotionValue } from "motion";

type Edge = "left" | "right" | "top" | "bottom";
const edges: Edge[] = ["left", "right", "top", "bottom"];

export function isLeadingEdge(edge: Edge, movingRight: boolean, movingDown: boolean) {
  return edge === "left" ? !movingRight : edge === "right" ? movingRight : edge === "top" ? !movingDown : movingDown;
}

/** Parent is positioned; its active direct child has data-indicator-active. */
export function SelectionIndicator({ activeKey, className = "", preset = "segmented" }: { activeKey: string; className?: string; preset?: keyof typeof selectionPresets }) {
  const ref = useRef<HTMLSpanElement>(null);
  const values = useRef<Record<Edge, MotionValue<number>> | null>(null);
  useLayoutEffect(() => () => { if (values.current) edges.forEach(edge => values.current![edge].destroy()); values.current = null; initialized.current = false; }, []);
  const initialized = useRef(false);

  useLayoutEffect(() => {
    const indicator = ref.current;
    const parent = indicator?.parentElement;
    const target = parent?.querySelector<HTMLElement>(":scope > [data-indicator-active]");
    if (!indicator || !parent || !target) return;
    if (!values.current) values.current = Object.fromEntries(edges.map(edge => [edge, motionValue(0)])) as Record<Edge, MotionValue<number>>;
    const current = values.current;
    const unsubscribe = edges.map(edge => current[edge].on("change", value => { indicator.style[edge] = `${value}px`; }));
    const update = (animateMove: boolean) => {

      const p = parent.getBoundingClientRect();
      const t = target.getBoundingClientRect();
      const next = { left: t.left - p.left + parent.scrollLeft - parent.clientLeft, right: p.right - t.right - parent.scrollLeft - parent.clientLeft, top: t.top - p.top + parent.scrollTop - parent.clientTop, bottom: p.bottom - t.bottom - parent.scrollTop - parent.clientTop };
      const movingRight = next.left > current.left.get();
      const movingDown = next.top > current.top.get();
      for (const edge of edges) {
        if (initialized.current && current[edge].get() === next[edge] && current[edge].getVelocity() === 0) continue;
        if (initialized.current && animateMove && !prefersReducedMotion()) {
          animate(current[edge], next[edge], { ...selectionPresets[preset][isLeadingEdge(edge, movingRight, movingDown) ? "lead" : "trail"], velocity: current[edge].getVelocity() });
        } else {
          current[edge].stop(); current[edge].jump(next[edge]); indicator.style[edge] = `${next[edge]}px`;
        }
      }
      indicator.style.opacity = "1";
      initialized.current = true;
      parent.dataset.indicatorReady = "";
    };
    update(true);
    const media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const onPreference = () => update(false);
    media?.addEventListener?.("change", onPreference);
    let firstObservation = true;
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => {
      if (firstObservation) { firstObservation = false; return; }
      update(false);
    });
    observer?.observe(parent);
    observer?.observe(target);
    return () => { observer?.disconnect(); media?.removeEventListener?.("change", onPreference); unsubscribe.forEach(fn => fn()); };
  }, [activeKey, preset]);

  return <span ref={ref} aria-hidden="true" className={`pointer-events-none absolute ${className}`} style={{ opacity: 0 }} />;
}
