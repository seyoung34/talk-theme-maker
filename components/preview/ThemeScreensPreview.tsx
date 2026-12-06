"use client";

import type { ComponentProps } from "react";
import { ThemeScreensPreview as FactoryThemeScreensPreview } from "@/components/preview/factory/ThemeScreensPreview";

export function ThemeScreensPreview(props: ComponentProps<typeof FactoryThemeScreensPreview>) {
  return <div className="app-theme-screens h-full w-full">
    <FactoryThemeScreensPreview {...props} />
    <style jsx>{`
      .app-theme-screens :global([class*="ring-[#60a5fa]"]) { --tw-ring-color: var(--tt-selection); }
      .app-theme-screens :global([class*="border-[#60a5fa]"]) { border-color: var(--tt-selection); }
    `}</style>
  </div>;
}
