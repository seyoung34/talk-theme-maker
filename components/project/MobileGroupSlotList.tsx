"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ChevronDown, ImageOff, Info } from "lucide-react";
import { SelectionIndicator } from "@/components/common/SelectionIndicator";
import { MobileDisclosure } from "@/components/project/MobileDisclosure";
import type { ThemeAssetSlot, ThemeTemplate, ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemeSlotGroup } from "@/lib/theme/types";
import { buildSlotCandidates, groupLabels, isSlotColorLinked, slotStatusLabel, type SlotCandidateSelections, type SlotColors, type SlotUploads } from "@/components/project/projectModel";
import { getStatusColorPreview } from "@/components/project/projectImporterHelpers";
import { getSlotCapabilities } from "@/components/project/slotCapabilities";
import { getListSlots, getSlotThumbnailUrl, splitSlotsByLevel } from "@/components/project/slotListModel";
import { useSharedUploadPreviewUrls } from "@/components/project/slot-editor/UploadPreviewUrlsContext";
import type { SlotContrastWarning } from "@/components/project/slotContrast";
import type { AdminAssetCandidate } from "@/lib/theme/adminAssets";

export function MobileGroupSlotList({
  groups,
  activeGroup,
  onSelectGroup,
  slots,
  compatibilitySlots = [],
  allSlots,
  selectedSlotId,
  uploads,
  colors,
  selections,
  templateId,
  template,
  adminAssets = [],
  contrastWarnings = {},
  onSelectSlot,
}: {
  groups: ThemeSlotGroup[];
  activeGroup: ThemeSlotGroup;
  onSelectGroup: (group: ThemeSlotGroup) => void;
  /** 이 그룹에서 **그릴** 슬롯. 섹션·그룹으로 이미 걸러져 있다. */
  slots: ThemeAssetSlot[];
  /** 관리자만 여는 원본/호환 슬롯. 기본 편집 슬롯과 별도 disclosure로 그린다. */
  compatibilitySlots?: ThemeAssetSlot[];
  /** 값을 **해석할 때** 쓰는 전체 슬롯 목록. 연동 기준 슬롯은 다른 그룹에 있을 수 있다. */
  allSlots: ThemeAssetSlot[];
  selectedSlotId?: string;
  uploads: SlotUploads;
  colors: SlotColors;
  selections: SlotCandidateSelections;
  templateId: ThemeTemplateId;
  template: ThemeTemplate;
  adminAssets?: AdminAssetCandidate[];
  contrastWarnings?: Record<string, SlotContrastWarning>;
  onSelectSlot: (slot: ThemeAssetSlot) => void;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [compatibilityOpen, setCompatibilityOpen] = useState(false);
  const uploadPreviewUrls = useSharedUploadPreviewUrls(uploads);
  // 배경 짝의 색상 슬롯은 이미지 행의 색상 모드로 합쳐진다. 데스크톱 레일과 같은 규칙을 쓴다.
  const listSlots = useMemo(() => getListSlots(slots, allSlots), [slots, allSlots]);
  const { basicSlots, advancedSlots } = useMemo(() => splitSlotsByLevel(listSlots), [listSlots]);
  const selectedSlot = [...listSlots, ...compatibilitySlots].find((slot) => slot.id === selectedSlotId);
  // 배경 짝은 슬롯 하나가 이미지|색상 전환을 품고 있어 고를 대상이 따로 없다.
  const hideSlotPicker = Boolean(selectedSlot && getSlotCapabilities(selectedSlot, allSlots).backgroundPair);
  const selectedStatus = selectedSlot ? slotStatusLabel(selectedSlot, uploads, colors, selections, templateId, template, allSlots) : undefined;
  const selectedWarning = selectedSlot ? contrastWarnings[selectedSlot.id] : undefined;

  useEffect(() => {
    if (compatibilitySlots.some((slot) => slot.id === selectedSlotId)) setCompatibilityOpen(true);
  }, [compatibilitySlots, selectedSlotId]);

  return (
    // 그룹 탭의 sticky 범위를 슬롯 목록이 아닌 전체 시트 콘텐츠로 잡는다.
    <div className="contents">
      <div className="sticky top-0 z-40 flex min-w-0 gap-1.5 bg-tt-surface overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <SelectionIndicator preset="calm" activeKey={activeGroup} className="tt-group-indicator rounded-xl" />
        {groups.map((group) => (
          <button
            key={group}
            type="button"
            aria-pressed={group === activeGroup}
            data-indicator-active={group === activeGroup ? "" : undefined}
            className={`tt-editor-choice tt-group-choice relative min-h-11 min-w-11 shrink-0 whitespace-nowrap rounded-xl px-3 text-[13px] ${group === activeGroup ? "font-bold text-tt-ink" : "font-medium text-tt-ink-soft"}`}
            onClick={() => {
              onSelectGroup(group);
              setPickerOpen(false);
              setAdvancedOpen(false);
              setCompatibilityOpen(false);
            }}
          >
            {groupLabels[group]}
          </button>
        ))}
      </div>

      {!hideSlotPicker ? (
        <div>
          <button
            type="button"
            className="flex min-h-11 w-full items-center gap-2.5 rounded-xl border border-tt-line-strong bg-tt-surface-quiet px-3 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring"
            aria-expanded={pickerOpen}
            onClick={() => setPickerOpen((current) => !current)}
          >
            {selectedSlot ? (
              <SlotPreviewChip slot={selectedSlot} allSlots={allSlots} status={selectedStatus ?? ""} thumbnailUrl={getSlotThumbnailUrl(selectedSlot, uploads, selections, templateId, template, allSlots, uploadPreviewUrls)} />
            ) : (
              <span className="min-w-0 flex-1 text-[13px] font-semibold text-tt-ink-soft">요소 선택</span>
            )}
            {selectedWarning ? (
              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] font-bold text-amber-800">
                <AlertTriangle size={10} aria-hidden="true" />
                대비
              </span>
            ) : null}
            <span className="shrink-0 text-[12px] font-bold text-tt-ink-soft">{listSlots.length + compatibilitySlots.length}개</span>
            <ChevronDown size={16} className={`shrink-0 text-tt-ink transition-transform ${pickerOpen ? "rotate-180" : ""}`} aria-hidden="true" />
          </button>

          <MobileDisclosure open={pickerOpen}>
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-0.5 pt-1.5">
              {basicSlots.map((slot) => (
                <MobileSlotOption
                  key={slot.id}
                  allSlots={allSlots}
                  slot={slot}
                  selected={selectedSlotId === slot.id}
                  status={slotStatusLabel(slot, uploads, colors, selections, templateId, template, allSlots)}
                  appliedTitle={getAppliedCandidateTitle(slot, uploads, colors, selections, templateId, template, allSlots, adminAssets)}
                  warning={contrastWarnings[slot.id]}
                  linked={isSlotColorLinked(slot, colors, selections, templateId, template, allSlots)}
                  onSelect={() => {
                    onSelectSlot(slot);
                    setPickerOpen(false);
                  }}
                />
              ))}
              {advancedSlots.length > 0 ? (
                <div className="mt-1 border-t border-tt-line pt-1">
                  <button
                    type="button"
                    className="flex min-h-11 w-full items-center justify-between rounded-lg px-2 text-left text-[11.5px] font-bold text-tt-ink-soft transition hover:bg-tt-surface/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring"
                    aria-expanded={advancedOpen}
                    onClick={() => setAdvancedOpen((current) => !current)}
                  >
                    <span>고급 옵션</span>
                    <ChevronDown size={14} className={`shrink-0 text-tt-ink-muted transition-transform ${advancedOpen ? "rotate-180" : ""}`} aria-hidden="true" />
                  </button>
                  <MobileDisclosure open={advancedOpen}>
                    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-0.5 pt-1">
                      {advancedSlots.map((slot) => (
                        <MobileSlotOption
                          key={slot.id}
                          allSlots={allSlots}
                          slot={slot}
                          selected={selectedSlotId === slot.id}
                          status={slotStatusLabel(slot, uploads, colors, selections, templateId, template, allSlots)}
                          appliedTitle={getAppliedCandidateTitle(slot, uploads, colors, selections, templateId, template, allSlots, adminAssets)}
                          warning={contrastWarnings[slot.id]}
                          linked={isSlotColorLinked(slot, colors, selections, templateId, template, allSlots)}
                          onSelect={() => {
                            onSelectSlot(slot);
                            setPickerOpen(false);
                          }}
                        />
                      ))}
                    </div>
                  </MobileDisclosure>
                </div>
              ) : null}
              {compatibilitySlots.length > 0 ? (
                <div className="mt-1 border-t border-tt-line pt-1">
                  <button
                    type="button"
                    className="flex min-h-11 w-full items-center justify-between rounded-lg px-2 text-left text-[11.5px] font-bold text-tt-ink-soft transition hover:bg-tt-surface/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring"
                    aria-expanded={compatibilityOpen}
                    onClick={() => setCompatibilityOpen((current) => !current)}
                  >
                    <span>고급 호환 에셋</span>
                    <ChevronDown size={14} className={`shrink-0 text-tt-ink-muted transition-transform ${compatibilityOpen ? "rotate-180" : ""}`} aria-hidden="true" />
                  </button>
                  <MobileDisclosure open={compatibilityOpen}>
                    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-0.5 pt-1">
                      <p className="px-2 pb-1 text-[11px] font-medium leading-relaxed text-tt-ink-soft">이전 Android 리소스와 개별 호환 출력을 점검할 때만 수정하세요.</p>
                      {compatibilitySlots.map((slot) => (
                        <MobileSlotOption
                          key={slot.id}
                          allSlots={allSlots}
                          slot={slot}
                          selected={selectedSlotId === slot.id}
                          status={slotStatusLabel(slot, uploads, colors, selections, templateId, template, allSlots)}
                          appliedTitle={getAppliedCandidateTitle(slot, uploads, colors, selections, templateId, template, allSlots, adminAssets)}
                          warning={contrastWarnings[slot.id]}
                          linked={isSlotColorLinked(slot, colors, selections, templateId, template, allSlots)}
                          onSelect={() => {
                            onSelectSlot(slot);
                            setPickerOpen(false);
                          }}
                        />
                      ))}
                    </div>
                  </MobileDisclosure>
                </div>
              ) : null}
            </div>
          </MobileDisclosure>
        </div>
      ) : null}
    </div>
  );
}

function SlotPreviewChip({ slot, allSlots, status, thumbnailUrl }: { slot: ThemeAssetSlot; allSlots: ThemeAssetSlot[]; status: string; thumbnailUrl?: string }) {
  const colorPreview = slot.kind === "color" ? getStatusColorPreview(status) : null;
  const { displayLabel, badge } = getSlotCapabilities(slot, allSlots);
  return (
    <span className="flex items-center flex-1 min-w-0 gap-2">
      <span className="grid size-6 shrink-0 place-items-center overflow-hidden rounded-md border border-black/10 bg-tt-surface-faint" aria-hidden="true">
        {colorPreview ? <span className="block h-full w-full" style={{ backgroundColor: colorPreview }} /> : thumbnailUrl ? <span className="block h-full w-full bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${thumbnailUrl})` }} /> : <ImageOff size={11} className="text-tt-ink-muted" />}
      </span>
      <span className="flex-1 min-w-0">
        <span className="block truncate text-[13px] font-bold text-tt-ink">{displayLabel}{badge ? <span className="ml-2 text-[11px] text-tt-ink-muted">{badge}</span> : null}</span>
      </span>
    </span>
  );
}

function MobileSlotOption({ allSlots, slot, selected, status, appliedTitle, warning, linked, onSelect }: { allSlots: ThemeAssetSlot[]; slot: ThemeAssetSlot; selected: boolean; status: string; appliedTitle?: string; warning?: SlotContrastWarning; linked?: boolean; onSelect: () => void }) {
  const [tooltipOpen, setTooltipOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const { displayLabel, badge } = getSlotCapabilities(slot, allSlots);
  const isColor = slot.kind === "color";
  const colorPreview = isColor ? getStatusColorPreview(status) : null;

  useEffect(() => {
    if (!tooltipOpen) return;
    const timer = window.setTimeout(() => setTooltipOpen(false), 3200);
    const handlePointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setTooltipOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [tooltipOpen]);

  return (
    <div ref={containerRef} className="relative flex min-w-0 items-center">
      <button
        type="button"
        className={`flex min-h-12 w-full items-center gap-2 rounded-lg px-2 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring ${selected ? "bg-[var(--tt-choice-slot-selected)] text-tt-ink" : "text-tt-ink-soft hover:bg-tt-surface-quiet"}`}
        aria-pressed={selected}
        onClick={onSelect}
      >
        <span title={displayLabel} className={`min-w-0 flex-1 truncate text-[12.5px] ${selected ? "font-bold" : "font-semibold"}`}>{displayLabel}</span>
        {badge ? <span className="shrink-0 whitespace-nowrap text-[11px] font-bold text-tt-ink-muted">{badge}</span> : null}
        {linked ? <span className="shrink-0 whitespace-nowrap rounded-full bg-tt-surface-quiet px-1.5 py-0.5 text-[11px] font-bold text-tt-ink-soft">자동</span> : null}
        {warning ? <AlertTriangle size={12} className="shrink-0 text-amber-600" aria-hidden="true" /> : null}
        {isColor ? (
          <span
            className="size-4 shrink-0 rounded-md border border-black/10 bg-tt-surface-faint"
            style={colorPreview ? { backgroundColor: colorPreview } : undefined}
            aria-hidden="true"
          />
        ) : (
          <span className="max-w-[40%] min-w-0 shrink truncate text-[11px] font-medium text-tt-ink-muted">{appliedTitle ?? status}</span>
        )}
        {slot.note ? <span className="w-11 shrink-0" aria-hidden="true" /> : null}
      </button>
      {slot.note ? (
        <>
          <button
            type="button"
            className={`absolute right-2 top-1/2 -translate-y-1/2 grid size-11 shrink-0 place-items-center rounded-md transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring ${tooltipOpen ? "text-tt-link" : "text-tt-ink-muted hover:text-tt-ink-soft"}`}
            aria-label={`${slot.label} 설명`}
            aria-expanded={tooltipOpen}
            onClick={(event) => {
              event.stopPropagation();
              setTooltipOpen((current) => !current);
            }}
          >
            <Info size={14} aria-hidden="true" />
          </button>
          {tooltipOpen ? (
            <div
              role="tooltip"
              className="absolute right-1 top-[calc(100%-1px)] z-10 max-w-[220px] rounded-xl border border-tt-line-strong bg-tt-surface px-2.5 py-1.5 text-[11px] font-medium leading-snug text-tt-ink-soft shadow-lg ring-1 ring-black/5"
            >
              <span className="absolute -top-1 right-3 size-2 rotate-45 border-l border-t border-tt-line-strong bg-tt-surface" aria-hidden="true" />
              {slot.note}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function getAppliedCandidateTitle(
  slot: ThemeAssetSlot,
  uploads: SlotUploads,
  colors: SlotColors,
  selections: SlotCandidateSelections,
  templateId: ThemeTemplateId,
  template: ThemeTemplate,
  slots: ThemeAssetSlot[],
  adminAssets: AdminAssetCandidate[],
) {
  if (slot.kind === "color") return undefined;
  const candidates = buildSlotCandidates(slot, uploads, colors, selections, templateId, template, slots, adminAssets);
  return candidates.find((candidate) => candidate.selected)?.title;
}
