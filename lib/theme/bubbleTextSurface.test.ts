import { afterEach, describe, expect, it, vi } from "vitest";
import { buildBubbleTextRecommendations } from "@/lib/theme/autoColor";
import { themeColorContrast } from "@/lib/theme/color";
import { extractThemeImagePalette } from "@/lib/theme/colorPalette";
import { getThemeSlots } from "@/lib/theme/templates";

/** 60×60 그림: 어두운 몸통(가운데 글자 자리) 둘레를 큰 흰 캐릭터가 덮는다. */
const size = 60;
const inContentBox = (x: number, y: number) => x >= 15 && x < 45 && y >= 15 && y < 45;

function picture(body: number[], decoration: number[]) {
  const read = (left: number, top: number, width: number, height: number) => {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
      const color = inContentBox(left + x, top + y) ? body : decoration;
      data.set([color[0], color[1], color[2], color[3] ?? 255], (y * width + x) * 4);
    }
    return { data };
  };
  return { width: size, height: size, getContext: () => ({ drawImage: () => {}, getImageData: read }) };
}

const state = vi.hoisted(() => ({ canvas: null as unknown }));
vi.mock("@/lib/theme/android/ninepatch", () => ({
  loadNinePatchBlob: async () => ({
    innerCanvas: state.canvas,
    // 1-based, 테두리 포함 좌표. 내부 15~45가 글자 자리다.
    markers: { top: { start: 30, end: 32 }, left: { start: 30, end: 32 }, bottom: { start: 16, end: 46 }, right: { start: 16, end: 46 } },
  }),
}));

const slots = getThemeSlots("android");
const meSlot = slots.find((slot) => slot.role === "chat_bubble_me_color")!;

async function textColorFor(body: number[], decoration: number[], edit?: object, backgroundColor?: string) {
  const canvas = picture(body, decoration);
  state.canvas = canvas;
  vi.stubGlobal("createImageBitmap", async () => ({ width: size, height: size, close: () => {} }));
  vi.stubGlobal("document", { createElement: () => canvas });
  const palette = await extractThemeImagePalette({ path: "bubble.png", name: "bubble.png", size: 1, file: new File(["x"], "bubble.png") }, { backgroundColor, bubble: { platform: "android", name: "bubble.png", edit } });
  return { palette, color: buildBubbleTextRecommendations(slots, { mePalette: palette, youPalette: null, myBubbleSurface: "#FFFFFF", friendBubbleSurface: "#FFFFFF" })[meSlot.id] };
}

afterEach(() => { vi.unstubAllGlobals(); });

describe("말풍선 글자색은 몸통 색을 따른다", () => {
  const navy = [0x30, 0x39, 0x4d];
  const white = [255, 255, 255];

  it("어두운 몸통에 큰 흰 캐릭터가 있어도 밝은 글자를 쓴다", async () => {
    const { palette, color } = await textColorFor(navy, white);
    // 그림 전체 평균은 밝다. 예전에는 이 값으로 골랐다.
    expect(themeColorContrast("#1F2937", palette.average)).toBeGreaterThan(4.5);
    expect(palette.textSurface).toBe("#30394D");
    expect(color).toBe("#FFFFFF");
    expect(themeColorContrast(color, "#30394D")).toBeGreaterThan(8);
  });

  it("밝은 몸통에 큰 어두운 캐릭터가 있으면 어두운 글자를 쓴다", async () => {
    expect((await textColorFor([250, 230, 235], [10, 10, 10])).color).toBe("#1F2937");
  });

  it("글자 자리가 투명하면 뒤에 비치는 채팅방 배경색을 따른다", async () => {
    const { palette, color } = await textColorFor([0, 0, 0, 0], white, undefined, "#101418");
    expect(palette.textSurface).toBe("#101418");
    expect(color).toBe("#FFFFFF");
  });

  it("저장한 글자 영역이 있으면 그 자리를 읽는다", async () => {
    const edit = { geometry: { stretch: { x: 5, y: 5 }, contentInsets: { top: 0, left: 0, right: 50, bottom: 50 } } };
    expect((await textColorFor(navy, white, edit)).palette.textSurface).toBe("#FFFFFF");
  });
});
