"use client";

import { motion, useReducedMotion } from "motion/react";
import { KeyRound } from "lucide-react";

function PatternIcon({ size = 18 }: { size?: number; "aria-hidden"?: string }) {
  return <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M3 3H9V9H15V15" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />{[3, 9, 15].flatMap(y => [3, 9, 15].map(x => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.3" fill="currentColor" />))}</svg>;
}
import { spring } from "@/lib/motion";

export function PasscodeModeControls({ visible, mode, onChange, platformControl, mobile = false, standalone = false }: {
  visible: boolean;
  mode: "number" | "pattern";
  onChange: (mode: "number" | "pattern") => void;
  platformControl?: React.ReactNode;
  mobile?: boolean;
  standalone?: boolean;
}) {
  const reduced = useReducedMotion();
  if (mobile || standalone) return visible ? <div role="group" aria-label="잠금 방식" className={`flex ${mobile ? "flex-col" : "flex-row"} rounded-xl bg-tt-surface-quiet p-1`}>
    {([['number', '숫자', KeyRound], ['pattern', '패턴', PatternIcon]] as const).map(([value, label, Icon]) => <button key={value} type="button" aria-label={label} title={label} aria-pressed={mode === value} onClick={() => onChange(value)} className={`grid min-h-11 min-w-11 place-items-center rounded-lg px-3 text-xs font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring ${mode === value ? 'bg-white text-tt-ink shadow-sm' : 'text-tt-ink-soft'}`}><Icon size={18} aria-hidden="true" /></button>)}
  </div> : null;
  return <div className="flex items-center justify-center">
    <motion.div animate={{ x: visible ? -76 : 0 }} transition={reduced ? spring.immediate : spring.snappy}>{platformControl}</motion.div>
    <motion.div initial={false} animate={{ opacity: visible ? 1 : 0, x: visible && platformControl ? -24 : visible ? 0 : -12 }} transition={reduced ? spring.immediate : spring.quick} className={`absolute w-max ${platformControl ? "left-1/2 ml-2" : "left-[calc(50%-52px)]"}`} aria-hidden={!visible} inert={!visible}>
      <div role="group" aria-label="잠금 방식" className="flex rounded-xl bg-tt-surface-quiet p-1">
        {([['number', '숫자', KeyRound], ['pattern', '패턴', PatternIcon]] as const).map(([value, label, Icon]) => <button key={value} type="button" aria-label={label} title={label} aria-pressed={mode === value} onClick={() => onChange(value)} className={`grid ${mobile ? "min-h-11 min-w-11" : "min-h-9 min-w-10"} place-items-center rounded-lg px-3 text-xs font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring ${mode === value ? 'bg-white text-tt-ink shadow-sm' : 'text-tt-ink-soft'}`}><Icon size={18} aria-hidden="true" /></button>)}
      </div>
    </motion.div>
  </div>;
}
