"use client";

import type { ReactNode } from "react";
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from "motion/react";
import { disclosure, spring } from "@/lib/motion";

/**
 * 펼치고 접을 때 높이와 불투명도를 함께 바꾼다. 접힌 내용은 전환이 끝나면 DOM에서 뺀다.
 * 바깥 간격은 전환 끝에 튀지 않도록 `children` 안쪽 여백으로 준다.
 */
export function MobileDisclosure({ open, children }: { open: boolean; children: ReactNode }) {
  return <AnimatePresence initial={false}>{open ? <DisclosurePanel key="panel">{children}</DisclosurePanel> : null}</AnimatePresence>;
}

function DisclosurePanel({ children }: { children: ReactNode }) {
  const present = useIsPresent();
  const reducedMotion = useReducedMotion();
  return (
    <motion.div
      inert={!present}
      initial={{ height: 0, opacity: 0, overflow: "hidden" }}
      // 다 펼친 뒤에는 행 설명 툴팁과 포커스 링이 잘리지 않게 한다.
      animate={{ height: "auto", opacity: 1, transitionEnd: { overflow: "visible" } }}
      exit={{ height: 0, opacity: 0, overflow: "hidden" }}
      transition={reducedMotion ? spring.immediate : disclosure}
    >
      {children}
    </motion.div>
  );
}
