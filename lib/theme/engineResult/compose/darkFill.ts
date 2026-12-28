import { themeColorContrast } from "@/lib/theme/color";
import { darkThemeSurface } from "@/lib/theme/themeMode";

/**
 * 다크 테마의 말풍선 채움색. 엔진(`factory-v2/src/harness/colors/dark.ts`)과 같은 목표를 쓴다: 흰 글자가 읽히고(밝기 0.17 이하)
 * 채팅방 배경과 1.8:1 이상 벌어진다. 색조와 채도는 두고 밝기만 옮긴다.
 */
export const darkFillMinimumSeparation = 1.8;
const separationTarget = 1.85;
const maximumLuminance = 0.17;
const minimumLuminance = 0.045;
const lightnessStep = 0.002;

/** 흰 말풍선은 다크에서 쓸 수 없어 엔진과 같은 어두운 대역 색으로 바꾼다. */
const whiteStandIns = { me: "#2a3350", you: "#232838" } as const;

// 순검정과의 대비에서 밝기를 되돌린다. 대비 계산식을 한 곳(`color.ts`)만 쓰기 위해서다.
const luminance = (hex: string) => themeColorContrast(hex, "#000000") * 0.05 - 0.05;

/** `#rrggbb`만 계산할 수 있다. 다른 표기는 밝기가 NaN이 되어 아래 탐색이 끝나지 않는다. */
const isHex = (value: string) => /^#[0-9a-f]{6}$/i.test(value);

/** 읽을 수 없는 원색은 흰색처럼 대역 색으로, 읽을 수 없는 배경은 기본 다크 바탕으로 본다. */
export function darkBubbleFill(source: string, side: "me" | "you", chatSurface: string): string {
  const hex = !isHex(source) || source.toLowerCase() === "#ffffff" ? whiteStandIns[side] : source.toLowerCase();
  const field = luminance(isHex(chatSurface) ? chatSurface : darkThemeSurface) + 0.05;
  const above = field * separationTarget - 0.05;
  // 배경이 덜 어두우면 위쪽에는 흰 글자가 읽히는 자리가 없다. 그때는 배경보다 어둡게 벌린다.
  const [low, high] = above < maximumLuminance - 0.02 ? [Math.max(minimumLuminance, above), maximumLuminance] : [0, Math.min(maximumLuminance, field / separationTarget - 0.05)];
  const { hue, saturation, lightness } = toHsl(hex);
  let color = hex;
  const direction = luminance(hex) < low ? 1 : -1;
  for (let step = 1; luminance(color) < low || luminance(color) > high; step += 1) {
    const next = lightness + direction * step * lightnessStep;
    if (next < 0 || next > 1) break;
    color = fromHsl(hue, saturation, next);
  }
  return color;
}

/** 다크 말풍선의 외곽선. 채움색보다 조금 밝게 해 경계만 보이게 한다. */
export function darkTonalOutline(fill: string): string {
  for (let amount = 0.12; amount <= 0.7; amount += 0.04) {
    const candidate = mixWhite(fill, amount);
    if (themeColorContrast(candidate, fill) >= 1.5) return candidate;
  }
  return mixWhite(fill, 0.7);
}

const channels = (hex: string) => [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
const toHex = (values: number[]) => `#${values.map((value) => Math.round(value).toString(16).padStart(2, "0")).join("")}`;
const mixWhite = (hex: string, amount: number) => toHex(channels(hex).map((value) => value + (255 - value) * amount));

function toHsl(hex: string) {
  const [red, green, blue] = channels(hex).map((value) => value / 255);
  const maximum = Math.max(red, green, blue);
  const minimum = Math.min(red, green, blue);
  const chroma = maximum - minimum;
  const lightness = (maximum + minimum) / 2;
  if (!chroma) return { hue: 0, saturation: 0, lightness };
  const sector = maximum === red ? ((green - blue) / chroma + 6) % 6 : maximum === green ? (blue - red) / chroma + 2 : (red - green) / chroma + 4;
  return { hue: sector * 60, saturation: chroma / (1 - Math.abs(2 * lightness - 1)), lightness };
}

function fromHsl(hue: number, saturation: number, lightness: number) {
  const amplitude = saturation * Math.min(lightness, 1 - lightness);
  return toHex([0, 8, 4].map((offset) => {
    const position = (offset + hue / 30) % 12;
    return (lightness - amplitude * Math.max(-1, Math.min(position - 3, 9 - position, 1))) * 255;
  }));
}
