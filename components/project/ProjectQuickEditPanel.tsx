"use client";

import { BubbleSlotActions } from "./slot-editor/BubbleSlotActions";
import { AdminAssetPlaceholderCard, CandidateCard, CandidateLoadMore, CandidateSkeletonCard } from "./slot-editor/CandidateCard";
import { ColorEditorCore, getThemeSwatchColors } from "./slot-editor/ColorEditorCore";
import { useImageDropAndPaste, useSlotEditorViewport } from "./slot-editor/useImageDropAndPaste";

import { SelectionIndicator } from "@/components/common/SelectionIndicator";
import { BackgroundSourceControls } from "@/components/project/slot-editor/BackgroundSourceControls";
import { getSlotColorState } from "@/components/project/slot-editor/colorState";
import type { SlotColorState, SlotEditorSharedProps } from "@/components/project/slot-editor/types";
import { useSlotEditorController } from "@/components/project/slot-editor/useSlotEditorController";
import { getSlotCapabilities } from "@/components/project/slotCapabilities";
import { SplashComposeControl } from "./SplashComposeControl";

import { getCandidateLayoutKind } from "@/components/project/candidateLayout";
import { getDefaultColor, getDerivedColorLink, getResolvedColor, isRemovableUploadCandidate, type SlotCandidate } from "@/components/project/projectModel";
import type { ThemeAssetSlot } from "@/lib/theme/templates";
import * as Tooltip from "@radix-ui/react-tooltip";
import { ImagePlus, LoaderCircle, Maximize2, Minimize2 } from "lucide-react";
import { useEffect, useState } from "react";

export type ProjectQuickEditPanelProps = SlotEditorSharedProps & {
  candidateOpen: boolean;
  onToggleCandidates: () => void;
};

export function ProjectQuickEditPanel(props: ProjectQuickEditPanelProps) {
  const pair = props.slot ? getSlotCapabilities(props.slot, props.slots).backgroundPair : null;
  if (pair) {
    return (
      <BackgroundSourceControls
        key={pair.imageSlot.id}
        {...props}
        imageSlot={pair.imageSlot}
        colorSlot={pair.colorSlot}
        renderImage={({ onCandidateApplied }) => <StandaloneQuickEditPanel {...props} slot={pair.imageSlot} onCandidateApplied={onCandidateApplied} />}
        // 색상 모드도 데스크톱 `ColorEditor`를 그린다. 예전에는 모바일 `ColorControls`가 끼어들어
        // 제목·자동/직접 전환·투명도 입력·오류 문구가 사라졌다.
        renderColor={() => <StandaloneQuickEditPanel {...props} slot={pair.colorSlot} colorState={getSlotColorState(props, pair.colorSlot, pair)} />}
      />
    );
  }
  return <StandaloneQuickEditPanel {...props} />;
}

function StandaloneQuickEditPanel({
  colorState,
  onCandidateApplied,
  ...props
}: ProjectQuickEditPanelProps & { colorState?: SlotColorState; onCandidateApplied?: () => void }) {
  const {
    slot, slots, uploads, colors, selections, adminAssets, hasMoreAdminAssets, isLoadingAdminAssets, allowTemplateAssetRemoval,
    templateId, template, platform, fileInputRefs, onUpload, onRemoveUpload, onColorChange, onUnlinkColor, canApplyAutoColorToAll, autoColorSummary, onApplyAutoColorToAll,
    candidateOpen, onToggleCandidates, onLoadMoreAdminAssets,
  } = props;
  const { recommendedColor, contrastWarning, isAutoColor, canApplyAutoColor, onApplyAutoColor } = colorState ?? getSlotColorState(props, slot, null);
  const controller = useSlotEditorController(slot, props, { onCandidateApplied });
  const { capabilities, candidates, removableUploadIds, selectedPickerCandidate, applyCandidate } = controller;

  const enabled = useSlotEditorViewport("desktop");
  const { dragActive, pasteFeedback, dropZoneProps } = useImageDropAndPaste({ slot, onFiles: onUpload, enabled });
  if (!slot) return null;

  const candidatePicker = (
    <CandidatePicker
        slot={slot}
        candidates={candidates}
        selectedCandidate={selectedPickerCandidate}
        isOpen={candidateOpen}
        onToggle={onToggleCandidates}
        onApplyCandidate={applyCandidate}
        hasMoreAdminAssets={hasMoreAdminAssets}
        isLoadingAdminAssets={isLoadingAdminAssets}
        onLoadMoreAdminAssets={onLoadMoreAdminAssets}
        removableUploadIds={removableUploadIds}
        allowTemplateAssetRemoval={allowTemplateAssetRemoval}
        onRemoveUpload={(uploadId) => onRemoveUpload(slot, uploadId)}
      />
  );

  return (
    <div key={capabilities?.candidateContextKey} className={`tt-slot-enter grid min-h-0 content-start ${slot.kind === "color" ? "gap-0" : "gap-tt-6"}`}>
      {slot.kind !== "color" ? candidatePicker : null}

      <section className={`grid min-h-0 content-start gap-tt-4 ${slot.kind === "color" ? "" : "rounded-xl border border-[var(--tt-line)] bg-white p-tt-4 shadow-[0_12px_28px_rgba(15,23,42,0.04)] lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none"}`}>
        {slot.kind === "color" ? (
          <ColorEditorCore density="desktop" slot={slot} platform={platform} value={getResolvedColor(slot, colors, selections, templateId, template, slots) ?? getDefaultColor(slot, templateId, template)} onChange={onColorChange} recommendedColor={recommendedColor} contrastWarning={contrastWarning} isAutoColor={isAutoColor} canApplyAutoColor={canApplyAutoColor} canApplyAutoColorToAll={canApplyAutoColorToAll} autoColorSummary={autoColorSummary} onApplyAutoColor={onApplyAutoColor} onApplyAutoColorToAll={onApplyAutoColorToAll} derivedLink={getDerivedColorLink(slot, colors, selections, templateId, template, slots)} onRestoreDerivedLink={() => onUnlinkColor(slot)} palette={candidatePicker} themeColors={getThemeSwatchColors(candidates)} />
        ) : (
          <>
            {capabilities?.canComposeSplash ? <SplashComposeControl {...{ slot, slots, uploads, colors, selections, templateId, template, adminAssets, onUpload }} /> : null}
            <input
              ref={(node) => {
                fileInputRefs.current[slot.id] = node;
              }}
              className="hidden"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(event) => onUpload(slot, event.currentTarget.files)}
            />

            <div
              role="button"
              tabIndex={0}
              aria-label="이미지 추가"
              className={`group grid min-h-[200px] cursor-pointer content-center gap-tt-3 rounded-xl border-2 border-dashed p-tt-4 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)] ${dragActive || pasteFeedback ? "border-[var(--tt-focus-ring)] bg-[var(--tt-surface-quiet)]" : "border-[var(--tt-line-dashed)] bg-[var(--tt-surface-faint)] hover:border-[var(--tt-line-strong)] hover:bg-[var(--tt-surface-quiet)]"}`}
              onClick={() => fileInputRefs.current[slot.id]?.click()}
              onKeyDown={(event) => {
                if (event.target !== event.currentTarget) return;
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                fileInputRefs.current[slot.id]?.click();
              }}
              {...dropZoneProps}
            >
              <div className="grid justify-items-center gap-3 text-center">
                <ImagePlus size={32} aria-hidden="true" className="text-tt-ink-muted motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:-translate-y-1 motion-safe:group-hover:scale-105" />
                <p className="text-xs font-medium text-tt-ink-soft">끌어다 놓기 또는 붙여넣기</p>
                <p className="text-xs font-medium text-tt-ink-soft">{slot.constraints?.recommendedSize ? `권장 크기 ${slot.constraints.recommendedSize.width} × ${slot.constraints.recommendedSize.height}px · 비율 ${slot.constraints.recommendedSize.width}:${slot.constraints.recommendedSize.height} · ` : ""}PNG 권장</p>
                <p className="sr-only" role="status">{pasteFeedback ? "클립보드 이미지를 추가했습니다." : ""}</p>
              </div>
            </div>

<BubbleSlotActions {...props} slot={slot} density="desktop" controller={controller} />

          </>
        )}
      </section>
    </div>
  );
}

function CandidatePicker({
  slot,
  candidates,
  selectedCandidate,
  isOpen,
  onToggle,
  onApplyCandidate,
  removableUploadIds,
  allowTemplateAssetRemoval,
  onRemoveUpload,
  hasMoreAdminAssets,
  isLoadingAdminAssets,
  onLoadMoreAdminAssets,
}: {
  slot: ThemeAssetSlot;
  candidates: SlotCandidate[];
  selectedCandidate?: SlotCandidate;
  isOpen: boolean;
  onToggle: () => void;
  onApplyCandidate: (candidate: SlotCandidate) => void;
  removableUploadIds: Set<string>;
  allowTemplateAssetRemoval: boolean;
  onRemoveUpload: (uploadId: string) => void;
  hasMoreAdminAssets: boolean;
  isLoadingAdminAssets: boolean;
  onLoadMoreAdminAssets: () => void;
}) {
  type CandidateGroup = { key: SlotCandidate["source"] | "neutral" | "matching"; label: string; items: SlotCandidate[]; persistent?: boolean };
  const defaultCandidates = candidates.filter((candidate) => candidate.source === "default");
  const preferredSource = selectedCandidate?.source === "default"
    ? slot.kind === "color" ? "palette" : "admin"
    : selectedCandidate?.source;
  const groups: CandidateGroup[] = [
    {
      key: "admin" as const,
      label: "추천 에셋",
      items: [
        ...(slot.kind === "color" ? [] : defaultCandidates),
        ...candidates.filter((candidate) => candidate.source === "admin"),
      ],
      persistent: slot.kind !== "color",
    },
    {
      key: "palette" as const,
      label: "현재 테마",
      items: candidates.filter((candidate) => candidate.source === "palette" && candidate.paletteGroup === "current"),
      persistent: slot.kind === "color",
    },
    { key: "neutral" as const, label: "뉴트럴", items: candidates.filter((candidate) => candidate.paletteGroup === "neutral"), persistent: slot.kind === "color" },
    { key: "matching" as const, label: "어울리는 색", items: candidates.filter((candidate) => candidate.paletteGroup === "matching"), persistent: slot.kind === "color" },
    { key: "template" as const, label: "템플릿 에셋", items: candidates.filter((candidate) => candidate.source === "template") },
    { key: "upload" as const, label: "내 업로드", items: candidates.filter((candidate) => candidate.source === "upload") },
    { key: "creator" as const, label: "제작자 후보", items: candidates.filter((candidate) => candidate.source === "creator") },
  ].filter((group) => (slot.kind !== "color" ? group.key !== "palette" && group.key !== "neutral" && group.key !== "matching" : group.key === "palette" || group.key === "neutral" || group.key === "matching") && (group.persistent || group.items.length > 0));

  const preferredTab = slot.kind === "color" ? "palette" : preferredSource ?? groups[0]?.key;
  const [activeTab, setActiveTab] = useState<CandidateGroup["key"] | undefined>(preferredTab);

  useEffect(() => {
    if (!groups.some((group) => group.key === activeTab)) {
      setActiveTab(preferredTab);
    }
  }, [activeTab, groups, preferredTab]);

  const activeGroup = groups.find((group) => group.key === activeTab) ?? groups[0];
  const layoutKind = getCandidateLayoutKind(slot);
  const compactCapacity = layoutKind === "wallpaper" ? 6 : layoutKind === "color" ? 8 : 4;
  const canToggle = isOpen || activeGroup.items.length > compactCapacity || (activeGroup.key === "admin" && hasMoreAdminAssets);
  const collectionClassName = layoutKind === "color" ? "grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-3 p-1 lg:grid-cols-[repeat(auto-fill,minmax(48px,1fr))]" : isOpen
    ? "flex flex-wrap gap-tt-2"
    : "flex max-h-60 flex-wrap gap-2 overflow-y-auto pb-1 pr-1 [scrollbar-color:var(--tt-ink-muted)_var(--tt-surface-quiet)] [scrollbar-gutter:stable] [scrollbar-width:thin] [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-tt-ink-muted [&::-webkit-scrollbar-track]:rounded-full [&::-webkit-scrollbar-track]:bg-tt-surface-quiet";

  return (
    <Tooltip.Provider delayDuration={0}><section className={slot.kind === "color" ? "overflow-hidden" : "overflow-hidden rounded-xl border border-[var(--tt-line)] bg-white px-4 py-4 shadow-[0_10px_24px_rgba(15,23,42,0.04)] lg:border-0 lg:bg-transparent lg:px-0 lg:shadow-none"}>
      <div className="flex items-start justify-between gap-3">
        <div className={`relative flex min-w-0 flex-1 items-center gap-1 ${layoutKind === "color" ? "overflow-x-auto [&>button]:shrink-0" : "flex-wrap"}`}>
          {slot.kind !== "color" ? <h2 className="mr-2 text-xl font-bold text-[var(--tt-ink)]">{slot.label}</h2> : null}
          {slot.kind === "color" && groups.length > 1 ? <SelectionIndicator activeKey={activeGroup.key} className="rounded-xl bg-tt-surface-quiet" /> : null}
          {groups.length > 1 && groups.map((group) => (
            <button
              key={group.key}
              type="button"
              data-indicator-active={activeGroup.key === group.key ? "" : undefined}
              className="tt-editor-choice tt-press relative z-10 inline-flex h-10 items-center rounded-xl px-2 text-[12px] font-semibold text-[var(--tt-ink)]"
              aria-pressed={activeGroup.key === group.key}
              onClick={() => setActiveTab(group.key)}
            >
              <span>{group.label}</span>
              {group.key === "admin" && isLoadingAdminAssets ? (
                <LoaderCircle className="ml-1.5 size-3.5 motion-safe:animate-spin" aria-hidden="true" />
              ) : null}
            </button>
          ))}
        </div>

        {canToggle ? (
          <Tooltip.Provider delayDuration={260} skipDelayDuration={100}><Tooltip.Root><Tooltip.Trigger asChild><button
            type="button"
            className="tt-press grid size-10 shrink-0 place-items-center rounded-lg text-[var(--tt-ink)] transition hover:bg-[var(--tt-surface-quiet)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]"
            onClick={onToggle}
            aria-expanded={isOpen}
            aria-label={isOpen ? "간단히 보기" : "전체 보기"}
          >
            {isOpen ? <Minimize2 size={16} aria-hidden="true" /> : <Maximize2 size={16} aria-hidden="true" />}
          </button></Tooltip.Trigger><Tooltip.Portal><Tooltip.Content side="top" sideOffset={6} className="radix-tooltip-content z-[80] rounded-lg border border-tt-line bg-tt-surface px-3 py-2 text-xs font-semibold text-tt-ink shadow-lg">{isOpen ? "간단히 보기" : "전체 보기"}<Tooltip.Arrow className="fill-white" /></Tooltip.Content></Tooltip.Portal></Tooltip.Root></Tooltip.Provider>
        ) : null}
      </div>

      {activeGroup ? (
        <div className={`relative mt-4 grid gap-3 ${layoutKind !== "color" && !isOpen && canToggle ? "after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-2 after:bg-gradient-to-t after:from-black/[0.03] after:to-transparent" : ""}`}>
          <div
            className={collectionClassName}
            aria-busy={activeGroup.key === "admin" && isLoadingAdminAssets}
          >
            {activeGroup.items.length > 0 ? activeGroup.items.map((candidate) => (
              <CandidateCard
                key={candidate.id}
                candidate={candidate}
                layoutKind={layoutKind}
                onApply={onApplyCandidate}
                onRemove={isRemovableUploadCandidate(candidate, { allowTemplateAssetRemoval }) && removableUploadIds.has(candidate.id) ? onRemoveUpload : undefined}
              />
            )) : activeGroup.key === "admin" && !isLoadingAdminAssets ? (
              <AdminAssetPlaceholderCard layoutKind={layoutKind} />
            ) : null}
            {activeGroup.key === "admin" && isLoadingAdminAssets
              ? Array.from({ length: isOpen ? 8 : 5 }, (_, index) => (
                <CandidateSkeletonCard key={`admin-asset-skeleton-${index}`} layoutKind={layoutKind} />
              ))
              : null}
            {activeGroup.key === "admin" && hasMoreAdminAssets ? (
              <CandidateLoadMore {...{ layoutKind, onLoadMoreAdminAssets, isLoadingAdminAssets }} />
            ) : null}
          </div>
          {activeGroup.key === "admin" && isLoadingAdminAssets ? (
            <p className="sr-only" role="status">추천 에셋을 불러오는 중입니다.</p>
          ) : null}
        </div>
      ) : null}
    </section></Tooltip.Provider>
  );
}
