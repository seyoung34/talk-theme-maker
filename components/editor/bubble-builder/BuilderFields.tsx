"use client";

import { ThemeColorPicker } from "@/components/project/ThemeColorPicker";
import { themeColorRgbHex, themeColorToCss } from "@/lib/theme/color";

export function BuilderSection({ children, compact = false }: { children: React.ReactNode; compact?: boolean }) {
  return <section className={`grid ${compact ? "gap-2 px-1 pb-1" : "gap-3 rounded-2xl border border-tt-line p-4"}`}>{children}</section>;
}


export function RangeField({ label, value, min, max, suffix = "", onChange, compact = false }: { label: string; value: number; min: number; max: number; suffix?: string; onChange: (value: number) => void; compact?: boolean }) {
  return (
    <label className={`grid grid-cols-[1fr_auto] gap-x-3 font-bold text-tt-ink-soft ${compact ? "gap-y-0 text-[11px]" : "gap-y-1 text-xs"}`}>
      <span>{label}</span>
      <span className="tabular-nums">{Math.round(value)}{suffix}</span>
      <input type="range" className={`col-span-2 accent-tt-ink ${compact ? "h-4" : ""}`} min={min} max={max} value={value} onChange={(event) => onChange(Number(event.currentTarget.value))} />
    </label>
  );
}


/**
 * 라벨과 색상 코드를 한 줄에 나란히 두면 2열 배치의 좁은 폭(360px 기기에서 약 149px)에서
 * 자리가 모자라 줄바꿈이 일어나 카드 높이가 두 배가 된다. 견본 옆에 두 줄로 쌓아 폭을 아낀다.
 */
export function ColorField({ label, value, onChange, compact = false }: { label: string; value: string; onChange: (value: string) => void; compact?: boolean }) {
  return (
    <div className={`flex items-center font-bold text-tt-ink-soft ${compact ? "gap-1.5 py-1 text-[11px]" : "gap-2 rounded-xl border border-tt-line bg-tt-surface px-3 py-2 text-xs"}`}>
      <ThemeColorPicker value={value} label={label} onChange={onChange}>
        <button
          type="button"
          aria-label={`${label} 색상 선택 열기`}
          className={`relative shrink-0 cursor-pointer overflow-hidden border border-tt-line transition hover:ring-2 hover:ring-tt-focus-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tt-focus-ring active:scale-95 ${compact ? "size-7 rounded-md" : "size-8 rounded-lg shadow-sm"}`}
        >
          <span className="absolute inset-0" style={{ backgroundColor: themeColorToCss(value) }} aria-hidden="true" />
        </button>
      </ThemeColorPicker>
      <span className="grid min-w-0 leading-tight">
        <span className="truncate">{label}</span>
        <span className={`truncate font-mono font-medium text-tt-ink-muted ${compact ? "text-[9px]" : "text-[10px]"}`}>{themeColorRgbHex(value)}</span>
      </span>
    </div>
  );
}
