"use client";
import { Edit3, Link2, Sliders } from "lucide-react";
import { LazyMobileBubbleEditor } from "./LazyBubbleEditor";
import type { SlotEditorSharedProps } from "./types";
import type { useSlotEditorController } from "./useSlotEditorController";

type Props = SlotEditorSharedProps & { slot: NonNullable<SlotEditorSharedProps["slot"]>; density: "desktop" | "compact"; controller: ReturnType<typeof useSlotEditorController>; bubbleColorAction?: React.ReactNode };
export function BubbleSlotActions({ density, controller, bubbleColorAction, ...props }: Props) {
 const { slot, platform, selectedBubbleSlot, pairedBubbleSlot, geometry, markers, insets, stretch, flipX, onFlipXChange, onOpenBubbleBuilder, onCopyBubbleToPair, onBubblePreviewChange } = props;
 const { capabilities, directEditableSourceFile, editableSourceUrl, selectedUploadEntry, imageEditTarget, applyBubbleEdit } = controller;

  if (!capabilities?.editableInBubbleEditor) return null;
  return (
    <>
      {density === "desktop" ? (
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--tt-line-strong)] bg-white px-3 py-2 text-sm font-semibold text-[var(--tt-ink-soft)] transition enabled:hover:border-[var(--tt-line-strong)] enabled:hover:bg-[var(--tt-surface-quiet)] enabled:hover:text-[var(--tt-link)] disabled:cursor-not-allowed disabled:opacity-45"
                  onClick={(event) => {
                    event.stopPropagation();
                    onOpenBubbleBuilder();
                  }}
                  title="모양과 색을 골라 말풍선 한 세트를 만듭니다."
                >
                  <Edit3 size={16} aria-hidden="true" />나만의 말풍선 만들기
                </button>
                {pairedBubbleSlot ? (
                  <button
                    type="button"
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--tt-line-strong)] bg-[var(--tt-surface-quiet)] px-3 py-2 text-sm font-semibold text-[var(--tt-link)] transition hover:bg-[var(--tt-line)]"
                    onClick={(event) => {
                      event.stopPropagation();
                      onCopyBubbleToPair(slot);
                    }}
                  >
                    <Link2 size={16} aria-hidden="true" />{pairedBubbleSlot.label}에 같은 말풍선 적용
                  </button>
                ) : null}
              </div>
      ) : null}
      {density === "compact" ? <div className="flex flex-wrap items-center justify-center gap-1">
        <button type="button" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-[13px] font-bold text-tt-link transition hover:bg-tt-stage focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring" onClick={onOpenBubbleBuilder}>
          <Sliders size={17} aria-hidden="true" />나만의 말풍선 만들기
        </button>
        {pairedBubbleSlot ? <button type="button" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-[13px] font-black text-tt-link transition hover:bg-tt-stage" onClick={() => onCopyBubbleToPair(slot)}>같은 말풍선 적용</button> : null}
      </div> : null}
      {selectedBubbleSlot ? (
        <LazyMobileBubbleEditor
          slot={slot}
          bubbleSlot={selectedBubbleSlot}
          platform={platform}
          sourceFile={directEditableSourceFile}
          sourceUrl={editableSourceUrl}
          initialImageState={selectedUploadEntry?.imageEdit?.state}
          target={imageEditTarget}
          geometry={geometry}
          markers={markers}
          insets={insets}
          stretch={stretch}
          flipX={flipX}
          onFlipXChange={onFlipXChange}
          onApply={applyBubbleEdit}
          onPreviewChange={onBubblePreviewChange}
        />
      ) : null}
      {density === "compact" && bubbleColorAction ? <div className="flex justify-center">{bubbleColorAction}</div> : null}
    </>
  );
}
