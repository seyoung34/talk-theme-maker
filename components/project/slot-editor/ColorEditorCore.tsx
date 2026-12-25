"use client";

import type { SlotColorState, SlotEditorSharedProps } from "@/components/project/slot-editor/types";

import { autoColorCopy, countUnlinked } from "@/components/project/autoColorCopy";
import { getDefaultColor, getDerivedColorLink, getResolvedColor, type AutoColorLinkSummary, type DerivedColorLink, type SlotCandidate } from "@/components/project/projectModel";
import type { SlotContrastWarning } from "@/components/project/slotContrast";
import { ThemeColorPicker } from "@/components/project/ThemeColorPicker";
import { readableThemeForeground, setThemeColorAlpha, setThemeColorRgb, themeColorAlphaPercent, themeColorRgbHex, themeColorToCss } from "@/lib/theme/color";
import { supportsColorAlpha } from "@/lib/theme/project/platformColor";
import type { ThemeAssetSlot } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";
import * as Tooltip from "@radix-ui/react-tooltip";
import { Info } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";

import { autoColorAllLabel, autoColorDescription, autoColorSummaryText, autoColorTitle } from "@/components/project/autoColorCopy";
import { Sliders } from "lucide-react";
import { useSlotCandidates } from "./useSlotEditorController";

export function ColorEditorCore(props: ({ density: "desktop" } & Parameters<typeof DesktopColorEditor>[0]) | ({ density: "compact" } & SlotEditorSharedProps & { slot: ThemeAssetSlot; colorState: SlotColorState })) {
  return props.density === "compact" ? <ColorControls {...props} /> : <DesktopColorEditor {...props} />;
}

/** 피커 안 스와치에 함께 보일 현재 테마·어울리는 색. */
export function getThemeSwatchColors(candidates: SlotCandidate[]) {
  return candidates
    .filter((candidate) => candidate.source === "palette" && candidate.paletteGroup !== "neutral" && candidate.colorValue)
    .map((candidate) => themeColorRgbHex(candidate.colorValue!));
}

export function normalizeRgbHex(value: string) {
  const trimmed = value.trim().replace(/^#/, "");
  if (!/^[0-9a-f]{6}$/i.test(trimmed)) return null;
  return `#${trimmed.toUpperCase()}`;
}

function useRgbInput(slot: ThemeAssetSlot, value: string, onChange: (slot: ThemeAssetSlot, value: string) => void, rgbOnlySync = false) {
  const [draft, setDraft] = useState(() => themeColorRgbHex(value));
  const syncValue = rgbOnlySync ? themeColorRgbHex(value) : value;
  useEffect(() => setDraft(themeColorRgbHex(syncValue)), [slot.id, syncValue]);
  const normalized = normalizeRgbHex(draft);
  const commit = (text: string) => {
    const rgb = normalizeRgbHex(text);
    if (rgb) onChange(slot, setThemeColorRgb(value, rgb));
    return rgb;
  };
  return { draft, setDraft, normalized, commit, commitAlpha: (percent: number) => onChange(slot, setThemeColorAlpha(value, percent)) };
}

function DesktopColorEditor({
  slot,
  platform,
  value,
  onChange,
  recommendedColor,
  contrastWarning,
  isAutoColor,
  canApplyAutoColor,
  canApplyAutoColorToAll,
  autoColorSummary,
  onApplyAutoColor,
  onApplyAutoColorToAll,
  derivedLink,
  onRestoreDerivedLink,
  palette,
  themeColors,
}: {
  slot: ThemeAssetSlot;
  platform: ThemePlatform;
  value: string;
  onChange: (slot: ThemeAssetSlot, value: string) => void;
  recommendedColor?: string;
  contrastWarning?: SlotContrastWarning;
  isAutoColor: boolean;
  canApplyAutoColor: boolean;
  canApplyAutoColorToAll: boolean;
  autoColorSummary: AutoColorLinkSummary;
  onApplyAutoColor: () => void;
  onApplyAutoColorToAll: () => void;
  derivedLink?: DerivedColorLink;
  onRestoreDerivedLink: () => void;
  palette: ReactNode;
  themeColors?: string[];
}) {
  // hex 입력창은 RGB 초안만 들고 있다. 알파는 항상 `value`(부모 상태)에서 읽고, 슬라이더가
  // 직접 커밋한다 — 두 컨트롤이 같은 문자열을 두고 경합하지 않는다.
  const { draft, setDraft, normalized: normalizedDraftRgb, commit, commitAlpha } = useRgbInput(slot, value, onChange);
  const colorId = useId();
  const alphaId = useId();
  // iOS CSS는 색상 코드에 알파를 담지 못한다. 표현할 자리가 없는 슬롯에 슬라이더를 보여 주면
  // 사용자가 조작한 투명도가 내보내기에서 조용히 사라진다.
  const alphaSupported = supportsColorAlpha(slot.role, platform);
  // 타이핑 중에도 스와치·피커·미리보기가 즉시 반영되도록, 초안 RGB에 현재 알파를 합성한다.
  const effectiveColor = normalizedDraftRgb ? setThemeColorRgb(value, normalizedDraftRgb) : value;

  const automatic = derivedLink ? derivedLink.linked : Boolean(slot.autoColorRecipe && isAutoColor);
  const hasAuto = Boolean(derivedLink || slot.autoColorRecipe);
  const makeDirect = () => { if (automatic) onChange(slot, value); };
  const selectAuto = () => { if (!automatic) { if (derivedLink) onRestoreDerivedLink(); else if (canApplyAutoColor) onApplyAutoColor(); } };

  const commitRgb = (nextRgbText: string) => {
    if (automatic && !normalizeRgbHex(nextRgbText)) makeDirect();
    setDraft(nextRgbText);
    commit(nextRgbText);
  };

  // 색상 피커는 내부에서 이미 `setThemeColorRgb(value, nextRgb)`로 알파를
  // 보존한 값을 돌려준다. 그 값을 그대로 커밋하고, 입력창 초안만 RGB로 다시 맞춘다.
  const commitFromPicker = (nextValue: string) => {
    setDraft(themeColorRgbHex(nextValue));
    onChange(slot, nextValue);
  };

  return (
    <Tooltip.Provider delayDuration={260} skipDelayDuration={100}>
      <div className="mx-auto grid w-full min-w-0 max-w-xl content-start gap-4 py-2 lg:gap-4 lg:px-4 lg:py-4">
        <h2 className="text-xl font-bold text-[var(--tt-ink)]">{slot.label}</h2>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5">
            <ThemeColorPicker value={effectiveColor} label={slot.label} onChange={commitFromPicker} suggestions={[...(recommendedColor ? [themeColorRgbHex(recommendedColor)] : []), ...(themeColors ?? [])]}>
              <button
                id={colorId}
                type="button"
                onClick={makeDirect}
                aria-label={`${slot.label} 색상 선택 열기`}
                className="tt-press group relative block size-10 shrink-0 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]"
              >
                <ColorSwatch value={effectiveColor} checkerboard={alphaSupported} className="size-full rounded-lg" />
                <span className="absolute inset-x-0 bottom-0 rounded-b-lg bg-black/45 py-0.5 text-center text-[9px] font-black tracking-wide text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">선택</span>
              </button>
            </ThemeColorPicker>
            <input
              type="text"
              aria-label={`${slot.label} 색상 코드`}
              value={draft}
              aria-invalid={!normalizedDraftRgb}
              aria-describedby={!normalizedDraftRgb ? `${colorId}-error` : undefined}
              className={`tt-editor-input w-20 min-w-0 px-2 font-mono text-sm font-semibold text-[var(--tt-ink)] ${normalizedDraftRgb ? "" : "border-[#ef4444]"}`}
              onChange={(event) => commitRgb(event.currentTarget.value)}
              onBlur={() => normalizedDraftRgb && setDraft(normalizedDraftRgb)}
            />
          </div>
          {alphaSupported ? (
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <input
                id={alphaId}
                type="range"
                aria-label={`${slot.label} 투명도`}
                min="0"
                max="100"
                value={themeColorAlphaPercent(value)}
                className="tt-editor-range w-0 min-w-8 flex-1 accent-[var(--tt-link)]"
                onChange={(event) => commitAlpha(Number(event.currentTarget.value))}
              />
              <div className="relative w-12 shrink-0">
                <input
                  aria-label={`${slot.label} 투명도 퍼센트`}
                  type="number"
                  min="0"
                  max="100"
                  style={{ appearance: "textfield" }}
                  value={themeColorAlphaPercent(value)}
                  className="tt-editor-input w-full pl-1 pr-4 text-right text-xs font-bold text-[var(--tt-ink)] [&::-webkit-inner-spin-button]:appearance-none"
                  onChange={(event) => commitAlpha(Number(event.currentTarget.value))}
                />
                <span className="pointer-events-none absolute right-1 top-1/2 -translate-y-1/2 text-xs font-bold text-[var(--tt-ink-muted)]">%</span>
              </div>
            </div>
          ) : null}
        </div>
        {!normalizedDraftRgb ? <p id={`${colorId}-error`} className="text-[11px] font-semibold text-[#b91c1c]" role="alert">#RRGGBB 형식으로 입력해 주세요.</p> : null}
        {hasAuto ? <div className="flex flex-wrap items-center gap-2">
          <div role="radiogroup" aria-label={`${slot.label} 색상 모드`} className="inline-flex rounded-xl bg-tt-surface-quiet p-1" onKeyDown={(event) => {
            if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
            event.preventDefault();
            if (automatic) makeDirect(); else selectAuto();
            const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
            (automatic ? buttons[buttons.length - 1] : buttons[0])?.focus();
          }}>
            <button type="button" role="radio" aria-checked={automatic} tabIndex={automatic ? 0 : -1} disabled={!automatic && !derivedLink && !canApplyAutoColor} onClick={selectAuto} className={`min-h-11 rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-50 ${automatic ? "bg-tt-surface text-tt-ink shadow-sm" : "text-tt-ink-soft"}`}>자동</button>
            <button type="button" role="radio" aria-checked={!automatic} tabIndex={!automatic ? 0 : -1} onClick={makeDirect} className={`min-h-11 rounded-lg px-3 py-2 text-xs font-bold ${!automatic ? "bg-tt-surface text-tt-ink shadow-sm" : "text-tt-ink-soft"}`}>직접</button>
          </div>
          {automatic ? <span className="text-xs text-tt-ink-soft">{derivedLink ? `${derivedLink.baseLabel}에 맞춤` : "배경에 맞춤"}</span> : (derivedLink?.color ?? recommendedColor) ? <span className="inline-flex items-center gap-1 text-xs text-tt-ink-soft">추천색 <ColorSwatch value={(derivedLink?.color ?? recommendedColor)!} className="size-5 rounded-md" />{themeColorRgbHex((derivedLink?.color ?? recommendedColor)!).toUpperCase()}</span> : null}
          <InfoTooltip label={`${slot.label} 자동 맞춤 안내`} content={autoColorCopy.tooltip} />
        </div> : null}
        <div className="grid min-w-0 gap-3">
          <div className="min-w-0">{palette}</div>
        </div>
        <ColorContextPreview slot={slot} value={effectiveColor} />
        {contrastWarning ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
            <p className="text-[11px] font-semibold text-amber-900">{contrastWarning.message} 현재 {contrastWarning.ratio.toFixed(1)}:1 / 권장 {contrastWarning.minimumRatio}:1 이상</p>
            <button type="button" className="tt-editor-button-secondary tt-press" onClick={() => onChange(slot, readableThemeForeground(contrastWarning.background, contrastWarning.minimumRatio))}>대비 맞춤</button>
          </div>
        ) : null}
        {countUnlinked(autoColorSummary) > 0 ? <button type="button" disabled={!canApplyAutoColorToAll} onClick={onApplyAutoColorToAll} className="justify-self-start text-xs font-semibold text-tt-ink-muted hover:text-tt-ink disabled:opacity-50">자동 해제된 {countUnlinked(autoColorSummary)}곳 모두 맞추기 →</button> : null}
      </div>
    </Tooltip.Provider>
  );
}

function ColorContextPreview({ slot, value }: { slot: ThemeAssetSlot; value: string }) {
  const cssColor = themeColorToCss(value);
  if (slot.role.startsWith("notification_")) return <div className="rounded-xl p-3 text-xs font-semibold shadow-sm" style={{ backgroundColor: slot.role.includes("background") ? cssColor : "#FFFFFF", color: slot.role === "notification_text_color" ? cssColor : "#111827" }}><BellPreviewIcon /> 새로운 알림을 확인해 주세요.</div>;
  if (slot.role.startsWith("direct_share_")) return <div className="flex items-center justify-between rounded-xl border border-black/5 p-3 text-xs font-semibold" style={{ backgroundColor: slot.role === "direct_share_background_color" ? cssColor : "#F8FAFC", color: slot.role === "direct_share_text_color" ? cssColor : "#111827" }}><span>바로 공유</span><span className="rounded-full px-3 py-1 text-white" style={{ backgroundColor: slot.role === "direct_share_button_color" ? cssColor : "#2563EB" }}>공유</span></div>;
  if (slot.role.includes("badge")) return <div className="flex items-center gap-3 rounded-xl bg-white p-3 text-xs font-semibold"><span>새 소식</span><span className="rounded-full px-2 py-0.5 text-[10px] font-bold text-white" style={{ backgroundColor: cssColor }}>3</span></div>;
  if (slot.role.includes("pressed") || slot.role.includes("focused")) return <div className="grid grid-cols-2 gap-2 text-[11px] font-semibold"><span className="rounded-lg border border-[var(--tt-line)] bg-white p-3 text-[var(--tt-ink-muted)]">기본 상태</span><span className="rounded-lg border border-[var(--tt-line)] p-3" style={{ backgroundColor: cssColor, color: readableThemeForeground(value) }}>선택·눌림</span></div>;
  if (slot.role === "chat_menu_icon_color" || slot.role === "chat_menu_button_color") return <div className="flex items-center gap-3 rounded-xl bg-white p-3 text-xs font-semibold"><span className="grid size-9 place-items-center rounded-full" style={{ backgroundColor: slot.role === "chat_menu_button_color" ? cssColor : "#F1F5F9", color: slot.role === "chat_menu_icon_color" ? cssColor : "#334155" }}>＋</span>입력 메뉴</div>;
  return null;
}

export function ColorSwatch({ value, className, checkerboard = false }: { value: string; className: string; checkerboard?: boolean }) {
  if (!checkerboard) {
    return (
      <span
        className={`box-border block border border-black/15 ${className}`}
        style={{ backgroundColor: themeColorToCss(value) }}
        aria-hidden="true"
      />
    );
  }
  return (
    <span
      className={`relative box-border block overflow-hidden border border-black/15 bg-[linear-gradient(45deg,#e2e8f0_25%,transparent_25%),linear-gradient(-45deg,#e2e8f0_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#e2e8f0_75%),linear-gradient(-45deg,transparent_75%,#e2e8f0_75%)] bg-[length:8px_8px] bg-[position:0_0,0_4px,4px_-4px,-4px_0px] ${className}`}
      aria-hidden="true"
    >
      <span className="absolute inset-0" style={{ backgroundColor: themeColorToCss(value) }} />
    </span>
  );
}

function InfoTooltip({ label, content, triggerClassName }: { label: string; content: string; triggerClassName?: string }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <button type="button" aria-label={label} className={`grid shrink-0 place-items-center transition focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--tt-link)] ${triggerClassName ?? "size-7 rounded-lg text-[var(--tt-ink-muted)] hover:bg-white hover:text-[var(--tt-link)] focus-visible:bg-white focus-visible:text-[var(--tt-link)]"}`}>
          <Info size={17} strokeWidth={2.1} aria-hidden="true" />
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content side="top" align="center" sideOffset={8} collisionPadding={12} className="radix-tooltip-content z-[80] w-[min(280px,calc(100vw-24px))] rounded-xl border border-[var(--tt-line)] bg-white p-3.5 text-left shadow-[0_16px_38px_rgba(15,23,42,0.16)] outline-none">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-[var(--tt-surface-quiet)] text-[var(--tt-link)]"><Info size={15} strokeWidth={2.2} aria-hidden="true" /></span>
            <p className="min-w-0 text-[12px] font-medium leading-[1.6] text-[var(--tt-ink-soft)]">{content}</p>
          </div>
          <Tooltip.Arrow className="fill-white" width={12} height={6} />
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

function BellPreviewIcon() {
  return <span aria-hidden="true">●</span>;
}

function ColorControls({
  slot,
  colorState,
  ...props
}: SlotEditorSharedProps & { slot: ThemeAssetSlot; colorState: SlotColorState }) {
  const { colors, selections, templateId, template, platform, slots, canApplyAutoColorToAll, autoColorSummary, onColorChange, onUnlinkColor, onApplyAutoColorToAll } = props;
  const { contrastWarning, imageColorPaletteError, recommendedColor, isAutoColor, canApplyAutoColor, onApplyAutoColor } = colorState;
  const candidates = useSlotCandidates(slot, props);
  // 연동 중이면 기준 색에서 파생된 실제 값이 나와야 한다. 파생 슬롯 자기 기본값을 보여 주면
  // 프리뷰·내보내기와 어긋나고, 그 값에서 편집을 시작하는 순간 연동이 끊긴다.
  const value = getResolvedColor(slot, colors, selections, templateId, template, slots) ?? getDefaultColor(slot, templateId, template);
  const hex = themeColorRgbHex(value);
  const { draft: hexDraft, setDraft: setHexDraft, commit, commitAlpha } = useRgbInput(slot, value, onColorChange, true);
  const commitHex = () => {
    if (!/^#?[0-9a-fA-F]{6}$/.test(hexDraft) || !commit(hexDraft)) setHexDraft(hex);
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
        <ThemeColorPicker value={value} label={slot.label} onChange={(nextValue) => onColorChange(slot, nextValue)} suggestions={[...(recommendedColor ? [themeColorRgbHex(recommendedColor)] : []), ...getThemeSwatchColors(candidates)]}>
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
          onChange={(event) => commitAlpha(Number(event.currentTarget.value))}
          aria-label="투명도"
        />
        <span className="w-9 shrink-0 text-right text-xs lg:text-[11px] font-bold text-tt-ink">{Math.round(alpha)}%</span>
      </div> : null}
      </div>

      <div className="grid gap-3">
      <div className="flex min-w-0 gap-1 overflow-x-auto [&>button]:shrink-0 [&>button]:whitespace-nowrap" role="group" aria-label="색상 팔레트">
        {([ ["current", "현재 테마"], ["neutral", "뉴트럴"], ["matching", "어울리는 색"] ] as const).map(([group, label]) => <button key={group} type="button" aria-pressed={paletteGroup === group} onClick={() => setPaletteGroup(group)} className={`min-h-11 rounded-lg px-3 py-2 lg:min-h-0 text-xs font-semibold ${paletteGroup === group ? "bg-tt-surface-quiet text-tt-ink" : "text-tt-ink-soft"}`}>{label}</button>)}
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
