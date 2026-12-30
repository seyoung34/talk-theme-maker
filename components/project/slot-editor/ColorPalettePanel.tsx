"use client";

import { useMemo, useState } from "react";
import { Check } from "lucide-react";
import * as Tooltip from "@radix-ui/react-tooltip";
import { SelectionIndicator } from "@/components/common/SelectionIndicator";
import { readRecentColors } from "@/components/project/color-picker/recentColors";
import type { SlotCandidate } from "@/components/project/projectModel";
import { distinctThemeColors, matchingThemeColors, recommendationInputsKey, recommendSlotColors, type PaletteContext, type TonePick } from "@/components/project/slotPalette";
import { parseThemeColor, themeColorRgbHex } from "@/lib/theme/color";
import { getPaletteFamilyLabel, paletteFamilies, type PaletteFamilyId } from "@/lib/theme/paletteRecommendation";
import type { ThemeAssetSlot } from "@/lib/theme/templates";

/** 데스크톱·모바일이 함께 쓰는 탭 정의. */
const paletteTabs = [
  { id: "theme", label: "내 테마" },
  { id: "recommended", label: "추천 색" },
  { id: "neutral", label: "무채색" },
] as const;
type PaletteTab = (typeof paletteTabs)[number]["id"];

/** 고른 계열은 슬롯을 옮겨도 이 세션 동안 유지한다. 화면 상태일 뿐이라 테마에 저장하지 않는다. */
let sessionFamily: PaletteFamilyId = "current";

/** 한 줄 6칸. 모바일은 두 줄, 데스크톱은 세 줄까지 바로 보인다. */
const visibleSwatchCount = { compact: 12, desktop: 18 };
type Swatch = { color: string; label: string; onSelect: () => void };

type Props = {
  slot: ThemeAssetSlot;
  value: string;
  candidates: SlotCandidate[];
  context: PaletteContext;
  density: "desktop" | "compact";
  /** 이 슬롯만 바꾼다. */
  onPick: (rgbHex: string) => void;
  /** 이 슬롯과 함께 자동 색의 톤을 맞춘다. */
  onApplyTone: (pick: TonePick) => void;
};

/**
 * 키가 같은 동안은 처음 계산한 값을 그대로 돌려준다. 같은 슬롯에서 색을 고르거나 조정하면 팔레트의 재료(빈도·추천 기준)가
 * 바뀌어 견본이 밀리므로, 의미 있는 전환(키 변경)에서만 최신 값으로 다시 만든다.
 */
export function useFrozenBy<T>(key: string, compute: () => T): T {
  const [state, setState] = useState(() => ({ key, value: compute() }));
  if (state.key === key) return state.value;
  // React 공식 derived-state 패턴: 렌더 중 같은 컴포넌트의 상태만 갱신하므로 중단된 렌더가 캐시를 오염시키지 않는다.
  const next = { key, value: compute() };
  setState(next);
  return next.value;
}

/** 팔레트를 새로 만들어야 하는 테마 컨텍스트 전환(배경 이미지, 테마 밝기, 템플릿, 플랫폼). 슬롯 색 편집은 포함하지 않는다. */
/** 지금 편집 중인 슬롯을 뺀 나머지 슬롯의 색·선택. Undo·AI 적용처럼 밖에서 바뀐 색은 반영하되, 이 슬롯의 색 편집에는 흔들리지 않는다. */
export function otherSlotsKey(context: PaletteContext, slotId: string) {
  const others = (record: Record<string, unknown> | undefined) => Object.entries(record ?? {}).filter(([id]) => id !== slotId).sort(([a], [b]) => (a < b ? -1 : 1));
  return JSON.stringify([others(context?.colors), others(context?.selections)]);
}

export function paletteBoundaryKey(context: PaletteContext) {
  return [context?.platform, context?.templateId, context?.themeMode ?? "", JSON.stringify(context?.colorSeeds ?? null), JSON.stringify(context?.imageColorPalette ?? null), (context?.imageBackedRoles ?? []).join(",")].join("|");
}

/** 색상 슬롯의 팔레트. 슬롯이 바뀌면 호출부가 `key`로 새로 만든다. */
export function ColorPalettePanel({ slot, value, candidates, context, density, onPick, onApplyTone }: Props) {
  const [tab, setTab] = useState<PaletteTab>("theme");
  const current = themeColorRgbHex(value);
  const boundary = paletteBoundaryKey(context);
  // 탭을 옮기거나 테마 컨텍스트가 바뀔 때만 최신 목록을 반영하고, 같은 슬롯을 편집하는 동안은 순서와 위치를 고정한다.
  const frozen = useFrozenBy(`${tab}|${boundary}|${otherSlotsKey(context, slot.id)}|${context ? recommendationInputsKey(slot, context) : ""}`, () => {
    const colorsOf = (group: SlotCandidate["paletteGroup"]) => candidates.flatMap((candidate) => (candidate.paletteGroup === group && candidate.colorValue ? [candidate.colorValue] : []));
    return { theme: distinctThemeColors(colorsOf("current")), matching: context ? matchingThemeColors(slot, context) : [], neutral: colorsOf("neutral") };
  });
  const pick = (color: string): Swatch => ({ color, label: color, onSelect: () => onPick(color) });
  const swatchesOf = (group: "theme" | "neutral") => frozen[group].map(pick);

  return (
    <Tooltip.Provider delayDuration={0}>
      <section className="grid min-w-0 gap-3" aria-label="색상 팔레트">
        <div className="relative flex min-w-0 items-center gap-1" role="group" aria-label="팔레트 종류">
          <SelectionIndicator activeKey={tab} className="rounded-xl bg-tt-surface-quiet" />
          {paletteTabs.map(({ id, label }) => (
            <button key={id} type="button" data-indicator-active={tab === id ? "" : undefined} aria-pressed={tab === id} onClick={() => setTab(id)} className="tt-editor-choice tt-press relative z-10 inline-flex h-11 shrink-0 items-center whitespace-nowrap rounded-xl px-3 text-[12px] font-semibold text-tt-ink lg:h-10">{label}</button>
          ))}
        </div>
        {tab === "theme" ? <ThemeSwatches theme={swatchesOf("theme")} matching={frozen.matching.map(pick)} current={current} limit={visibleSwatchCount[density]} /> : null}
        {tab === "neutral" ? <SwatchGrid swatches={swatchesOf("neutral")} current={current} /> : null}
        {tab === "recommended" && context ? <RecommendedColors {...{ slot, value, current, context, density, onApplyTone, pick, boundary }} /> : null}
      </section>
    </Tooltip.Provider>
  );
}

function ThemeSwatches({ theme, matching, current, limit }: { theme: Swatch[]; matching: Swatch[]; current: string; limit: number }) {
  const [expanded, setExpanded] = useState(false);
  const firstLimit = Math.min(theme.length, Math.floor(limit / 2));
  const secondLimit = limit - firstLimit;
  return <div className="grid gap-2">
    <p className="text-xs font-semibold text-tt-ink-soft">테마에서 쓰는 색</p>
    <SwatchGrid swatches={expanded ? theme : theme.slice(0, firstLimit)} current={current} />
    <p className="text-xs font-semibold text-tt-ink-soft">어울리는 색</p>
    {matching.length ? <SwatchGrid swatches={expanded ? matching : matching.slice(0, secondLimit)} current={current} /> : <p className="text-xs text-tt-ink-soft">현재 배경과 투명도에 맞는 색이 없어요. 배경이나 투명도를 조정해 주세요.</p>}
    {theme.length > firstLimit || matching.length > secondLimit ? <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)} className="min-h-11 justify-self-start rounded-lg px-2 text-xs font-semibold text-tt-ink-soft hover:text-tt-ink focus-visible:outline-2 focus-visible:outline-tt-focus-ring lg:min-h-8">{expanded ? "접기" : "더 보기"}</button> : null}
  </div>;
}

function RecommendedColors({ slot, value, current, context: liveContext, density, onApplyTone, pick, boundary }: Pick<Props, "slot" | "value" | "context" | "density" | "onApplyTone"> & { current: string; pick: (color: string) => Swatch; boundary: string }) {
  // 추천의 재료가 되는 테마 상태는 이 탭을 여는 시점으로 고정한다. 색을 고를 때마다 다시 계산되면 견본이 밀린다.
  // 목록 순서는 고정하되, 대비 판정에 쓰이는 바탕색·투명도·최소 대비가 바뀌면(Undo, AI 적용, 투명도 조정) 그 시점의 값으로 다시 만든다.
  const context = useFrozenBy(`${boundary}|${recommendationInputsKey(slot, liveContext)}`, () => liveContext);
  const [family, setFamily] = useState<PaletteFamilyId>(sessionFamily);
  // "지금 색" 기준은 이 탭을 연 시점의 색으로 고정한다. HEX·피커로 목록 밖 색을 넣어도 견본이 밀리지 않고, 탭을 다시 열면 새 색을 기준으로 잡는다.
  const [seedColor] = useState(current);
  const recommendation = useMemo(() => recommendSlotColors(slot, family, seedColor, context), [slot, family, seedColor, context]);

  // 색이 확정될 때 최근 색이 늘어난다. 값이 바뀔 때만 다시 읽는다.
  const recent = useMemo(() => (density === "desktop" && value ? readRecentColors() : []), [density, value]);
  if (!parseThemeColor(value)) return null;

  const label = getPaletteFamilyLabel(family);
  const primary = recommendation.primary.map(({ color, step }): Swatch => ({ color, label: `${label}, ${step + 1}단계, ${color}`, onSelect: () => onApplyTone({ color, family, seedColor, step }) }));
  const companion = recommendation.companion.map(({ color }, index): Swatch => ({ color, label: `${label}과 함께 쓰기, ${index + 1}번, ${color}`, onSelect: () => onApplyTone({ color, family, seedColor }) }));
  const primaryTitle = recommendation.kind === "surface" ? (family === "current" ? "지금 색 톤" : `${label} 톤`) : recommendation.kind === "button" ? "아이콘이 잘 보이는 색" : "잘 보이는 색";
  const desktop = density === "desktop";

  return (
    <div className="grid min-w-0 gap-3">
      <div role="group" aria-label="색 계열" className="flex min-w-0 gap-1.5 overflow-x-auto p-0.5 [scrollbar-width:none] lg:flex-wrap [&::-webkit-scrollbar]:hidden">
        {paletteFamilies.map((item) => (
          <button key={item.id} type="button" aria-pressed={family === item.id} onClick={() => { sessionFamily = item.id; setFamily(item.id); }} className={`tt-press h-11 shrink-0 whitespace-nowrap rounded-full border px-3 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-tt-focus-ring lg:h-8 ${family === item.id ? "border-tt-ink bg-tt-ink text-tt-on-ink" : "border-tt-line text-tt-ink-soft hover:text-tt-ink"}`}>{item.label}</button>
        ))}
      </div>
      <SwatchRow title={primaryTitle} showTitle={desktop} swatches={primary} current={current} />
      {slot.role === "main_background_color" && recommendation.kind === "surface" ? <p className="text-[11px] leading-4 text-tt-ink-soft">어두운 배경에서는 카카오톡 고정 밝은 배경의 글자가 흐려질 수 있어요.</p> : null}
      <SwatchRow title="함께 쓰기" showTitle={desktop} swatches={companion} current={current} />
      {desktop && recent.length ? <SwatchRow title="최근 사용" showTitle swatches={recent.map(pick)} current={current} /> : null}
      <p className="text-[11px] leading-4 text-tt-ink-soft">{recommendation.alphaTooLow ? "지금은 너무 투명해서 어떤 색도 잘 보이지 않아요. 투명도를 높여 주세요." : "고르면 자동으로 맞춰진 다른 색도 같은 톤으로 바뀌어요."}</p>
    </div>
  );
}

function SwatchRow({ title, showTitle, swatches, current }: { title: string; showTitle: boolean; swatches: Swatch[]; current: string }) {
  return (
    <div role="group" aria-label={title} className="grid min-w-0 gap-1.5">
      {showTitle ? <p aria-hidden="true" className="text-[11px] font-semibold text-tt-ink-soft">{title}</p> : null}
      <SwatchGrid swatches={swatches} current={current} />
    </div>
  );
}

function SwatchGrid({ swatches, current }: { swatches: Swatch[]; current: string }) {
  return (
    <div className="grid grid-cols-6 gap-2 p-0.5">
      {swatches.map(({ color, label, onSelect }) => {
        const selected = color === current;
        return (
          <Tooltip.Root key={color}>
            <Tooltip.Trigger asChild>
              <button type="button" aria-label={label} aria-pressed={selected} onClick={onSelect} className={`tt-press relative h-11 w-full min-w-0 rounded-lg border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring lg:h-10 ${selected ? "border-tt-ink ring-2 ring-tt-ink" : "border-tt-line"}`} style={{ backgroundColor: color }}>
                {selected ? <Check size={16} strokeWidth={3} aria-hidden="true" className="absolute inset-0 m-auto rounded-full bg-tt-ink p-0.5 text-tt-on-ink" /> : null}
              </button>
            </Tooltip.Trigger>
            <Tooltip.Portal><Tooltip.Content side="bottom" sideOffset={7} className="pointer-events-none z-[100] rounded-lg border border-tt-line bg-tt-surface px-2 py-1 font-mono text-xs text-tt-ink shadow-md">{color}</Tooltip.Content></Tooltip.Portal>
          </Tooltip.Root>
        );
      })}
    </div>
  );
}
