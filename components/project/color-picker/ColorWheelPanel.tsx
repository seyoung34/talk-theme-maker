"use client";

import { useEffect, useState } from "react";
import { Check, Pipette } from "lucide-react";
import { ColorPicker } from "react-aria-components/ColorPicker";
import { ColorSlider, SliderTrack } from "react-aria-components/ColorSlider";
import { ColorSwatchPicker, ColorSwatchPickerItem, ColorSwatch } from "react-aria-components/ColorSwatchPicker";
import { ColorThumb } from "react-aria-components/ColorThumb";
import { ColorWheel, ColorWheelTrack, parseColor } from "react-aria-components/ColorWheel";
import { I18nProvider } from "react-aria-components/I18nProvider";
import { HexField } from "./HexField";
import { readRecentColors, uniqueRgbColors } from "./recentColors";

type Color = ReturnType<typeof parseColor>;
type EyeDropperConstructor = new () => { open: () => Promise<{ sRGBHex: string }> };

const pastelSwatches = [
  ["#FFF3C4", "크림"], ["#FFD8BE", "살구"], ["#FFC2B8", "코랄"], ["#FFD1DC", "벚꽃"], ["#E6D5FF", "라일락"], ["#CFE3FF", "하늘"],
  ["#C8EEDD", "민트"], ["#DCE8C2", "세이지"], ["#F2E6D8", "오트"], ["#FFFFFF", "흰색"], ["#8C8C94", "회색"], ["#222228", "먹색"],
] as const;

const thumbClass = "size-6 rounded-full border-[3px] border-white shadow-[0_0_0_1.5px_#111318,0_2px_6px_rgb(15_23_42/0.35)] data-[focus-visible]:size-7";
const toHsb = (hex: string) => parseColor(hex).toFormat("hsb");
const toHex = (color: Color) => color.toString("hex").toUpperCase();
const normalizeHex = (raw: string) => (/^#?[0-9a-f]{6}$/i.test(raw) ? `#${raw.replace("#", "").toUpperCase()}` : null);

export type ColorWheelPanelProps = {
  /** `#RRGGBB`. 투명도는 이 패널 밖의 슬라이더가 담당한다. */
  value: string;
  label: string;
  onChange: (rgbHex: string) => void;
  suggestions?: readonly string[];
  /** 선택한 대상의 값이 서로 다르다. 조작하기 전에는 아무 값도 내보내지 않는다. */
  mixed?: boolean;
  showHex?: boolean;
  /** 넓은 곳(모달)에서는 휠과 스와치를 두 열로 둔다. */
  wide?: boolean;
};

export function ColorWheelPanel({ value, label, onChange, suggestions = [], mixed = false, showHex = true, wide = false }: ColorWheelPanelProps) {
  const external = value.toUpperCase();
  // hex는 흰색·검정에서 색조를 잃으므로 조작 중인 값은 HSB로 들고 있는다.
  const [state, setState] = useState(() => ({ color: toHsb(external), synced: external }));
  if (state.synced !== external) {
    setState({ color: toHex(state.color) === external ? state.color : toHsb(external), synced: external });
  }
  const [recent] = useState(readRecentColors);
  const [EyeDropper, setEyeDropper] = useState<EyeDropperConstructor>();
  useEffect(() => {
    const constructor = (window as unknown as { EyeDropper?: EyeDropperConstructor }).EyeDropper;
    if (constructor) setEyeDropper(() => constructor);
  }, []);

  const change = (next: Color) => {
    let color = next.toFormat("hsb");
    const previous = state.color;
    const hueOnly = next.getColorSpace() === "hsb"
      && color.getChannelValue("hue") !== previous.getChannelValue("hue")
      && color.getChannelValue("saturation") === previous.getChannelValue("saturation")
      && color.getChannelValue("brightness") === previous.getChannelValue("brightness");
    // 흰색·검정에서 링을 돌리면 아무 일도 안 일어나 보이므로, 색이 드러나는 톤으로 끌어올린다.
    if (hueOnly) {
      if (color.getChannelValue("saturation") < 15) color = color.withChannelValue("saturation", 45);
      if (color.getChannelValue("brightness") < 35) color = color.withChannelValue("brightness", 90);
    }
    setState((current) => ({ ...current, color }));
    onChange(toHex(color));
  };

  const pickFromScreen = async () => {
    try {
      const result = await new EyeDropper!().open();
      change(parseColor(result.sRGBHex));
    } catch {
      // 사용자가 취소하면 그대로 둔다.
    }
  };

  const themeSwatches = uniqueRgbColors(suggestions).slice(0, 12);
  const swatchGroups: { title: string; swatches: readonly (readonly [string, string])[] }[] = [
    { title: "현재 테마", swatches: themeSwatches.map((hex) => [hex, hex] as const) },
    { title: "감성 파스텔", swatches: pastelSwatches },
    { title: "최근 사용", swatches: recent.map((hex) => [hex, hex] as const) },
  ];

  return (
    <I18nProvider locale="ko-KR">
      <ColorPicker value={state.color} onChange={change}>
        <div role="group" aria-label={`${label} 색상 고르기`} className={`grid min-w-0 content-start gap-4 ${wide ? "sm:grid-cols-2" : ""}`}>
          <div className="grid content-start justify-items-center gap-2">
            <ColorWheel outerRadius={80} innerRadius={54} aria-label="색조">
              <ColorWheelTrack />
              <ColorThumb className={thumbClass} />
            </ColorWheel>
            <ToneSlider channel="saturation" label="채도" from="연함" to="진함" />
            <ToneSlider channel="brightness" label="밝기" from="어둡게" to="밝게" />
          </div>
          <div className="grid min-w-0 content-start gap-3">
            {swatchGroups.map((group) => group.swatches.length ? (
              <div key={group.title} className="grid gap-1.5">
                <p className="text-[11px] font-bold text-tt-ink-soft">{group.title}</p>
                <ColorSwatchPicker aria-label={group.title} {...(mixed ? { value: "#00000000" } : {})} className="grid grid-cols-[repeat(6,minmax(0,40px))] justify-between gap-1.5">
                  {group.swatches.map(([hex, name]) => (
                    <ColorSwatchPickerItem key={hex} color={hex} className="relative aspect-square w-full cursor-pointer rounded-[10px] outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-tt-focus-ring data-[selected]:ring-2 data-[selected]:ring-tt-ink data-[selected]:ring-offset-2">
                      {({ isSelected }) => (
                        <>
                          <ColorSwatch colorName={name} className="block size-full rounded-[10px] border border-black/15" />
                          {isSelected ? <Check size={16} strokeWidth={3} aria-hidden="true" className="absolute inset-0 m-auto rounded-full bg-neutral-900 p-0.5 text-white" /> : null}
                        </>
                      )}
                    </ColorSwatchPickerItem>
                  ))}
                </ColorSwatchPicker>
              </div>
            ) : null)}
            {showHex || EyeDropper ? (
              <div className="flex items-start justify-end gap-2">
                {EyeDropper ? <button type="button" aria-label="화면에서 색 고르기" onClick={() => void pickFromScreen()} className="grid size-11 place-items-center rounded-lg border border-tt-line bg-tt-surface text-tt-ink hover:bg-tt-surface-quiet"><Pipette size={17} aria-hidden="true" /></button> : null}
                {showHex ? <HexField label="색상 코드 직접 입력" value={external} mixed={mixed} normalize={normalizeHex} onCommit={(hex) => change(parseColor(hex))} /> : null}
              </div>
            ) : null}
          </div>
        </div>
      </ColorPicker>
    </I18nProvider>
  );
}

function ToneSlider({ channel, label, from, to }: { channel: "saturation" | "brightness"; label: string; from: string; to: string }) {
  return (
    <ColorSlider colorSpace="hsb" channel={channel} aria-label={label} className="grid w-[calc(100%-1.5rem)]">
      {/* React Aria가 인라인 `background`를 다시 쓰면 clip이 초기화되므로 !important 클래스로 둔다. */}
      <SliderTrack className="relative h-11 w-full rounded-[10px/22px] py-3 [background-clip:content-box]!">
        <ColorThumb className={`top-1/2 ${thumbClass}`} />
      </SliderTrack>
      <span aria-hidden="true" className="-mt-2 flex justify-between text-[10px] font-semibold text-tt-ink-muted"><span>{from}</span><span>{to}</span></span>
    </ColorSlider>
  );
}
