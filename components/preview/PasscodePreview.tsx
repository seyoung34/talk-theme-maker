"use client";

import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Grid3X3, KeyRound, GripVertical } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { spring } from "@/lib/motion";
import { PasscodePreview as FactoryPasscodePreview, type PasscodeMode } from "@/components/preview/factory/PasscodePreview";
import { PreviewPhoneFrame } from "@/components/project/PreviewPhoneFrame";

type FactoryProps = ComponentProps<typeof FactoryPasscodePreview>;
type Props = Omit<FactoryProps, "mode" | "onModeChange" | "resetKey" | "onWarningsChange"> & { deviceFrame?: boolean };

export function PasscodePreview({ deviceFrame = false, ...props }: Props) {
  const [mode, setMode] = useState<PasscodeMode>("number");
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const deviceRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem("tt-passcode-controls") ?? "null");
      if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y)) setPosition(saved);
    } catch { /* Storage can be unavailable. */ }
  }, []);
  useEffect(() => {
    if (!position) return;
    try { sessionStorage.setItem("tt-passcode-controls", JSON.stringify(position)); } catch { /* Keep controls usable. */ }
  }, [position]);
  const [warnings, setWarnings] = useState("");
  const platform = props.analysis.summary.platform;
  useEffect(() => {
    const device = deviceRef.current;
    if (!device || platform !== "android") return;
    const observer = new ResizeObserver(() => {
      const controls = controlsRef.current;
      if (!controls) return;
      setPosition((current) => current && ({ x: Math.max(0, Math.min(current.x, device.clientWidth - controls.offsetWidth)), y: Math.max(0, Math.min(current.y, device.clientHeight * 0.3 - controls.offsetHeight)) }));
    });
    observer.observe(device);
    return () => observer.disconnect();
  }, [platform]);
  const backgroundSelected = !!props.selectedSlotId && props.slots.some((slot) => slot.id === props.selectedSlotId && (slot.role === "passcode_background" || slot.role === "passcode_background_color"));
  const move = (x: number, y: number) => {
    const device = deviceRef.current;
    const controls = controlsRef.current;
    if (!device || !controls) return;
    setPosition({ x: Math.max(0, Math.min(device.clientWidth - controls.offsetWidth, x)), y: Math.max(0, Math.min(device.clientHeight * 0.3 - controls.offsetHeight, y)) });
  };
  const device = <div ref={deviceRef} data-passcode-device className="relative h-full w-full">
    <FactoryPasscodePreview {...props} selectedSlotId={props.selectedSlotId ?? ""} mode={mode} onModeChange={setMode} resetKey={0} onWarningsChange={setWarnings} />
    {backgroundSelected && <div data-passcode-background-selection className="pointer-events-none absolute inset-0 rounded-[30px] ring-2 ring-inset ring-tt-selection" />}
    {platform === "android" && <div ref={controlsRef} className="absolute z-10" style={{ top: position?.y ?? 8, left: position?.x ?? "50%", transform: position ? undefined : "translateX(-50%)" }}>
      <motion.div initial={reducedMotion ? false : { opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} transition={reducedMotion ? { duration: 0 } : spring.quick} className="flex items-center rounded-xl border border-neutral-300 bg-neutral-100 p-1 shadow-[0_8px_22px_rgba(0,0,0,0.2)]" role="group" aria-label="잠금 방식">
        <button type="button" aria-label="잠금 방식 컨트롤 이동" className="grid size-10 cursor-move touch-none place-items-center rounded-lg text-neutral-600 focus-visible:ring-2 focus-visible:ring-tt-focus-ring" onPointerDown={(event) => { const rect = controlsRef.current!.getBoundingClientRect(); const deviceRect = deviceRef.current!.getBoundingClientRect(); dragRef.current = { x: event.clientX, y: event.clientY, left: rect.left - deviceRect.left, top: rect.top - deviceRect.top }; event.currentTarget.setPointerCapture(event.pointerId); }} onPointerMove={(event) => { const drag = dragRef.current; if (drag) move(drag.left + event.clientX - drag.x, drag.top + event.clientY - drag.y); }} onPointerUp={() => { dragRef.current = null; }} onPointerCancel={() => { dragRef.current = null; }} onKeyDown={(event) => { const delta = event.key === "ArrowLeft" ? [-10, 0] : event.key === "ArrowRight" ? [10, 0] : event.key === "ArrowUp" ? [0, -10] : event.key === "ArrowDown" ? [0, 10] : null; if (delta) { event.preventDefault(); const rect = controlsRef.current!.getBoundingClientRect(); const deviceRect = deviceRef.current!.getBoundingClientRect(); move(rect.left - deviceRect.left + delta[0], rect.top - deviceRect.top + delta[1]); } else if (event.key === "Escape") { setPosition(null); try { sessionStorage.removeItem("tt-passcode-controls"); } catch { /* Storage can be unavailable. */ } } }}><GripVertical size={16} aria-hidden="true" /></button>
        <ModeButton active={mode === "number"} label="숫자" icon={<KeyRound size={14} />} onClick={() => setMode("number")} />
        <ModeButton active={mode === "pattern"} label="패턴" icon={<Grid3X3 size={14} />} onClick={() => setMode("pattern")} />
      </motion.div>
    </div>}
  </div>;
  return <section className={`app-passcode-adapter relative h-full w-full min-h-0 ${warnings ? "pb-14 lg:pb-0" : ""}`}>
    <div className="h-full min-h-0">
      <div className="grid h-full min-h-0 min-w-0 place-items-center [container-type:size]">
        {deviceFrame ? <PreviewPhoneFrame platform={platform}>{device}</PreviewPhoneFrame> : <div className="aspect-[1080/2340] w-[min(46.154cqh,100%)] max-h-full">{device}</div>}
      </div>
    </div>
    {warnings && <p role="status" className="absolute bottom-0 left-0 right-0 rounded-lg bg-neutral-100 px-3 py-2 text-[11px] font-semibold text-neutral-700 lg:left-auto lg:right-[calc(100%+8px)] lg:w-56">{warnings}</p>}
    <style jsx>{`
      .app-passcode-adapter :global([class*="ring-[#60a5fa]"]) { --tw-ring-color: var(--tt-selection); }
      .app-passcode-adapter :global([class*="ring-[#2563eb]"]) { --tw-ring-color: var(--tt-focus-ring); }
      .app-passcode-adapter :global([class*="ring-[#93c5fd]"]) { --tw-ring-shadow: 0 0 transparent; border-color: transparent; }
    `}</style>
  </section>;
}

function ModeButton({ active, label, icon, onClick }: { active: boolean; label: string; icon: ReactNode; onClick: () => void }) {
  return <button type="button" aria-pressed={active} onClick={onClick} className={`grid min-h-10 w-10 place-items-center rounded-lg py-1 text-[10px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tt-focus-ring ${active ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-600"}`}>{icon}{label}</button>;
}
