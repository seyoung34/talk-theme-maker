"use client";

import { motion, useReducedMotion } from "motion/react";
import { Grid2X2, Grid3X3 } from "lucide-react";
import { spring } from "@/lib/motion";

export function PasscodeModeControls({ visible, mode, onChange, platformControl }: {
  visible: boolean;
  mode: "number" | "pattern";
  onChange: (mode: "number" | "pattern") => void;
  platformControl?: React.ReactNode;
}) {
  const reduced = useReducedMotion();
  return <div className="flex items-center justify-center">
    <motion.div animate={{ x: visible ? -76 : 0 }} transition={reduced ? spring.immediate : spring.snappy}>{platformControl}</motion.div>
    <motion.div initial={false} animate={{ opacity: visible ? 1 : 0, x: visible && platformControl ? -24 : visible ? 0 : -12 }} transition={reduced ? spring.immediate : spring.quick} className={`absolute w-max ${platformControl ? "left-1/2 ml-2" : "left-[calc(50%-52px)]"}`} aria-hidden={!visible} inert={!visible}>
      <div role="group" aria-label="잠금 방식" className="flex rounded-xl bg-tt-surface-quiet p-1">
        {([['number', '숫자', Grid3X3], ['pattern', '패턴', Grid2X2]] as const).map(([value, label, Icon]) => <button key={value} type="button" aria-label={label} title={label} aria-pressed={mode === value} onClick={() => onChange(value)} className={`grid min-h-9 min-w-10 place-items-center rounded-lg px-3 text-xs font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring ${mode === value ? 'bg-white text-tt-ink shadow-sm' : 'text-tt-ink-soft'}`}><Icon size={18} aria-hidden="true" /></button>)}
      </div>
    </motion.div>
  </div>;
}
