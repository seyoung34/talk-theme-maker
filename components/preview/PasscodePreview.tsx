"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { Grid3X3, KeyRound, RotateCcw } from "lucide-react";
import { PasscodePreview as FactoryPasscodePreview, type PasscodeMode } from "@/components/preview/factory/PasscodePreview";
import { PreviewPhoneFrame } from "@/components/project/PreviewPhoneFrame";

type FactoryProps = ComponentProps<typeof FactoryPasscodePreview>;
type Props = Omit<FactoryProps, "mode" | "onModeChange" | "resetKey" | "onWarningsChange"> & { deviceFrame?: boolean };

export function PasscodePreview({ deviceFrame = false, ...props }: Props) {
  const [mode, setMode] = useState<PasscodeMode>("number");
  const [resetKey, setResetKey] = useState(0);
  const [warnings, setWarnings] = useState("");
  const platform = props.analysis.summary.platform;
  const backgroundSelected = !!props.selectedSlotId && props.slots.some((slot) => slot.id === props.selectedSlotId && (slot.role === "passcode_background" || slot.role === "passcode_background_color"));
  const device = <div data-passcode-device className="relative h-full w-full">
    <FactoryPasscodePreview {...props} selectedSlotId={props.selectedSlotId ?? ""} mode={mode} onModeChange={setMode} resetKey={resetKey} onWarningsChange={setWarnings} />
    {backgroundSelected && <div data-passcode-background-selection className="pointer-events-none absolute inset-0 rounded-[30px] ring-2 ring-inset ring-tt-selection" />}
  </div>;
  return <section className={`app-passcode-adapter relative h-full w-full min-h-0 pr-14 lg:pr-0 ${warnings ? "pb-14 lg:pb-0" : ""}`}>
    <div className="h-full min-h-0">
      <div className="grid h-full min-h-0 min-w-0 place-items-center [container-type:size]">
        {deviceFrame ? <PreviewPhoneFrame platform={platform}>{device}</PreviewPhoneFrame> : <div className="aspect-[1080/2340] w-[min(46.154cqh,100%)] max-h-full">{device}</div>}
      </div>
      <div className="absolute right-0 top-1/2 -translate-y-1/2 lg:left-[calc(100%+8px)] lg:right-auto">
        <div className="flex w-12 shrink-0 flex-col gap-1 rounded-[15px] border border-neutral-300 bg-neutral-100 p-[3px]">
          <div className="grid gap-1" role="group" aria-label="잠금 방식">
            <ModeButton active={mode === "number"} label="숫자" icon={<KeyRound size={14} />} onClick={() => setMode("number")} />
            {platform === "android" && <ModeButton active={mode === "pattern"} label="패턴" icon={<Grid3X3 size={14} />} onClick={() => setMode("pattern")} />}
          </div>
          <div className="flex items-center gap-1"><button type="button" className="grid size-10 place-items-center rounded-lg text-neutral-600 hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tt-focus-ring" onClick={() => setResetKey((value) => value + 1)} aria-label="입력 상태 초기화"><RotateCcw size={16} aria-hidden="true" /></button></div>
        </div>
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
