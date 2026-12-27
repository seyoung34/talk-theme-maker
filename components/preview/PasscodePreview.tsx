"use client";

import { useState, type ComponentProps } from "react";
import { PasscodePreview as FactoryPasscodePreview } from "@/components/preview/factory/PasscodePreview";
import { PreviewPhoneFrame } from "@/components/project/PreviewPhoneFrame";

type FactoryProps = ComponentProps<typeof FactoryPasscodePreview>;
type Props = Omit<FactoryProps, "resetKey" | "onWarningsChange"> & { deviceFrame?: boolean; hideContrastWarning?: boolean };

export function PasscodePreview({ deviceFrame = false, hideContrastWarning = false, ...props }: Props) {
  const [contrastWarnings, setWarnings] = useState("");
  const warnings = hideContrastWarning ? "" : contrastWarnings;
  const platform = props.analysis.summary.platform;
  const backgroundSelected = !!props.selectedSlotId && props.slots.some((slot) => slot.id === props.selectedSlotId && (slot.role === "passcode_background" || slot.role === "passcode_background_color"));
  const device = <div data-passcode-device className="relative h-full w-full">
    <FactoryPasscodePreview {...props} selectedSlotId={props.selectedSlotId ?? ""} resetKey={0} onWarningsChange={setWarnings} />
    {backgroundSelected && <div data-passcode-background-selection className="pointer-events-none absolute inset-0 rounded-[30px] ring-2 ring-inset ring-tt-selection" />}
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
