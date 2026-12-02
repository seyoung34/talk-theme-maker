"use client";

import { useMemo, type ComponentProps, type CSSProperties } from "react";
import { ChatroomPreview as FactoryChatroomPreview } from "@/components/preview/factory/ChatroomPreview";
import { getResolvedColor } from "@/components/project/projectModel";
import { themeColorToCss } from "@/lib/theme/color";
import { applyPlatformColorAlpha } from "@/lib/theme/project/platformColor";

type Props = ComponentProps<typeof FactoryChatroomPreview> & { onBack?: () => void };

/** App contracts around the factory renderer. */
export function ChatroomPreview({ analysis, onBack, ...props }: Props) {
  // Factory's profile lookup is not part of the app's current chatroom contract.
  const previewAnalysis = useMemo(() => ({
    ...analysis,
    resources: analysis.resources.filter((resource) => resource.role !== "profile_image_1"),
  }), [analysis]);
  const inputSlot = props.slots.find((slot) => slot.role === "chat_input_background_color");
  const color = themeColorToCss(applyPlatformColorAlpha(
    getResolvedColor(inputSlot, props.colors, props.selections, props.templateId, props.template, props.slots) ?? props.template.defaults.chatInputBackground,
    "chat_input_background_color", props.platform,
  ));
  const style = { "--chat-input-color": inputBarColor(color) } as CSSProperties;

  return <div className="app-chatroom-adapter h-full w-full" style={style} onClickCapture={(event) => {
    const target = event.target as HTMLElement;
    if (target.closest('[aria-label="이전 화면"]')) {
      event.stopPropagation();
      onBack?.();
    } else if (target.classList.contains("chatroom-inputbar__pill") && inputSlot) {
      props.onSelectSlot?.(inputSlot.id);
    }
  }}>
    <FactoryChatroomPreview {...props} analysis={previewAnalysis} iosInputBarAppearance compactScrollEnd />
    <style jsx>{`
      .app-chatroom-adapter :global(.chatroom-inputbar__pill) {
        background-color: var(--chat-input-color) !important;
      }
      .app-chatroom-adapter :global([class*="ring-[#60a5fa]"]) { --tw-ring-color: var(--tt-selection); }
      .app-chatroom-adapter :global(.chatroom-inputbar__pill--selected) { outline-color: var(--tt-selection); }
    `}</style>
  </div>;
}

function inputBarColor(color: string) {
  // Preview-only compositing; the project and export retain the resolved slot value.
  if (color === "transparent") return color;
  const rgb = color.match(/^rgba?\(\s*(\d+(?:\.\d+)?)\s*[, ]\s*(\d+(?:\.\d+)?)\s*[, ]\s*(\d+(?:\.\d+)?)/i);
  if (rgb) return `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, 0.78)`;
  const hex = color.replace("#", "");
  const full = hex.length === 3 ? hex.split("").map((part) => part + part).join("") : hex;
  const value = Number.parseInt(full, 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, 0.78)`;
}
