"use client";

import type { ComponentProps } from "react";
import { CommonAssetsPreview as FactoryCommonAssetsPreview } from "@/components/preview/factory/CommonAssetsPreview";

export function CommonAssetsPreview(props: ComponentProps<typeof FactoryCommonAssetsPreview>) {
  const selected = props.slots.some((slot) => slot.group === props.activeGroup && slot.id === props.selectedSlotId);
  return <div className="app-common-adapter h-full w-full" data-selected={selected}>
    <FactoryCommonAssetsPreview {...props} />
    <style jsx>{`
      .app-common-adapter[data-selected="true"] :global([class*="bg-[linear-gradient"]) { box-shadow: inset 0 0 0 2px var(--tt-selection); }
    `}</style>
  </div>;
}
