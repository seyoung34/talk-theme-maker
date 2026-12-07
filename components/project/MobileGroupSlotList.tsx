"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ChevronDown, ImageOff, Info } from "lucide-react";
import type { ThemeAssetSlot, ThemeTemplate, ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemeSlotGroup } from "@/lib/theme/types";
import { buildSlotCandidates, groupLabels, isSlotColorLinked, slotStatusLabel, type SlotCandidateSelections, type SlotColors, type SlotUploads } from "@/components/project/projectModel";
import { getStatusColorPreview } from "@/components/project/projectImporterHelpers";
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
  hideSlotPicker = false,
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
  hideSlotPicker?: boolean;
  onSelectSlot: (slot: ThemeAssetSlot) => void;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [compatibilityOpen, setCompatibilityOpen] = useState(false);
  const basicSlots = slots.filter((slot) => slot.optionLevel !== "advanced");
  const advancedSlots = slots.filter((slot) => slot.optionLevel === "advanced");
  const selectedSlot = [...slots, ...compatibilitySlots].find((slot) => slot.id === selectedSlotId);
  const selectedStatus = selectedSlot ? slotStatusLabel(selectedSlot, uploads, colors, selections, templateId, template, allSlots) : undefined;
  const selectedWarning = selectedSlot ? contrastWarnings[selectedSlot.id] : undefined;

  useEffect(() => {
    if (compatibilitySlots.some((slot) => slot.id === selectedSlotId)) setCompatibilityOpen(true);
  }, [compatibilitySlots, selectedSlotId]);

  return (
    // 그룹 탭의 sticky 범위를 슬롯 목록이 아닌 전체 시트 콘텐츠로 잡는다.
    <div className="contents">
      <div className="sticky top-0 z-10 flex min-w-0 gap-1.5 bg-tt-surface overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {groups.map((group) => (
          <button
            key={group}
            type="button"
            className={`min-h-11 shrink-0 whitespace-nowrap px-3 text-[12.5px] font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring ${group === activeGroup ? "text-tt-ink underline underline-offset-8" : "text-tt-ink-muted"}`}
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
        <div className="grid gap-1.5">
          <button
            type="button"
            className="flex min-h-11 w-full items-center gap-2.5 rounded-xl border border-tt-line-strong bg-tt-surface-quiet px-3 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring"
            aria-expanded={pickerOpen}
            onClick={() => setPickerOpen((current) => !current)}
          >
            {selectedSlot ? (
              <SlotPreviewChip slot={selectedSlot} status={selectedStatus ?? ""} />
            ) : (
              <span className="min-w-0 flex-1 text-[13px] font-semibold text-tt-ink-soft">슬롯을 선택하세요</span>
            )}
            {selectedWarning ? (
              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] font-bold text-amber-800">
                <AlertTriangle size={10} aria-hidden="true" />
                대비
              </span>
            ) : null}
            <span className="shrink-0 text-[12px] font-bold text-tt-ink-soft">{slots.length + compatibilitySlots.length}개</span>
            <ChevronDown size={16} className={`shrink-0 text-tt-ink transition-transform ${pickerOpen ? "rotate-180" : ""}`} aria-hidden="true" />
          </button>

          {pickerOpen ? (
            <div className="grid divide-y divide-tt-line">
              {basicSlots.map((slot) => (
                <MobileSlotOption
                  key={slot.id}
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
                <div className="grid gap-1 mt-1">
                  <button
                    type="button"
                    className="flex min-h-10 items-center justify-between rounded-lg px-2 text-left text-[11.5px] font-bold text-tt-ink-soft transition hover:bg-tt-surface/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring"
                    aria-expanded={advancedOpen}
                    onClick={() => setAdvancedOpen((current) => !current)}
                  >
                    <span>고급 옵션</span>
                    <ChevronDown size={14} className={`shrink-0 text-tt-ink-muted transition-transform ${advancedOpen ? "rotate-180" : ""}`} aria-hidden="true" />
                  </button>
                  {advancedOpen ? advancedSlots.map((slot) => (
                    <MobileSlotOption
                      key={slot.id}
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
                  )) : null}
                </div>
              ) : null}
              {compatibilitySlots.length > 0 ? (
                <div className="grid gap-1 mt-1 border-t border-tt-line pt-1">
                  <button
                    type="button"
                    className="flex min-h-10 items-center justify-between rounded-lg px-2 text-left text-[11.5px] font-bold text-tt-ink-soft transition hover:bg-tt-surface/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring"
                    aria-expanded={compatibilityOpen}
                    onClick={() => setCompatibilityOpen((current) => !current)}
                  >
                    <span>고급 호환 에셋</span>
                    <ChevronDown size={14} className={`shrink-0 text-tt-ink-muted transition-transform ${compatibilityOpen ? "rotate-180" : ""}`} aria-hidden="true" />
                  </button>
                  {compatibilityOpen ? (
                    <>
                      <p className="px-2 pb-1 text-[11px] font-medium leading-relaxed text-tt-ink-soft">이전 Android 리소스와 개별 호환 출력을 점검할 때만 수정하세요.</p>
                      {compatibilitySlots.map((slot) => (
                        <MobileSlotOption
                          key={slot.id}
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
                    </>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function SlotPreviewChip({ slot, status }: { slot: ThemeAssetSlot; status: string }) {
  const colorPreview = slot.kind === "color" ? getStatusColorPreview(status) : null;
  return (
    <span className="flex items-center flex-1 min-w-0 gap-2">
      <span className="grid size-6 shrink-0 place-items-center overflow-hidden rounded-md border border-black/10 bg-tt-surface-faint" aria-hidden="true">
        {colorPreview ? <span className="block h-full w-full" style={{ backgroundColor: colorPreview }} /> : <ImageOff size={11} className="text-tt-ink-muted" />}
      </span>
      <span className="flex-1 min-w-0">
        <span className="block truncate text-[13px] font-bold text-[#111827]">{slot.label}{slot.role.startsWith("tab_icon_") ? <span className="ml-2 text-[11px] text-tt-ink-muted">{slot.role.endsWith("_focused") ? "선택됨" : "일반"}</span> : null}</span>
      </span>
    </span>
  );
}

function MobileSlotOption({ slot, selected, status, appliedTitle, warning, linked, onSelect }: { slot: ThemeAssetSlot; selected: boolean; status: string; appliedTitle?: string; warning?: SlotContrastWarning; linked?: boolean; onSelect: () => void }) {
  const [tooltipOpen, setTooltipOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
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
    <div ref={containerRef} className="relative flex items-center">
      <button
        type="button"
        className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring ${selected ? "bg-tt-surface-quiet text-tt-link font-bold" : "text-tt-ink-soft hover:bg-tt-surface-quiet"}`}
        aria-pressed={selected}
        onClick={onSelect}
      >
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold">{slot.label}</span>
        {linked ? <span className="shrink-0 rounded-full bg-tt-surface-quiet px-1.5 py-0.5 text-[11px] font-bold text-tt-ink-soft">자동</span> : null}
        {warning ? <AlertTriangle size={12} className="shrink-0 text-amber-600" aria-hidden="true" /> : null}
        {isColor ? (
          <span
            className="size-4 shrink-0 rounded-md border border-black/10 bg-tt-surface-faint"
            style={colorPreview ? { backgroundColor: colorPreview } : undefined}
            aria-hidden="true"
          />
        ) : (
          <span className="shrink-0 truncate text-[11px] font-medium text-tt-ink-muted">{appliedTitle ?? status}</span>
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
