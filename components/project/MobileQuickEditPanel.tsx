"use client";

import { useCallback, useEffect, useId, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import { ImageOff, LoaderCircle, Maximize2, Minimize2, Plus, Sliders, X } from "lucide-react";
import * as Tooltip from "@radix-ui/react-tooltip";
import { MobileBubbleEditor } from "@/components/editor/MobileBubbleEditor";
import { SplashComposeControl } from "./SplashComposeControl";
import { getCandidateLayoutKind, getMobileCandidatePageCount, getMobileCandidatePageIndex, mobileCandidatePageSize } from "@/components/project/candidateLayout";
import { ThemeColorPicker } from "@/components/project/ThemeColorPicker";
import { SelectionIndicator } from "@/components/common/SelectionIndicator";
import { useUploadPreviewUrls } from "@/components/project/hooks/useUploadPreviewUrls";
import {
  buildSlotCandidates,
  disabledImageCandidateId,
  getDefaultColor,
  getResolvedColor,
  getSelectedCandidate,
  getSelectedUpload,
  getSharedSlotUploadEntries,
  isRemovableUploadCandidate,
  getDerivedColorLink,
  type AutoColorLinkSummary,
  type SlotCandidate,
  type SlotCandidateSelections,
  type SlotColors,
  type SlotUploads,
  type BubbleEditState,
  getCandidateAccessibleName,
} from "@/components/project/projectModel";
import type { SlotContrastWarning } from "@/components/project/slotContrast";
import type { AdminAssetCandidate } from "@/lib/theme/adminAssets";
import { supportsColorAlpha } from "@/lib/theme/project/platformColor";
import { autoColorAllLabel, autoColorCopy, autoColorDescription, autoColorSummaryText, autoColorTitle, countUnlinked } from "@/components/project/autoColorCopy";
import { getBackgroundSourcePair, getImageEditTarget } from "@/components/project/projectImporterHelpers";
import type { ImageEditState, ImageEditTarget } from "@/lib/theme/imageEdit";
import type { ThemeProjectFile } from "@/lib/theme/project/types";
import type { ThemeAssetSlot, ThemeTemplate, ThemeTemplateId } from "@/lib/theme/templates";
import type { BubbleGeometry, BubbleSlot, Insets, Markers, StretchPoint, ThemePlatform } from "@/lib/theme/types";
import { readableThemeForeground, setThemeColorAlpha, setThemeColorRgb, themeColorAlphaPercent, themeColorRgbHex, themeColorToCss } from "@/lib/theme/color";

type MobileQuickEditPanelProps = {
  slot?: ThemeAssetSlot;
  slots: ThemeAssetSlot[];
  file?: ThemeProjectFile;
  uploads: SlotUploads;
  colors: SlotColors;
  selections: SlotCandidateSelections;
  adminAssets: Array<AdminAssetCandidate & { previewUrl?: string }>;
  /** 추천 에셋 다음 페이지 커서가 남아 있는지. 없으면 "더 보기" 타일을 그리지 않는다. */
  hasMoreAdminAssets: boolean;
  isLoadingAdminAssets: boolean;
  onLoadMoreAdminAssets: () => void;
  allowTemplateAssetRemoval: boolean;
  templateId: ThemeTemplateId;
  template: ThemeTemplate;
  platform: ThemePlatform;
  selectedBubbleSlot: BubbleSlot | null;
  pairedBubbleSlot?: ThemeAssetSlot;
  geometry?: BubbleGeometry;
  markers?: Markers;
  insets?: Insets;
  stretch?: StretchPoint;
  contrastWarning?: SlotContrastWarning;
  imageColorPaletteError?: string | null;
  recommendedColor?: string;
  isAutoColor: boolean;
  canApplyAutoColor: boolean;
  canApplyAutoColorToAll: boolean;
  autoColorSummary: AutoColorLinkSummary;
  fileInputRefs: MutableRefObject<Record<string, HTMLInputElement | null>>;
  onUpload: (slot: ThemeAssetSlot, files: FileList | readonly File[] | null) => void;
  onEditedUpload: (slot: ThemeAssetSlot, file: File, editState: ImageEditState, sourceFile: File, target?: ImageEditTarget) => void;
  onRemoveUpload: (slot: ThemeAssetSlot, uploadId: string) => void;
  onColorChange: (slot: ThemeAssetSlot, value: string) => void;
  /** 직접 지정을 해제해 기준 색 연동으로 되돌린다. */
  onUnlinkColor: (slot: ThemeAssetSlot) => void;
  onSelectCandidate: (slot: ThemeAssetSlot, candidateId: string) => void;
  onSelectAdminAsset: (slot: ThemeAssetSlot, asset: AdminAssetCandidate) => void;
  onApplyAutoColor: () => void;
  onApplyAutoColorToAll: () => void;
  onGeometryChange: (geometry: BubbleGeometry) => void;
  onMarkersChange: (markers: Markers) => void;
  onInsetsChange: (insets: Insets) => void;
  onStretchChange: (stretch: StretchPoint) => void;
  flipX?: boolean;
  onFlipXChange: (next: boolean) => void;
  onOpenBubbleBuilder: () => void;
  onCopyBubbleToPair: (slot: ThemeAssetSlot) => void;
  onBubblePreviewChange?: (edit: BubbleEditState) => void;
  candidateGridExpanded?: boolean;
  onToggleCandidateGrid?: () => void;
};

export function MobileQuickEditPanel(props: MobileQuickEditPanelProps) {
  const { slot, slots, file, uploads, colors, selections, adminAssets, templateId, template } = props;
  const uploadPreviewUrls = useUploadPreviewUrls(uploads);

  if (!slot) {
    return <p className="px-1 py-6 text-center text-[13px] font-medium text-tt-ink-muted">편집할 슬롯을 선택하세요.</p>;
  }

  const candidates = buildSlotCandidates(slot, uploads, colors, selections, templateId, template, slots, adminAssets, uploadPreviewUrls);
  const backgroundSourcePair = getBackgroundSourcePair(slot, slots);

  const applyCandidate = (candidate: SlotCandidate) => {
    // "기본 색상 따라가기"는 색을 정하는 게 아니라 직접 지정을 해제하는 동작이다.
    if (slot.kind === "color" && candidate.source === "palette" && candidate.colorValue) {
      const current = getResolvedColor(slot, colors, selections, templateId, template, slots) ?? getDefaultColor(slot, templateId, template);
      props.onColorChange(slot, setThemeColorRgb(current, candidate.colorValue));
      return;
    }
    if (candidate.source === "admin" && candidate.adminAsset) {
      props.onSelectAdminAsset(slot, candidate.adminAsset);
      return;
    }
    props.onSelectCandidate(slot, candidate.id);
  };

  return (
    <div className="grid gap-3">
      {!backgroundSourcePair ? <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <strong className="block truncate text-[15px] font-bold text-tt-ink sm:text-base lg:text-[18px]">{slot.label}</strong>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {props.contrastWarning ? (
            <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">대비 확인</span>
          ) : null}
          {slot.kind !== "color" && props.onToggleCandidateGrid ? <CandidateGridToggle expanded={Boolean(props.candidateGridExpanded)} onToggle={props.onToggleCandidateGrid} /> : null}
        </div>
      </div> : null}

      {slot.kind === "color" ? (
        backgroundSourcePair ? (
          <BackgroundSourceControls {...props} inlineHeader imageSlot={backgroundSourcePair.imageSlot} colorSlot={backgroundSourcePair.colorSlot} file={backgroundSourcePair.imageSlot.id === slot.id ? file : undefined} uploadPreviewUrls={uploadPreviewUrls} />
        ) : (
          <ColorControls {...props} slot={slot} candidates={candidates} />
        )
      ) : backgroundSourcePair ? (
        <BackgroundSourceControls {...props} inlineHeader imageSlot={backgroundSourcePair.imageSlot} colorSlot={backgroundSourcePair.colorSlot} file={file} uploadPreviewUrls={uploadPreviewUrls} />
      ) : (
        <ImageControls {...props} slot={slot} file={file} candidates={candidates} applyCandidate={applyCandidate} uploadPreviewUrls={uploadPreviewUrls} />
      )}
    </div>
  );
}

export function BackgroundSourceControls({
  imageSlot,
  colorSlot,
  file,
  uploadPreviewUrls,
  imageContent,
  inlineHeader = false,
  ...props
}: MobileQuickEditPanelProps & {
  imageSlot: ThemeAssetSlot;
  colorSlot: ThemeAssetSlot;
  file?: ThemeProjectFile;
  uploadPreviewUrls: Record<string, string>;
  imageContent?: ReactNode;
  inlineHeader?: boolean;
}) {
  const [modeOverride, setModeOverride] = useState<"image" | "color" | null>(null);
  const previousImage = useRef<string | null>(null);
  const imageDisabled = props.selections[imageSlot.id] === disabledImageCandidateId;
  const mode = modeOverride ?? (imageDisabled ? "color" : "image");
  const imageCandidates = buildSlotCandidates(imageSlot, props.uploads, props.colors, props.selections, props.templateId, props.template, props.slots, props.adminAssets, uploadPreviewUrls).filter((candidate) => candidate.id !== disabledImageCandidateId);
  const colorCandidates = buildSlotCandidates(colorSlot, props.uploads, props.colors, props.selections, props.templateId, props.template, props.slots, props.adminAssets, uploadPreviewUrls);

  useEffect(() => {
    setModeOverride(null);
    previousImage.current = null;
  }, [imageSlot.id, colorSlot.id]);

  const applyImageCandidate = (candidate: SlotCandidate) => {
    setModeOverride(null);
    if (candidate.source === "admin" && candidate.adminAsset) {
      props.onSelectAdminAsset(imageSlot, candidate.adminAsset);
      return;
    }
    props.onSelectCandidate(imageSlot, candidate.id);
  };

  const selectImageMode = () => {
    setModeOverride("image");
    const selectedCandidate = imageCandidates.find((candidate) => candidate.selected);
    const restored = selectedCandidate ?? imageCandidates.find((candidate) => candidate.id === previousImage.current) ?? imageCandidates[0];
    if (restored) applyImageCandidate(restored);
  };

  const selectColorMode = () => {
    if (!imageDisabled) previousImage.current = props.selections[imageSlot.id] ?? null;
    setModeOverride(null);
    props.onSelectCandidate(imageSlot, disabledImageCandidateId);
  };

  return (
    <div className={`grid min-w-0 ${inlineHeader ? "gap-3" : "gap-6 lg:gap-8"}`}>
      <div className={inlineHeader ? "flex min-w-0 items-center gap-2" : ""}>
      {inlineHeader ? <strong className="min-w-0 flex-1 truncate text-[15px] font-bold text-tt-ink sm:text-base lg:text-[18px]">{props.slot?.label}</strong> : null}
      <div className={`relative grid grid-cols-2 gap-1 rounded-full bg-tt-surface-quiet p-1 ${inlineHeader ? "shrink-0" : ""}`} role="group" aria-label="배경 설정 방식">
        <SelectionIndicator activeKey={mode} className="rounded-full border border-tt-line bg-tt-surface shadow-sm" />
        <button
          type="button"
          data-indicator-active={mode === "image" ? "" : undefined}
          className={`relative min-h-11 whitespace-nowrap rounded-full ${inlineHeader ? "px-2 text-[11px]" : "px-3 text-[13px]"} font-bold focus-visible:outline-2 focus-visible:outline-tt-focus-ring ${mode === "image" ? "text-tt-ink" : "text-tt-ink-soft"}`}
          aria-pressed={mode === "image"}
          onClick={selectImageMode}
        >
          {inlineHeader ? "이미지" : "이미지로 설정"}
        </button>
        <button
          type="button"
          data-indicator-active={mode === "color" ? "" : undefined}
          className={`relative min-h-11 whitespace-nowrap rounded-full ${inlineHeader ? "px-2 text-[11px]" : "px-3 text-[13px]"} font-bold focus-visible:outline-2 focus-visible:outline-tt-focus-ring ${mode === "color" ? "text-tt-ink" : "text-tt-ink-soft"}`}
          aria-pressed={mode === "color"}
          onClick={selectColorMode}
        >
          {inlineHeader ? "색상" : "색상으로 설정"}
        </button>
      </div>
      {inlineHeader && props.onToggleCandidateGrid ? <CandidateGridToggle expanded={Boolean(props.candidateGridExpanded)} onToggle={props.onToggleCandidateGrid} disabled={mode === "color"} /> : null}
      </div>

      {mode === "image" ? (
        imageContent ?? <ImageControls {...props} onToggleCandidateGrid={inlineHeader ? undefined : props.onToggleCandidateGrid} slot={imageSlot} file={file} candidates={imageCandidates} applyCandidate={applyImageCandidate} uploadPreviewUrls={uploadPreviewUrls} />
      ) : (
        <ColorControls {...props} slot={colorSlot} candidates={colorCandidates} />
      )}
    </div>
  );
}

function CandidateGridToggle({ expanded, onToggle, disabled = false }: { expanded: boolean; onToggle: () => void; disabled?: boolean }) {
  return <button type="button" disabled={disabled} className="grid size-11 shrink-0 place-items-center rounded-full text-tt-link focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring disabled:cursor-not-allowed disabled:opacity-35" onClick={onToggle} aria-pressed={expanded} aria-label={expanded ? "후보 간단히 보기" : "후보 펼쳐 보기"} title={expanded ? "간단히 보기" : "펼쳐 보기"}><span className="grid size-8 place-items-center rounded-full border border-tt-line-strong bg-tt-surface-quiet" aria-hidden="true">{expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}</span></button>;
}

function ColorControls({
  slot,
  colors,
  selections,
  templateId,
  template,
  platform,
  slots,
  candidates,
  contrastWarning,
  imageColorPaletteError,
  recommendedColor,
  isAutoColor,
  canApplyAutoColor,
  canApplyAutoColorToAll,
  autoColorSummary,
  onColorChange,
  onUnlinkColor,
  onApplyAutoColor,
  onApplyAutoColorToAll,
}: MobileQuickEditPanelProps & { slot: ThemeAssetSlot; candidates: SlotCandidate[] }) {
  // 연동 중이면 기준 색에서 파생된 실제 값이 나와야 한다. 파생 슬롯 자기 기본값을 보여 주면
  // 프리뷰·내보내기와 어긋나고, 그 값에서 편집을 시작하는 순간 연동이 끊긴다.
  const value = getResolvedColor(slot, colors, selections, templateId, template, slots) ?? getDefaultColor(slot, templateId, template);
  const hex = themeColorRgbHex(value);
  const [hexDraft, setHexDraft] = useState(hex);
  useEffect(() => setHexDraft(hex), [hex, slot.id]);
  const commitHex = () => {
    if (/^#?[0-9a-fA-F]{6}$/.test(hexDraft)) onColorChange(slot, setThemeColorRgb(value, hexDraft));
    else setHexDraft(hex);
  };
  const alpha = themeColorAlphaPercent(value);
  // iOS CSS는 색상 코드에 알파를 담지 못한다. 표현할 자리가 없는 슬롯에 슬라이더를 보여 주면
  // 사용자가 조작한 투명도가 내보내기에서 조용히 사라진다.
  const alphaSupported = supportsColorAlpha(slot.role, platform);
  const [paletteGroup, setPaletteGroup] = useState<"current" | "neutral" | "matching">("current");
  useEffect(() => setPaletteGroup("current"), [slot.id]);
  const swatchCandidates = candidates.filter((candidate) => candidate.source === "palette" && candidate.paletteGroup === paletteGroup);
  // 기준 슬롯 연동. 배경 파생 슬롯의 자동 맞춤 버튼과 같은 개념이라 같은 UI로 그린다.
  const derivedLink = getDerivedColorLink(slot, colors, selections, templateId, template, slots);
  const colorInputId = useId();

  return (
    <div className="mx-auto grid w-full min-w-0 max-w-xl content-start gap-5 py-2 lg:gap-7 lg:px-4 lg:py-4">
      <div className="flex items-center gap-2">
        <ThemeColorPicker value={value} label={slot.label} onChange={(nextValue) => onColorChange(slot, nextValue)}>
          <button
            id={colorInputId}
            type="button"
            aria-label={`${slot.label} 색상 선택 열기`}
            style={alphaSupported ? { backgroundImage: "conic-gradient(#eee 25%, white 0 50%, #eee 0 75%, white 0)", backgroundSize: "12px 12px" } : undefined}
            className="relative size-11 shrink-0 overflow-hidden rounded-xl border border-black/10 shadow-sm ring-offset-2 transition hover:ring-2 hover:ring-tt-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring active:scale-95"
          >
            <span className="absolute inset-0" style={{ backgroundColor: themeColorToCss(value) }} aria-hidden="true" />
          </button>
        </ThemeColorPicker>
        <label className="sr-only" htmlFor={`mqe-hex-${slot.id}`}>색상 코드</label>
        <input
          id={`mqe-hex-${slot.id}`}
          type="text"
          value={hexDraft}
          inputMode="text"
          spellCheck={false}
          className="w-24 min-w-0 shrink-0 rounded-xl border border-tt-line-strong bg-tt-surface px-3 py-2.5 font-mono text-base lg:text-sm font-semibold text-tt-ink focus-visible:outline-2 focus-visible:outline-tt-focus-ring"
          onChange={(event) => setHexDraft(event.currentTarget.value)}
          onBlur={commitHex}
          onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); commitHex(); } }}
        />

      {alphaSupported ? <div className="flex min-w-0 flex-1 items-center gap-2">
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={alpha}
          className="h-11 w-0 min-w-0 flex-1 accent-tt-ink lg:h-auto"
          onChange={(event) => onColorChange(slot, setThemeColorAlpha(value, Number(event.currentTarget.value)))}
          aria-label="투명도"
        />
        <span className="w-9 shrink-0 text-right text-xs lg:text-[11px] font-bold text-tt-ink">{Math.round(alpha)}%</span>
      </div> : null}
      </div>

      <div className="grid gap-3">
      <div className="flex min-w-0 gap-1 overflow-x-auto [&>button]:shrink-0 [&>button]:whitespace-nowrap" role="group" aria-label="색상 팔레트">
        {([ ["current", "현재 테마"], ["neutral", "뉴트럴"], ["matching", "어울리는 색"] ] as const).map(([group, label]) => <button key={group} type="button" aria-pressed={paletteGroup === group} onClick={() => setPaletteGroup(group)} className={`rounded-lg px-3 py-2 text-xs font-semibold ${paletteGroup === group ? "bg-tt-surface-quiet text-tt-ink" : "text-tt-ink-soft"}`}>{label}</button>)}
      </div>
      {swatchCandidates.length > 0 ? (
        <Tooltip.Provider delayDuration={0}><div className="grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-3 p-1 lg:grid-cols-[repeat(auto-fill,minmax(48px,1fr))]">
          {swatchCandidates.map((candidate) => (
            <Tooltip.Root key={candidate.id}><Tooltip.Trigger asChild>
            <button
              type="button"
              aria-label={candidate.title}
              aria-pressed={candidate.selected}
              className={`h-11 w-full rounded-lg border lg:h-12 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring ${candidate.selected ? "border-tt-ink ring-2 ring-tt-focus-ring" : "border-black/10"}`}
              style={{ backgroundColor: themeColorRgbHex(candidate.colorValue ?? "#ffffff") }}
              onClick={() => (candidate.colorValue ? onColorChange(slot, candidate.source === "palette" ? setThemeColorRgb(value, candidate.colorValue) : candidate.colorValue) : undefined)}
            />
            </Tooltip.Trigger><Tooltip.Portal><Tooltip.Content side="bottom" sideOffset={7} className="pointer-events-none z-[100] rounded-lg border border-black/10 bg-tt-surface px-2 py-1 font-mono text-xs text-black shadow-md">{themeColorRgbHex(candidate.colorValue ?? "#ffffff").toUpperCase()}<Tooltip.Arrow className="fill-white" /></Tooltip.Content></Tooltip.Portal></Tooltip.Root>
          ))}
        </div></Tooltip.Provider>
      ) : null}
      </div>

      {imageColorPaletteError && !recommendedColor ? <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold leading-5 text-amber-900" role="status">{imageColorPaletteError}</p> : null}

      {derivedLink || slot.autoColorRecipe ? (() => {
        const linked = derivedLink ? derivedLink.linked : isAutoColor;
        const title = autoColorTitle(derivedLink?.baseLabel);
        const recommendation = derivedLink?.color ?? recommendedColor;
        return (
          <div className="grid gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={linked}
              aria-label={title}
              disabled={!linked && !derivedLink && !canApplyAutoColor}
              onClick={() => {
                if (linked) onColorChange(slot, value);
                else if (derivedLink) onUnlinkColor(slot);
                else onApplyAutoColor();
              }}
              className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border border-tt-line bg-tt-surface-quiet px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring disabled:opacity-45"
            >
              <span className="min-w-0">
                <span className="block text-xs font-bold">{title}</span>
                <span className="block text-xs text-tt-ink-soft">{linked ? autoColorCopy.on : autoColorCopy.off}</span>
              </span>
              <span aria-hidden="true" className={`flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition-colors ${linked ? "bg-tt-ink" : "bg-slate-300"}`}>
                <span className={`size-5 rounded-full bg-tt-surface shadow-sm transition-transform ${linked ? "translate-x-5" : "translate-x-0"}`} />
              </span>
            </button>
            <p className="px-1 text-[11px] leading-5 text-tt-ink-soft">{autoColorDescription(linked, slot, derivedLink?.baseLabel)}</p>
            {!linked && recommendation ? <div className="flex items-center gap-2 px-1 text-xs"><span aria-hidden="true" className="size-7 rounded-md border border-black/10" style={{ backgroundColor: themeColorToCss(recommendation) }} />{recommendation.toUpperCase()}</div> : null}
          </div>
        );
      })() : null}

      {slot.autoColorRecipe ? (
        <div className="grid gap-1 border-t border-tt-line pt-3">
          {countUnlinked(autoColorSummary) > 0 ? (
          <button
            type="button"
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-3 text-[13px] font-bold text-tt-link transition hover:bg-tt-surface-quiet focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring disabled:cursor-not-allowed disabled:opacity-45"
            disabled={!canApplyAutoColorToAll}
            onClick={onApplyAutoColorToAll}
          >
            <Sliders size={15} strokeWidth={2.2} aria-hidden="true" />
            {autoColorAllLabel(autoColorSummary, true)}
          </button>
          ) : null}
            <p className="px-1 text-center text-[11px] font-medium leading-4 text-tt-ink-soft">
              {autoColorSummaryText(autoColorSummary)}
            </p>
        </div>
      ) : null}

      {contrastWarning ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
          <p className="text-[11px] font-semibold leading-5 text-amber-900">{contrastWarning.message} 현재 {contrastWarning.ratio.toFixed(1)}:1 / 권장 {contrastWarning.minimumRatio}:1 이상</p>
          <button type="button" className="rounded-lg bg-tt-surface px-2.5 py-1.5 text-[11px] font-bold text-amber-900 shadow-sm" onClick={() => onColorChange(slot, readableThemeForeground(contrastWarning.background, contrastWarning.minimumRatio))}>대비 맞춤</button>
        </div>
      ) : null}
    </div>
  );
}

function ImageControls({
  slot,
  slots,
  uploads,
  candidates,
  applyCandidate,
  uploadPreviewUrls,
  fileInputRefs,
  onUpload,
  onEditedUpload,
  onRemoveUpload,
  platform,
  selectedBubbleSlot,
  geometry,
  markers,
  insets,
  stretch,
  onGeometryChange,
  onMarkersChange,
  onInsetsChange,
  onStretchChange,
  flipX,
  onFlipXChange,
  onOpenBubbleBuilder,
  pairedBubbleSlot,
  onCopyBubbleToPair,
  onBubblePreviewChange,
  file,
  selections,
  allowTemplateAssetRemoval,
  templateId,
  template,
  candidateGridExpanded = false,
  colors,
  adminAssets,
  hasMoreAdminAssets,
  isLoadingAdminAssets,
  onLoadMoreAdminAssets,
}: MobileQuickEditPanelProps & {
  slot: ThemeAssetSlot;
  candidates: SlotCandidate[];
  applyCandidate: (candidate: SlotCandidate) => void;
  uploadPreviewUrls: Record<string, string>;
}) {
  // 공유 풀이라 다른 말풍선 슬롯이 owner인 업로드도 여기에 들어온다. 실제 삭제 가능 여부는
  // 후보의 ownerSlotId와 역참조로 판정하므로 이 집합은 "지울 수 있는 종류인가"만 본다.
  //
  // `template`은 관리자 시스템 템플릿 편집에서만 삭제 버튼을 보여 준다. 일반 편집에서는
  // 시스템 템플릿에 포함된 에셋을 보호한다. admin 에셋은 공용 라이브러리라 여기서 다루지 않는다.
  const removableUploadIds = new Set(
    getSharedSlotUploadEntries(slot, uploads, slots)
      .filter(({ entry }) => (entry.source ?? "user") !== "admin")
      .map(({ entry }) => entry.id),
  );
  const selectedCandidate = getSelectedCandidate(slot, selections, templateId, template);
  const selectedUploadEntry = getSelectedUpload(slot, uploads, selections, slots);
  const selectedPickerCandidate = candidates.find((candidate) => candidate.selected);
  const directEditableSourceFile = selectedUploadEntry?.imageEdit?.originalFile ?? selectedUploadEntry?.file ?? file?.file ?? null;
  const editableSourceUrl = !directEditableSourceFile ? file?.sourceUrl ?? selectedCandidate?.assetUrl ?? selectedPickerCandidate?.previewUrl ?? selectedCandidate?.previewUrl : undefined;
  const imageEditTarget = selectedUploadEntry?.imageEdit?.target ?? getImageEditTarget(selectedCandidate);
  const layoutKind = getCandidateLayoutKind(slot);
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
  const usePagedCandidateGrid = candidateGridExpanded && slot.editableInBubbleEditor;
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

  const renderLoadMoreTile = (expanded: boolean) => (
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
  );

  const renderCandidateTile = (candidate: SlotCandidate, expanded: boolean, hideTitle = candidate.source === "upload") => {
    // 타일은 축소본을 우선한다. 원본은 편집기를 열 때만 받는다(`editableSourceUrl`).
    const preview = candidate.thumbnailUrl ?? candidate.previewUrl ?? (candidate.id.startsWith(slot.id) ? uploadPreviewUrls[candidate.id] : undefined);
    const removable = isRemovableUploadCandidate(candidate, { allowTemplateAssetRemoval }) && removableUploadIds.has(candidate.id);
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
            requestCandidate(candidate);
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
        {removable ? (
          <button
            type="button"
            aria-label={`${getCandidateAccessibleName(candidate)} 삭제`}
            className="absolute right-0.5 top-0.5 z-10 grid size-5 after:absolute after:left-1/2 after:top-1/2 after:-translate-x-1/2 after:-translate-y-1/2 after:size-11 after:content-[''] place-items-center rounded-full bg-[#ef4444] text-white shadow-sm ring-2 ring-white transition hover:bg-[#dc2626] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ef4444]"
            onClick={() => onRemoveUpload(slot, candidate.id)}
          >
            <X size={12} strokeWidth={2.5} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    );
  };

  return (
    <div className="grid gap-3">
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

      {slot.editableInBubbleEditor ? (
        <>
        <button type="button" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-[13px] font-bold text-tt-link transition hover:bg-tt-stage focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring" onClick={onOpenBubbleBuilder}>
          <Sliders size={17} aria-hidden="true" />나만의 말풍선 만들기
        </button>
        {pairedBubbleSlot ? <button type="button" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-[13px] font-black text-tt-link transition hover:bg-tt-stage" onClick={() => onCopyBubbleToPair(slot)}>
          같은 말풍선 적용
        </button> : null}
        {selectedBubbleSlot ? <MobileBubbleEditor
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
          onApply={({ editedFile, sourceFile, imageState, target, geometry, markers, insets, stretch }) => {
            if (editedFile) onEditedUpload(slot, editedFile, imageState, sourceFile, target);
            onGeometryChange(geometry);
            onMarkersChange(markers);
            onInsetsChange(insets);
            onStretchChange(stretch);
          }}
          onPreviewChange={onBubblePreviewChange}
        /> : null}
        </>
      ) : null}
    </div>
  );
}
