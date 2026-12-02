"use client";

import type { ComponentProps } from "react";
import { CommonAssetsPreview as FactoryCommonAssetsPreview } from "@/components/preview/factory/CommonAssetsPreview";

export function CommonAssetsPreview(props: ComponentProps<typeof FactoryCommonAssetsPreview>) {
  const selected = props.slots.some((slot) => slot.group === props.activeGroup && slot.id === props.selectedSlotId);
  return <div className="app-common-adapter h-full w-full" data-selected={selected}>
    <FactoryCommonAssetsPreview {...props} />
    <style jsx>{`
      .app-common-adapter :global(section) { border-color: #dedede; box-shadow: 0 22px 48px rgba(0,0,0,.12); }
      .app-common-adapter :global(h2), .app-common-adapter :global(span.text-sm) { color: #171717; }
      .app-common-adapter :global(header span) { border-color: #e5e5e5; background: #f8f8f8; color: #525252; }
      .app-common-adapter :global([class*="bg-[linear-gradient"]) { border-color: #e5e5e5; background: linear-gradient(180deg,#f8f8f8,#efefef); }
      .app-common-adapter[data-selected="true"] :global([class*="bg-[linear-gradient"]) { box-shadow: inset 0 0 0 2px var(--tt-selection); }
      .app-common-adapter :global(svg) { color: #a3a3a3; }
      .app-common-adapter :global(.shrink-0.rounded-full) { background: #e5e5e5; color: #404040; }
    `}</style>
  </div>;
}
