"use client";

import { baseCandidateId, isOwnCandidate } from "@/lib/theme/role/ownedId";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ChevronDown, Info, SlidersHorizontal } from "lucide-react";
import * as Tooltip from "@radix-ui/react-tooltip";
import type { ThemeAssetSlot, ThemeTemplate, ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemeSlotGroup } from "@/lib/theme/types";
import { disabledImageCandidateId, groupLabels, isSlotColorLinked, slotStatusLabel, type SlotCandidateSelections, type SlotColors, type SlotUploads } from "@/components/project/projectModel";
import { getInheritedSourceSlot, getResolvedAssetUrl, getSelectedUpload, isImageSlotDisabled } from "@/lib/theme/project/state";
import { useUploadPreviewUrls } from "@/components/project/hooks/useUploadPreviewUrls";
import { getStatusColorPreview, getBackgroundSourcePair } from "@/components/project/projectImporterHelpers";
import { autoMainPaletteCandidateId } from "@/lib/theme/autoColor";
import type { SlotContrastWarning } from "@/components/project/slotContrast";
import { SelectionIndicator } from "@/components/common/SelectionIndicator";

// 이미지 슬롯의 현재 적용 미리보기 URL(상속 반영). 색상 슬롯은 대상이 아니다.
function getSlotThumbnailUrl(
  slot: ThemeAssetSlot,
  uploads: SlotUploads,
  selections: SlotCandidateSelections,
  templateId: ThemeTemplateId,
  template: ThemeTemplate,
  allSlots: ThemeAssetSlot[],
  uploadPreviewUrls: Record<string, string>,
): string | undefined {
  if (slot.kind === "color" || isImageSlotDisabled(slot, selections)) return undefined;
  const sourceSlot = getInheritedSourceSlot(slot, uploads, selections, templateId, template, allSlots) ?? slot;
  const upload = getSelectedUpload(sourceSlot, uploads, selections, allSlots);
  if (upload) return uploadPreviewUrls[upload.id];
  return getResolvedAssetUrl(sourceSlot, uploads, selections, templateId, template, allSlots);
}

export function ProjectGroupRail({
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
  contrastWarnings = {},
  onSelectSlot,
  variant = "panel",
}: {
  groups: ThemeSlotGroup[];
  activeGroup: ThemeSlotGroup;
  onSelectGroup: (group: ThemeSlotGroup) => void;
  /** 이 그룹에서 **그릴** 슬롯. 섹션·그룹으로 이미 걸러져 있다. */
  slots: ThemeAssetSlot[];
  /** 관리자만 여는 원본/호환 슬롯. 기본 편집 슬롯과 별도 disclosure로 그린다. */
  compatibilitySlots?: ThemeAssetSlot[];
  /**
   * 값을 **해석할 때** 쓰는 전체 슬롯 목록.
   *
   * 연동(색상 파생·이미지 상속)은 기준 슬롯을 이 배열에서 찾는다. 그리는 목록을 그대로
   * 넘기면 기준 슬롯이 다른 그룹에 있을 때 조용히 연동이 꺼져 기본값이 표시된다.
   * 읽지 않음 숫자(말풍선 그룹)와 채팅방 배경색(배경 그룹)이 실제로 그랬다.
   */
  allSlots: ThemeAssetSlot[];
  selectedSlotId?: string;
  uploads: SlotUploads;
  colors: SlotColors;
  selections: SlotCandidateSelections;
  templateId: ThemeTemplateId;
  template: ThemeTemplate;
  contrastWarnings?: Record<string, SlotContrastWarning>;
  onSelectSlot: (slot: ThemeAssetSlot) => void;
  variant?: "panel" | "sheet";
}) {
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [compatibilityOpen, setCompatibilityOpen] = useState(false);
  const uploadPreviewUrls = useUploadPreviewUrls(uploads);
  const visibleSlots = useMemo(() => slots.filter((slot) => slot.kind !== "color" || !getBackgroundSourcePair(slot, allSlots)), [slots, allSlots]);
  const basicSlots = useMemo(() => visibleSlots.filter((slot) => slot.optionLevel !== "advanced"), [visibleSlots]);
  const advancedSlots = useMemo(() => visibleSlots.filter((slot) => slot.optionLevel === "advanced"), [visibleSlots]);
  const modifiedAdvancedCount = advancedSlots.filter((slot) => {
    if (selections[slot.id] === autoMainPaletteCandidateId) return false;
    if (colors[slot.id]) return true;
    const selectedId = selections[slot.id];
    if (!selectedId || selectedId === disabledImageCandidateId || selectedId === baseCandidateId(slot)) return false;
    return Boolean(uploads[slot.id]?.length) || !isOwnCandidate(slot, selectedId);
  }).length;

  useEffect(() => {
    if (advancedSlots.some((slot) => slot.id === selectedSlotId)) setAdvancedOpen(true);
  }, [advancedSlots, selectedSlotId]);

  useEffect(() => {
    if (compatibilitySlots.some((slot) => slot.id === selectedSlotId)) setCompatibilityOpen(true);
  }, [compatibilitySlots, selectedSlotId]);

  return (
    <Tooltip.Provider delayDuration={260} skipDelayDuration={100}>
    <aside className={variant === "sheet" ? "grid min-h-0 min-w-0 grid-rows-[auto_auto_minmax(0,1fr)] gap-tt-3 overflow-hidden" : "grid max-h-[560px] min-h-0 min-w-0 grid-rows-[auto_auto_minmax(0,1fr)] gap-tt-4 overflow-hidden p-tt-2 md:max-h-none"}>
        <div className={`relative flex min-w-0 gap-2 overflow-x-auto pb-1 [scrollbar-width:thin] ${variant === "sheet" ? "" : "lg:grid lg:overflow-visible lg:pb-0"}`}>
          {variant === "panel" ? <SelectionIndicator preset="calm" activeKey={activeGroup} className="tt-group-indicator rounded-xl" /> : null}
          {groups.map((group) => (
            <button
              key={group}
              type="button"
              aria-pressed={group === activeGroup}
              data-indicator-active={group === activeGroup ? "" : undefined}
              className={`tt-editor-choice tt-press relative min-h-10 min-w-[104px] shrink-0 rounded-xl px-3 py-2.5 text-left text-sm lg:min-w-0 ${group === activeGroup ? "font-bold text-tt-ink" : "font-medium text-tt-ink-soft"}`}
              onClick={() => onSelectGroup(group)}
            >
              {groupLabels[group]}
            </button>
          ))}
        </div>
        <div className="h-px bg-[#e5e7eb]" />
        <div className="grid min-w-0 content-start gap-2 overflow-x-hidden overflow-y-auto pr-1.5 [scrollbar-color:#cbd5e1_transparent] [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#cbd5e1]">
        {basicSlots.map((slot) => (
          <SlotRailItem desktop={variant === "panel"}
            key={slot.id}
            slot={slot}
            selected={selectedSlotId === slot.id || allSlots.some((item) => item.id === selectedSlotId && getBackgroundSourcePair(item, allSlots)?.imageSlot.id === slot.id)}
            status={getSlotDisplayStatus(slot, uploads, colors, selections, templateId, template, allSlots)}
            thumbnailUrl={getSlotThumbnailUrl(slot, uploads, selections, templateId, template, allSlots, uploadPreviewUrls)}
            warning={contrastWarnings[slot.id]}
            linked={isSlotColorLinked(slot, colors, selections, templateId, template, allSlots)}
            onSelect={() => onSelectSlot(slot)}
          />
        ))}
        {advancedSlots.length > 0 ? (
          <div className="mt-1 grid gap-2 border-t border-[#dbe3ed] pt-2">
            <button
              type="button"
              className="flex min-h-10 items-center gap-2 rounded-lg px-2 text-left text-xs font-bold text-[#475569] transition hover:bg-white focus-visible:outline-2 focus-visible:outline-tt-focus-ring"
              aria-expanded={advancedOpen}
              onClick={() => setAdvancedOpen((current) => !current)}
            >
              <SlidersHorizontal size={15} aria-hidden="true" />
              <span className="min-w-0 flex-1">고급 옵션</span>
              <span className="rounded-full bg-[#e2e8f0] px-1.5 py-0.5 text-[10px] text-[#334155]">{modifiedAdvancedCount}/{advancedSlots.length}</span>
              <ChevronDown size={14} className={`transition-transform ${advancedOpen ? "rotate-180" : ""}`} aria-hidden="true" />
            </button>
            {advancedOpen ? advancedSlots.map((slot) => <SlotRailItem desktop={variant === "panel"} key={slot.id} slot={slot} selected={selectedSlotId === slot.id} status={getSlotDisplayStatus(slot, uploads, colors, selections, templateId, template, allSlots)} thumbnailUrl={getSlotThumbnailUrl(slot, uploads, selections, templateId, template, allSlots, uploadPreviewUrls)} warning={contrastWarnings[slot.id]} linked={isSlotColorLinked(slot, colors, selections, templateId, template, allSlots)} onSelect={() => onSelectSlot(slot)} />) : null}
          </div>
        ) : null}
        {compatibilitySlots.length > 0 ? (
          <div className="mt-1 grid gap-2 border-t border-[#dbe3ed] pt-2">
            <button
              type="button"
              className="flex min-h-10 items-center gap-2 rounded-lg px-2 text-left text-xs font-bold text-[#475569] transition hover:bg-white focus-visible:outline-2 focus-visible:outline-tt-focus-ring"
              aria-expanded={compatibilityOpen}
              onClick={() => setCompatibilityOpen((current) => !current)}
            >
              <SlidersHorizontal size={15} aria-hidden="true" />
              <span className="min-w-0 flex-1">고급 호환 에셋</span>
              <span className="rounded-full bg-[#e2e8f0] px-1.5 py-0.5 text-[10px] text-[#334155]">{compatibilitySlots.length}</span>
              <ChevronDown size={14} className={`transition-transform ${compatibilityOpen ? "rotate-180" : ""}`} aria-hidden="true" />
            </button>
            {compatibilityOpen ? (
              <>
                <p className="px-2 text-[11px] font-medium leading-relaxed text-[#64748b]">시스템 템플릿의 이전 Android 리소스와 개별 호환 출력을 점검할 때만 수정하세요.</p>
                {compatibilitySlots.map((slot) => (
                  <SlotRailItem desktop={variant === "panel"}
                    key={slot.id}
                    slot={slot}
                    selected={selectedSlotId === slot.id}
                    status={getSlotDisplayStatus(slot, uploads, colors, selections, templateId, template, allSlots)}
                    thumbnailUrl={getSlotThumbnailUrl(slot, uploads, selections, templateId, template, allSlots, uploadPreviewUrls)}
                    warning={contrastWarnings[slot.id]}
                    linked={isSlotColorLinked(slot, colors, selections, templateId, template, allSlots)}
                    onSelect={() => onSelectSlot(slot)}
                  />
                ))}
              </>
            ) : null}
          </div>
        ) : null}
      </div>
      </aside>
    </Tooltip.Provider>
  );
}

function getSlotDisplayStatus(
  slot: ThemeAssetSlot,
  uploads: SlotUploads,
  colors: SlotColors,
  selections: SlotCandidateSelections,
  templateId: ThemeTemplateId,
  template: ThemeTemplate,
  allSlots: ThemeAssetSlot[],
) {
  const pair = getBackgroundSourcePair(slot, allSlots);
  if (pair && slot.kind !== "color") {
    if (isImageSlotDisabled(slot, selections)) return `색상 · ${slotStatusLabel(pair.colorSlot, uploads, colors, selections, templateId, template, allSlots)}`;
    return `이미지 · ${getSelectedUpload(slot, uploads, selections, allSlots) ? "내 업로드" : "기본 이미지"}`;
  }
  if (slot.kind === "color") return slotStatusLabel(slot, uploads, colors, selections, templateId, template, allSlots);
  if (isImageSlotDisabled(slot, selections)) return "이미지 사용 안 함";
  const inheritedSource = getInheritedSourceSlot(slot, uploads, selections, templateId, template, allSlots);
  if (inheritedSource) return slot.role.startsWith("bubble_") ? "기본 말풍선과 동일(연동)" : "기본 이미지와 연결됨";
  return getSelectedUpload(slot, uploads, selections, allSlots) ? "내 업로드" : "기본 이미지";
}

function SlotRailItem({ desktop, slot, selected, status, thumbnailUrl, warning, linked, onSelect }: { desktop: boolean; slot: ThemeAssetSlot; selected: boolean; status: string; thumbnailUrl?: string; warning?: SlotContrastWarning; linked?: boolean; onSelect: () => void }) {
  const helpText = getSlotHelpText(slot);
  const colorPreview = slot.kind === "color" || status.startsWith("색상 ·") ? getStatusColorPreview(status) : null;
  const isImageSlot = slot.kind !== "color";
  return (
    <div className="group relative">
      <button type="button" aria-pressed={selected} className={`tt-editor-choice tt-press ${desktop ? "tt-slot-choice" : "bg-white"} w-full rounded-xl px-3 py-3 pr-10 text-left`} onClick={onSelect}>
        <span className="flex min-w-0 items-center gap-1.5">
          {desktop && selected ? <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-tt-ink" /> : null}
          <span className={`min-w-0 flex-1 truncate text-[14px] text-tt-ink ${desktop && selected ? "font-bold" : "font-semibold"}`}>{["main_background", "chat_background", "passcode_background", "tab_background_image"].includes(slot.role) ? slot.label.replace(/ 이미지$/, "") : slot.label}</span>
          {slot.role.startsWith("tab_icon_") ? <span className="shrink-0 whitespace-nowrap text-[10px] font-bold text-tt-ink-muted">{slot.role.endsWith("_focused") ? "선택됨" : "일반"}</span> : null}
          {linked ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-tt-surface-quiet px-1.5 py-0.5 text-[10px] font-bold text-tt-ink-soft">
              자동
            </span>
          ) : null}
          {warning ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
              <AlertTriangle size={11} aria-hidden="true" />
              대비
            </span>
          ) : null}
        </span>
        <span className="mt-1 flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-[#6b7280]">
          {colorPreview ? (
            <span
              className="relative size-4 shrink-0 overflow-hidden rounded-[5px] border border-black/10 bg-[linear-gradient(45deg,#e2e8f0_25%,transparent_25%),linear-gradient(-45deg,#e2e8f0_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#e2e8f0_75%),linear-gradient(-45deg,transparent_75%,#e2e8f0_75%)] bg-[length:6px_6px] bg-[position:0_0,0_3px,3px_-3px,-3px_0px] shadow-[0_1px_2px_rgba(15,23,42,0.08)]"
              aria-hidden="true"
            >
              <span className="absolute inset-0" style={{ backgroundColor: colorPreview }} />
            </span>
          ) : isImageSlot ? (
            <span
              className="relative size-5 shrink-0 overflow-hidden rounded-[5px] border border-black/10 bg-[linear-gradient(45deg,#e2e8f0_25%,transparent_25%),linear-gradient(-45deg,#e2e8f0_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#e2e8f0_75%),linear-gradient(-45deg,transparent_75%,#e2e8f0_75%)] bg-[length:6px_6px] bg-[position:0_0,0_3px,3px_-3px,-3px_0px] shadow-[0_1px_2px_rgba(15,23,42,0.08)]"
              aria-hidden="true"
            >
              {thumbnailUrl ? <span className="absolute inset-0 bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${thumbnailUrl})` }} /> : null}
            </span>
          ) : null}
          <span className="min-w-0 truncate">{status}</span>
        </span>
      </button>
      <Tooltip.Root>
        <Tooltip.Trigger asChild><span tabIndex={0} aria-label={`${slot.label} 안내`} className="absolute right-1 top-1 grid size-10 cursor-help place-items-center text-[#64748b] transition-colors hover:text-tt-link focus-visible:rounded-lg focus-visible:text-tt-link focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tt-focus-ring"><Info size={18} strokeWidth={2} aria-hidden="true" /></span></Tooltip.Trigger>
        <Tooltip.Portal><Tooltip.Content side="right" align="start" sideOffset={10} collisionPadding={12} className="radix-tooltip-content z-[70] w-[min(248px,calc(100vw-24px))] rounded-xl border border-[#dbe3ed] bg-white p-3.5 text-left shadow-[0_16px_38px_rgba(15,23,42,0.16)] outline-none"><div className="flex items-start gap-2.5"><span className={`mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg ${warning ? "bg-amber-100 text-amber-700" : "bg-tt-surface-quiet text-tt-link"}`}>{warning ? <AlertTriangle size={15} strokeWidth={2.2} aria-hidden="true" /> : <Info size={15} strokeWidth={2.2} aria-hidden="true" />}</span><div className="min-w-0"><p className="text-xs font-bold text-[#0f172a]">{slot.label}</p><p className="mt-1 text-[12px] font-medium leading-[1.55] text-[#64748b]">{helpText}</p>{warning ? <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-2 text-[11px] font-semibold leading-[1.45] text-amber-900">{warning.message} 현재 {warning.ratio.toFixed(1)}:1 / 권장 {warning.minimumRatio}:1 이상</p> : null}</div></div><Tooltip.Arrow className="fill-white" width={12} height={6} /></Tooltip.Content></Tooltip.Portal>
      </Tooltip.Root>
    </div>
  );
}

function getSlotHelpText(slot: ThemeAssetSlot) {
  if (slot.note?.trim()) return slot.note.trim();
  if (slot.kind === "color") return `${slot.label}에 적용할 색상을 선택하거나 직접 입력합니다.`;
  if (slot.section === "passcode") return `${slot.label}에 표시할 이미지를 선택합니다. 필요하지 않으면 이미지 사용 안 함을 선택할 수 있습니다.`;
  return `${slot.label}에 사용할 이미지를 선택하거나 직접 업로드합니다.`;
}
