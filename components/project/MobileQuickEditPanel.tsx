"use client";

import { BubbleSlotActions } from "./slot-editor/BubbleSlotActions";
import { CompactCandidateCard, CompactCandidateLoadMore } from "./slot-editor/CandidateCard";
import { ColorEditorCore } from "./slot-editor/ColorEditorCore";
import { useImageDropAndPaste, useSlotEditorViewport } from "./slot-editor/useImageDropAndPaste";

import { getMobileCandidatePageCount, getMobileCandidatePageIndex, mobileCandidatePageSize } from "@/components/project/candidateLayout";
import {
isRemovableUploadCandidate,
type SlotCandidate
} from "@/components/project/projectModel";
import { BackgroundSourceControls } from "@/components/project/slot-editor/BackgroundSourceControls";
import { CandidateGridToggle } from "@/components/project/slot-editor/CandidateGridToggle";
import { getSlotColorState } from "@/components/project/slot-editor/colorState";
import type { SlotEditorSharedProps } from "@/components/project/slot-editor/types";
import { useSlotEditorController } from "@/components/project/slot-editor/useSlotEditorController";
import { getSlotCapabilities } from "@/components/project/slotCapabilities";
import type { ThemeAssetSlot } from "@/lib/theme/templates";
import { LoaderCircle, Plus } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { SplashComposeControl } from "./SplashComposeControl";

export type MobileQuickEditPanelProps = SlotEditorSharedProps & {
  bubbleColorAction?: React.ReactNode;
  /** 후보 펼쳐 보기 상태. 시트 높이와 독립이다. */
  candidateGridExpanded?: boolean;
  onToggleCandidateGrid?: () => void;
};

export function MobileQuickEditPanel(props: MobileQuickEditPanelProps) {
  const { slot, slots, file } = props;

  if (!slot) {
    return <p className="px-1 py-6 text-center text-[13px] font-medium text-tt-ink-muted">편집할 슬롯을 선택하세요.</p>;
  }

  const { backgroundPair } = getSlotCapabilities(slot, slots);
  // 배경 짝은 전환 바 옆에 펼쳐 보기를 고정한다. 색상 모드에서는 비활성이라 헤더에 둘 이유가 없다.
  const showHeaderExpandToggle = slot.kind !== "color" && !backgroundPair && Boolean(props.onToggleCandidateGrid);

  return (
    <div className="grid gap-3">
      {!backgroundPair ? <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <strong className="block truncate text-[18px] font-bold text-tt-ink">{slot.label}</strong>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {props.contrastWarning ? (
            <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">대비 확인</span>
          ) : null}
          {showHeaderExpandToggle ? <CandidateGridToggle expanded={Boolean(props.candidateGridExpanded)} onToggle={props.onToggleCandidateGrid!} /> : null}
        </div>
      </div> : null}

      {backgroundPair ? (
        <BackgroundSourceControls
          key={backgroundPair.imageSlot.id}
          {...props}
          imageSlot={backgroundPair.imageSlot}
          colorSlot={backgroundPair.colorSlot}
          inlineLabel={slot.label}
          expandToggle={props.onToggleCandidateGrid ? { expanded: Boolean(props.candidateGridExpanded), onToggle: props.onToggleCandidateGrid } : undefined}
          renderImage={({ onCandidateApplied }) => (
            <ImageControls {...props} slot={backgroundPair.imageSlot} file={backgroundPair.imageSlot.id === slot.id ? file : undefined} onCandidateApplied={onCandidateApplied} />
          )}
          renderColor={() => (
            <ColorEditorCore density="compact" {...props} slot={backgroundPair.colorSlot} colorState={getSlotColorState(props, backgroundPair.colorSlot, backgroundPair)} />
          )}
        />
      ) : slot.kind === "color" ? (
        <ColorEditorCore density="compact" {...props} slot={slot} colorState={getSlotColorState(props, slot, null)} />
      ) : (
        <ImageControls {...props} slot={slot} file={file} />
      )}
    </div>
  );
}

function ImageControls({
  slot,
  onCandidateApplied,
  ...props
}: MobileQuickEditPanelProps & { slot: ThemeAssetSlot; onCandidateApplied?: () => void }) {
  const {
    slots, uploads, colors, selections, adminAssets, templateId, template,
    fileInputRefs, onUpload, onRemoveUpload, allowTemplateAssetRemoval, hasMoreAdminAssets, isLoadingAdminAssets, onLoadMoreAdminAssets,
    candidateGridExpanded = false,
  } = props;
  const controller = useSlotEditorController(slot, props, { onCandidateApplied });
  const { capabilities, uploadPreviewUrls, candidates, removableUploadIds, selectedPickerCandidate, applyCandidate } = controller;
  const enabled = useSlotEditorViewport("compact");
  const { dropZoneProps, pasteFeedback } = useImageDropAndPaste({ slot, onFiles: onUpload, enabled });
  const layoutKind = capabilities?.candidateLayout ?? "image";
  const expandedCollectionClassName = layoutKind === "wallpaper"
    ? "grid grid-cols-3 gap-2 min-[430px]:grid-cols-4"
    : "grid grid-cols-4 gap-2 min-[430px]:grid-cols-5";
  const compactCardClassName = layoutKind === "wallpaper" ? "w-[68px] shrink-0" : "w-[84px] shrink-0";
  const previewAspectClassName = layoutKind === "wallpaper" ? "aspect-[1/2]" : "aspect-square";
  const orderedCandidates = [...candidates].sort((left, right) => Number(right.source === "default") - Number(left.source === "default"));
  /**
   * 말풍선만 가로 페이지, 나머지는 세로 그리드.
   *
   * 다른 슬롯은 이미지를 고르면 끝이라 훑어보기 좋은 세로 스크롤이 맞다. 말풍선은 고른 뒤
   * **아래에서 편집(9-slice·반전)까지 이어진다.** 목록이 세로로 길어지면 고를 때마다 편집 영역이
   * 화면 밖으로 밀려나므로, 높이를 고정한 페이지에서 옆으로 넘겨 고르고 바로 아래에서 편집한다.
   *
   * 그래서 이 분기는 "말풍선 그룹인가"가 아니라 **"아래에 편집 UI가 붙는가"** 를 뜻한다.
   */
  const usePagedCandidateGrid = candidateGridExpanded && Boolean(capabilities?.editableInBubbleEditor);
  // "더 보기"도 페이저 항목으로 넣는다. 페이지 수 계산이 항목 개수만 보므로 마지막 페이지가
  // 가득 찼을 때 새 페이지가 자동으로 생긴다.
  const candidatePagerItems: Array<{ kind: "upload" } | { kind: "candidate"; candidate: SlotCandidate } | { kind: "loadMore" }> = [
    { kind: "upload" },
    ...orderedCandidates.map((candidate) => ({ kind: "candidate" as const, candidate })),
    ...(hasMoreAdminAssets ? [{ kind: "loadMore" as const }] : []),
  ];
  const candidatePageCount = getMobileCandidatePageCount(candidatePagerItems.length);
  const candidatePages = Array.from({ length: candidatePageCount }, (_, pageIndex) =>
    candidatePagerItems.slice(pageIndex * mobileCandidatePageSize, (pageIndex + 1) * mobileCandidatePageSize),
  );
  const selectedPagerItemIndex = Math.max(0, orderedCandidates.findIndex((candidate) => candidate.id === selectedPickerCandidate?.id) + 1);
  const [candidatePage, setCandidatePage] = useState(0);
  const candidatePagerRef = useRef<HTMLDivElement | null>(null);
  const requestCandidate = (candidate: SlotCandidate) => {
    if (candidate.inherited || candidate.id === selectedPickerCandidate?.id) return;
    applyCandidate(candidate);
  };

  const scrollToPage = useCallback((page: number) => {
    setCandidatePage(page);
    const frame = window.requestAnimationFrame(() => {
      const pager = candidatePagerRef.current;
      if (pager) pager.scrollTo({ left: pager.clientWidth * page, behavior: "auto" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  /**
   * 슬롯이나 선택이 바뀔 때만 선택한 후보의 페이지로 옮긴다.
   *
   * 페이지 **수**는 일부러 보지 않는다. "더 보기"로 후보가 늘어나도 되돌아가지 않아야 한다 —
   * 새 후보는 방금 타일이 있던 자리부터 채워지므로 보고 있던 페이지가 곧 첫 새 페이지다.
   * 예전에는 `candidatePageCount`가 deps에 있어서, 마지막 페이지에서 타일을 누르면 방금 받아온
   * 후보를 보지 못한 채 선택 후보 페이지(대개 1페이지)로 튕겼다.
   */
  useEffect(() => {
    if (!usePagedCandidateGrid) return;
    return scrollToPage(getMobileCandidatePageIndex(selectedPagerItemIndex));
  }, [scrollToPage, selectedPagerItemIndex, slot.id, usePagedCandidateGrid]);

  // 후보가 줄어 보고 있던 페이지가 사라진 경우에만 마지막 페이지로 당긴다.
  useEffect(() => {
    if (!usePagedCandidateGrid || candidatePage < candidatePageCount) return;
    return scrollToPage(Math.max(0, candidatePageCount - 1));
  }, [candidatePage, candidatePageCount, scrollToPage, usePagedCandidateGrid]);

  const renderUploadTile = (expanded: boolean) => (
    <button
      key="candidate-upload"
      type="button"
      className={`grid min-w-0 place-items-center gap-1 rounded-xl p-1.5 text-center text-tt-link transition hover:bg-tt-stage focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring ${expanded ? "h-full grid-rows-[minmax(0,1fr)_auto]" : compactCardClassName}`}
      onClick={() => fileInputRefs.current[slot.id]?.click()}
    >
      <span className={`grid w-full place-items-center rounded-lg bg-tt-surface/80 ${previewAspectClassName}`}>
        <Plus size={20} strokeWidth={2.4} aria-hidden="true" />
      </span>
      <span className="truncate text-[11px] font-bold">업로드</span>
    </button>
  );

  const renderLoadMoreTile = (expanded: boolean) => <CompactCandidateLoadMore key="candidate-load-more" {...{ expanded, compactCardClassName, previewAspectClassName, onLoadMoreAdminAssets, isLoadingAdminAssets }} />;
  const renderCandidateTile = (candidate: SlotCandidate, expanded: boolean) => (
    <CompactCandidateCard key={candidate.id} candidate={candidate} expanded={expanded}
      preview={candidate.thumbnailUrl ?? candidate.previewUrl ?? (candidate.id.startsWith(slot.id) ? uploadPreviewUrls[candidate.id] : undefined)}
      removable={isRemovableUploadCandidate(candidate, { allowTemplateAssetRemoval }) && removableUploadIds.has(candidate.id)}
      compactCardClassName={compactCardClassName} previewAspectClassName={previewAspectClassName}
      layoutKind={layoutKind} onApply={requestCandidate} onRemove={(id) => onRemoveUpload(slot, id)} />
  );

  return (
    <div className="grid gap-3" {...dropZoneProps}>
      {pasteFeedback ? <p className="sr-only" role="status">클립보드 이미지를 추가했습니다.</p> : null}
      <SplashComposeControl {...{ slot, slots, uploads, colors, selections, templateId, template, adminAssets, onUpload }} />
      {isLoadingAdminAssets && !candidates.some((candidate) => candidate.source === "admin") ? (
        <div role="status" aria-busy="true" className="flex items-center gap-2 rounded-xl bg-tt-surface-quiet px-3 py-3 text-xs font-semibold text-tt-ink-soft">
          <LoaderCircle size={18} className="motion-safe:animate-spin" aria-hidden="true" />
          추천 에셋 불러오는 중
        </div>
      ) : null}
      <div className="min-w-0">
      {usePagedCandidateGrid ? (
        <div className="grid gap-2">
          <div
            ref={candidatePagerRef}
            className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            aria-label="말풍선 후보 페이지"
            onScroll={(event) => {
              const width = event.currentTarget.clientWidth;
              if (!width) return;
              const nextPage = Math.max(0, Math.min(candidatePageCount - 1, Math.round(event.currentTarget.scrollLeft / width)));
              setCandidatePage((current) => current === nextPage ? current : nextPage);
            }}
          >
            {candidatePages.map((pageItems, pageIndex) => (
              <div key={`candidate-page-${pageIndex}`} role="group" aria-label={`${pageIndex + 1}/${candidatePageCount} 페이지`} className="grid w-full shrink-0 snap-start grid-cols-4 auto-rows-[100px] gap-2 min-[430px]:auto-rows-[112px]">
                {pageItems.map((item) => {
                  if (item.kind === "upload") return renderUploadTile(true);
                  if (item.kind === "loadMore") return renderLoadMoreTile(true);
                  return renderCandidateTile(item.candidate, true);
                })}
                {Array.from({ length: mobileCandidatePageSize - pageItems.length }, (_, emptyIndex) => (
                  <span key={`candidate-page-${pageIndex}-empty-${emptyIndex}`} aria-hidden="true" />
                ))}
              </div>
            ))}
          </div>
          {candidatePageCount > 1 ? (
            <div className="flex items-center justify-center gap-1.5" role="status" aria-live="polite" aria-label={`후보 ${candidatePage + 1}/${candidatePageCount} 페이지`}>
              {Array.from({ length: candidatePageCount }, (_, pageIndex) => (
                <span key={`candidate-page-indicator-${pageIndex}`} className={`rounded-full transition ${candidatePage === pageIndex ? "size-2 bg-tt-ink" : "size-1.5 bg-tt-line-strong"}`} aria-hidden="true" />
              ))}
              <span className="sr-only">후보 {candidatePage + 1}/{candidatePageCount} 페이지</span>
            </div>
          ) : null}
        </div>
      ) : (
        <div className={candidateGridExpanded ? expandedCollectionClassName : "flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"}>
          {renderUploadTile(candidateGridExpanded)}
          {orderedCandidates.map((candidate) => renderCandidateTile(candidate, candidateGridExpanded))}
          {hasMoreAdminAssets ? renderLoadMoreTile(candidateGridExpanded) : null}
        </div>
      )}
      </div>

      <input
        ref={(node) => {
          fileInputRefs.current[slot.id] = node;
        }}
        className="hidden"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={(event) => onUpload(slot, event.currentTarget.files)}
      />

<BubbleSlotActions {...props} slot={slot} density="compact" controller={controller} bubbleColorAction={props.bubbleColorAction} />
    </div>
  );
}
