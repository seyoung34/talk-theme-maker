"use client";
import { getCandidateCardWidthClass, type CandidateLayoutKind } from "@/components/project/candidateLayout";
import { disabledImageCandidateId, getCandidateAccessibleName, type SlotCandidate } from "@/components/project/projectModel";
import { themeColorRgbHex } from "@/lib/theme/color";
import * as Tooltip from "@radix-ui/react-tooltip";
import { Check, ImageOff, LoaderCircle, Plus, X } from "lucide-react";
import { ColorSwatch } from "./ColorEditorCore";
export function CandidateCard({
  candidate,
  layoutKind,
  hideTitle = candidate.source === "upload",
  onApply,
  onRemove,
}: {
  candidate: SlotCandidate;
  layoutKind: CandidateLayoutKind;
  hideTitle?: boolean;
  onApply: (candidate: SlotCandidate) => void;
  onRemove?: (uploadId: string) => void;
}) {
  return (
    <div className={`relative min-w-0 ${layoutKind === "color" ? "w-full" : getCandidateCardWidthClass(layoutKind, hideTitle)}`}>
      <Tooltip.Root><Tooltip.Trigger asChild><button
        type="button"
        aria-pressed={candidate.selected}
        aria-disabled={candidate.inherited}
        aria-label={getCandidateAccessibleName(candidate)}
        title={layoutKind === "color" ? undefined : getCandidateAccessibleName(candidate)}
        className={`tt-editor-choice tt-press tt-candidate group grid w-full gap-2 rounded-xl text-left ${layoutKind === "color" ? `h-11 place-items-center border border-black/10 p-0 lg:h-12 ${candidate.selected ? "ring-2 ring-tt-focus-ring" : ""}` : "bg-white p-2"}`}
        onClick={() => {
          if (candidate.inherited) return;
          onApply(candidate);
        }}
      >
        <CandidatePreview candidate={candidate} layoutKind={layoutKind} />
        {candidate.selected ? <span className={`tt-candidate-check absolute grid place-items-center rounded-full bg-tt-ink text-tt-on-ink ${layoutKind === "color" ? "right-0 top-0 size-4" : "right-2 top-2 size-6"}`} aria-hidden="true"><Check size={layoutKind === "color" ? 10 : 14} /></span> : null}
        <span
          className={`line-clamp-2 min-h-8 break-keep [overflow-wrap:anywhere] text-center font-semibold leading-4 text-[var(--tt-ink)] ${layoutKind === "color" || hideTitle ? "hidden" : "px-1 text-[12px]"}`}
          title={layoutKind === "color" ? undefined : getCandidateAccessibleName(candidate)}
        >
          {candidate.title}
        </span>
      </button></Tooltip.Trigger>{layoutKind === "color" && candidate.colorValue ? <Tooltip.Portal><Tooltip.Content side="bottom" sideOffset={7} className="pointer-events-none z-[100] rounded-lg border border-black/10 bg-white px-2 py-1 font-mono text-xs text-black shadow-md">{themeColorRgbHex(candidate.colorValue).toUpperCase()}<Tooltip.Arrow className="fill-white" width={10} height={5} /></Tooltip.Content></Tooltip.Portal> : null}</Tooltip.Root>
      {/* 선택 중인 항목은 지울 수 없다. 같은 모서리의 선택 배지와도 겹치지 않는다. */}
      {onRemove && !candidate.selected ? (
        <button
          type="button"
          aria-label={`${getCandidateAccessibleName(candidate)} 삭제`}
          className="absolute right-0 top-0 grid size-11 place-items-center rounded-full text-white transition focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--tt-link)] [&>svg]:rounded-full [&>svg]:bg-[#ef4444] [&>svg]:shadow-sm [&>svg]:ring-2 [&>svg]:ring-[var(--tt-surface)] hover:[&>svg]:bg-[#dc2626]"
          onClick={() => onRemove(candidate.id)}
        >
          <X size={14} strokeWidth={2.5} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}

export function CandidateSkeletonCard({ layoutKind }: { layoutKind: CandidateLayoutKind }) {
  const aspectClassName = layoutKind === "wallpaper" ? "aspect-[1/2]" : "aspect-square";

  return (
    <div
      className={`grid gap-2 rounded-2xl border border-[var(--tt-line)] bg-white p-2 ${getCandidateCardWidthClass(layoutKind)}`}
      aria-hidden="true"
    >
      <span className={`w-full rounded-xl bg-gradient-to-r from-[var(--tt-surface-quiet)] via-white to-[var(--tt-surface-quiet)] bg-[length:200%_100%] motion-safe:animate-pulse ${aspectClassName}`} />
      <span className="mx-auto h-3 w-3/4 rounded-full bg-[var(--tt-line)] motion-safe:animate-pulse" />
    </div>
  );
}

export function AdminAssetPlaceholderCard({ layoutKind }: { layoutKind: CandidateLayoutKind }) {
  return (
    <div className={`flex min-h-28 flex-col justify-center rounded-2xl border border-dashed border-[var(--tt-line-strong)] bg-[var(--tt-surface-faint)] px-3 py-3 text-center ${getCandidateCardWidthClass(layoutKind)}`}>
      <span className="mx-auto mb-3 block size-10 rounded-xl border border-[var(--tt-line)] bg-white" aria-hidden="true" />
      <span className="text-[12px] font-semibold text-[var(--tt-ink)]">추천 에셋</span>
      <span className="mt-1 line-clamp-2 text-[11px] font-medium leading-[1.3] text-[var(--tt-ink-muted)]">
        이 슬롯에 표시할 추천 에셋이 없습니다.
      </span>
    </div>
  );
}

function CandidatePreview({ candidate, layoutKind }: { candidate: SlotCandidate; layoutKind: CandidateLayoutKind }) {
  const aspectClassName = layoutKind === "wallpaper" ? "aspect-[1/2]" : "aspect-square";

  if (candidate.id === disabledImageCandidateId) {
    return <span className={`grid w-full place-items-center overflow-hidden rounded-xl bg-[var(--tt-surface-quiet)] text-[var(--tt-ink-muted)] ${aspectClassName}`}><ImageOff size={24} aria-hidden="true" /></span>;
  }
  if (candidate.colorValue) {
    return <ColorSwatch value={themeColorRgbHex(candidate.colorValue)} className={layoutKind === "color" ? "size-full rounded-lg" : `w-full rounded-xl ${aspectClassName}`} />;
  }
  // 타일은 축소본을 우선한다. 원본은 편집기를 열 때만 받는다(`getEditableSourceUrl`).
  const tileUrl = candidate.thumbnailUrl ?? candidate.previewUrl;
  if (tileUrl) {
    return <span className={`w-full overflow-hidden rounded-xl bg-[var(--tt-surface-faint)] bg-center bg-no-repeat ${layoutKind === "wallpaper" ? "bg-cover" : "bg-contain"} ${aspectClassName}`} style={{ backgroundImage: `url(${tileUrl})` }} />;
  }
  return <span className={`w-full overflow-hidden rounded-xl bg-[var(--tt-line)] ${aspectClassName}`} />;
}

export function CompactCandidateCard({ candidate, expanded, hideTitle = candidate.source === "upload", preview, removable, compactCardClassName, previewAspectClassName, layoutKind, onApply, onRemove }: {
 candidate: SlotCandidate; expanded: boolean; hideTitle?: boolean; preview?: string; removable: boolean;
 compactCardClassName: string; previewAspectClassName: string; layoutKind: CandidateLayoutKind;
 onApply: (candidate: SlotCandidate) => void; onRemove: (id: string) => void;
}) {
  return (
      <div key={candidate.id} className={`relative min-w-0 ${expanded ? "h-full" : compactCardClassName}`}>
        <button
          type="button"
          aria-pressed={candidate.selected}
          aria-disabled={candidate.inherited}
          aria-label={getCandidateAccessibleName(candidate)}
          title={getCandidateAccessibleName(candidate)}
          className={`grid w-full gap-1 rounded-xl p-1.5 text-center transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring ${expanded ? "h-full grid-rows-[minmax(0,1fr)_auto]" : ""} ${candidate.selected ? "ring-2 ring-inset ring-tt-ink bg-tt-surface-quiet" : "bg-transparent"}`}
          onClick={() => {
            if (candidate.inherited) return;
            onApply(candidate);
          }}
        >
          <span className={`grid place-items-center overflow-hidden rounded-lg bg-tt-surface-faint ${previewAspectClassName}`}>
            {preview ? (
              <span className={`block h-full w-full bg-center bg-no-repeat ${layoutKind === "wallpaper" ? "bg-cover" : "bg-contain"}`} style={{ backgroundImage: `url(${preview})` }} />
            ) : (
              <ImageOff size={16} className="text-tt-ink-muted" aria-hidden="true" />
            )}
          </span>
          <span className={hideTitle ? "hidden" : "truncate text-center text-[11px] font-semibold text-tt-ink"}>{candidate.title}</span>
        </button>
        {removable && !candidate.selected ? (
          <button
            type="button"
            aria-label={`${getCandidateAccessibleName(candidate)} 삭제`}
            className="absolute right-0.5 top-0.5 z-10 grid size-5 after:absolute after:left-1/2 after:top-1/2 after:-translate-x-1/2 after:-translate-y-1/2 after:size-11 after:content-[''] place-items-center rounded-full bg-[#ef4444] text-white shadow-sm ring-2 ring-[var(--tt-surface)] transition hover:bg-[#dc2626] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ef4444]"
            onClick={() => onRemove(candidate.id)}
          >
            <X size={12} strokeWidth={2.5} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    );
}

export function CompactCandidateLoadMore({ expanded, compactCardClassName, previewAspectClassName, onLoadMoreAdminAssets, isLoadingAdminAssets }: {
 expanded: boolean; compactCardClassName: string; previewAspectClassName: string; onLoadMoreAdminAssets: () => void; isLoadingAdminAssets: boolean;
}) { return (
    <button
      key="candidate-load-more"
      type="button"
      className={`grid min-w-0 place-items-center gap-1 rounded-xl p-1.5 text-center text-tt-ink-soft transition hover:border-tt-line-strong hover:bg-tt-surface-quiet focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring disabled:opacity-50 ${expanded ? "h-full grid-rows-[minmax(0,1fr)_auto]" : compactCardClassName}`}
      onClick={onLoadMoreAdminAssets}
      disabled={isLoadingAdminAssets}
      aria-label="추천 에셋 더 보기"
    >
      <span className={`grid w-full place-items-center rounded-lg bg-tt-surface/80 ${previewAspectClassName}`}>
        {isLoadingAdminAssets ? (
          <LoaderCircle size={20} strokeWidth={2.4} className="motion-safe:animate-spin" aria-hidden="true" />
        ) : (
          <Plus size={20} strokeWidth={2.4} aria-hidden="true" />
        )}
      </span>
      <span className="truncate text-[11px] font-bold">{isLoadingAdminAssets ? "불러오는 중" : "더 보기"}</span>
    </button>
); }
export function CandidateLoadMore({ layoutKind, onLoadMoreAdminAssets, isLoadingAdminAssets }: {
 layoutKind: CandidateLayoutKind; onLoadMoreAdminAssets: () => void; isLoadingAdminAssets: boolean;
}) { return (
              <button
                type="button"
                className={`flex min-h-24 items-center justify-center rounded-2xl border border-dashed border-[var(--tt-line-strong)] bg-[var(--tt-surface-faint)] px-3 text-center text-xs font-semibold text-[var(--tt-ink-soft)] transition hover:border-[var(--tt-line-strong)] hover:bg-[var(--tt-surface-quiet)] disabled:opacity-50 ${getCandidateCardWidthClass(layoutKind)}`}
                onClick={onLoadMoreAdminAssets}
                disabled={isLoadingAdminAssets}
              >
                {isLoadingAdminAssets ? (
                  <span className="inline-flex items-center gap-1.5">
                    <LoaderCircle className="size-3.5 motion-safe:animate-spin" aria-hidden="true" />
                    불러오는 중
                  </span>
                ) : "더 보기"}
              </button>); }
