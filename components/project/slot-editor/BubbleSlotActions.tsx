"use client";
import { Edit3, Link2, Palette } from "lucide-react";
import { LazyMobileBubbleEditor } from "./LazyBubbleEditor";
import type { SlotEditorSharedProps } from "./types";
import type { useSlotEditorController } from "./useSlotEditorController";

type Props = SlotEditorSharedProps & { slot: NonNullable<SlotEditorSharedProps["slot"]>; density: "desktop" | "compact"; controller: ReturnType<typeof useSlotEditorController> };
export function BubbleSlotActions({ density, controller, onOpenBubbleColor, ...props }: Props) {
 const { slot, platform, selectedBubbleSlot, pairedBubbleSlot, geometry, markers, insets, stretch, flipX, onFlipXChange, onOpenBubbleBuilder, onCopyBubbleToPair, onBubblePreviewChange } = props;
 const { capabilities, directEditableSourceFile, editableSourceUrl, selectedUploadEntry, imageEditTarget, applyBubbleEdit } = controller;

  if (!capabilities?.editableInBubbleEditor) return null;
  const compact = density === "compact";
  const buttonClass = "inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-tt-line bg-tt-surface px-3 py-2 text-sm font-semibold text-tt-ink-soft transition hover:bg-tt-surface-quiet hover:text-tt-link focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring";
  const copyLabel = pairedBubbleSlot ? `${pairedBubbleSlot.label}에 같은 말풍선 적용` : "";

  return (
    <>
      <div
        role="group"
        aria-label="말풍선 작업"
        className={compact ? "flex flex-wrap gap-2 [&>button]:flex-1" : "flex flex-wrap gap-2"}
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className={compact && pairedBubbleSlot && onOpenBubbleColor ? `${buttonClass} min-w-full` : buttonClass}
          onClick={onOpenBubbleBuilder}
          title="모양과 색을 골라 말풍선 한 세트를 만듭니다."
        >
          <Edit3 size={16} aria-hidden="true" />나만의 말풍선 만들기
        </button>
        {pairedBubbleSlot ? (
          <button type="button" className={buttonClass} title={copyLabel} onClick={() => onCopyBubbleToPair(slot)}>
            <Link2 size={16} aria-hidden="true" />같은 말풍선 적용
          </button>
        ) : null}
        {onOpenBubbleColor ? (
          <button type="button" className={buttonClass} onClick={onOpenBubbleColor}>
            <Palette size={16} aria-hidden="true" />말풍선 색
          </button>
        ) : null}
      </div>
      {selectedBubbleSlot ? (
        <LazyMobileBubbleEditor
          slot={slot}
          bubbleSlot={selectedBubbleSlot}
          platform={platform}
          sourceFile={directEditableSourceFile}
          sourceUrl={editableSourceUrl}
          sourceName={controller.editableSourceName}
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
    </>
  );
}
