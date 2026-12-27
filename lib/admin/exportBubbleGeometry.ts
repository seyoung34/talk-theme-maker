import type { BubbleEditState } from "@/lib/theme/project/stateTypes";
import type { ThemeResourceRole } from "@/lib/theme/types";

/**
 * 완성된 Export 파일에 남은 말풍선 늘림 구간·글자 여백을 프리뷰 편집값으로 되돌린다.
 *
 * Android는 aapt2가 `.9.png`의 1px 테두리를 떼고 PNG `npTc` 청크에 적어 두며,
 * iOS는 `KakaoTalkTheme.css`의 말풍선 블록에 pt 단위로 적는다.
 */

/**
 * 컴파일된 PNG의 `npTc` 청크(big-endian)를 marker로 바꾼다. 청크가 없거나 값이 어긋나면 `undefined`다.
 * marker는 1px 테두리를 포함한 좌표라 내부 좌표에 1을 더한다. 늘림 구간이 여러 개면 첫 구간만 쓴다.
 */
export function ninePatchChunkEdit(png: Uint8Array): BubbleEditState | undefined {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  if (png.byteLength < 33) return undefined;
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  // 8바이트 서명 뒤로 [길이 4][이름 4][데이터][CRC 4]가 이어진다.
  for (let offset = 8; offset + 12 <= png.byteLength;) {
    const length = view.getUint32(offset);
    const next = offset + 12 + length;
    if (next > png.byteLength) return undefined;
    if (view.getUint32(offset + 4) !== 0x6e705463) { // "npTc"
      offset = next;
      continue;
    }
    const data = offset + 8;
    if (length < 32) return undefined;
    const xCount = view.getUint8(data + 1);
    const yCount = view.getUint8(data + 2);
    if (xCount < 2 || yCount < 2 || 32 + 4 * (xCount + yCount) > length) return undefined;
    const [left, right, top, bottom] = [12, 16, 20, 24].map(at => view.getInt32(data + at));
    const x0 = view.getInt32(data + 32);
    const x1 = view.getInt32(data + 36);
    const y0 = view.getInt32(data + 32 + 4 * xCount);
    const y1 = view.getInt32(data + 36 + 4 * xCount);
    if (!(x0 >= 0 && x0 < x1 && x1 <= width && y0 >= 0 && y0 < y1 && y1 <= height)) return undefined;
    // 여백이 없으면(-1) 늘림 구간이 곧 글자 영역이다.
    const content = (start: number, end: number, size: number, fallbackStart: number, fallbackEnd: number) =>
      start >= 0 && end >= 0 && start + end < size
        ? { start: start + 1, end: size - end + 1 }
        : { start: fallbackStart + 1, end: fallbackEnd + 1 };
    return {
      markers: {
        top: { start: x0 + 1, end: x1 + 1 },
        left: { start: y0 + 1, end: y1 + 1 },
        bottom: content(left, right, width, x0, x1),
        right: content(top, bottom, height, y0, y1),
      },
    };
  }
  return undefined;
}

const iosBubbles = ([
  ["bubble_me_1", "MessageCellStyle-Send", ""],
  ["bubble_me_2", "MessageCellStyle-Send", "group-"],
  ["bubble_you_1", "MessageCellStyle-Receive", ""],
  ["bubble_you_2", "MessageCellStyle-Receive", "group-"],
] as const).map(([role, selector, group]) => ({
  role, selector, image: `-ios-${group}background-image`, insets: `-ios-${group}title-edgeinsets`,
}));

const px = /^(\d+(?:\.\d+)?)(?:px)?$/;

function numbers(values: string[], count: number) {
  if (values.length !== count) return undefined;
  const parsed = values.map(value => px.exec(value)?.[1]);
  return parsed.every(value => value !== undefined) ? parsed.map(Number) : undefined;
}

/**
 * CSS의 말풍선 늘림점·여백을 이미지 픽셀 geometry로 바꾼다.
 *
 * `css`는 주석을 뺀 본문이고, `scaleOf`는 그 role에 실제로 고른 이미지의 배율이다(이미지가 없으면 `undefined`).
 */
export function iosBubbleEdits(css: string, scaleOf: (role: ThemeResourceRole) => number | undefined) {
  const blocks = new Map<string, Map<string, string>>();
  for (const block of css.split("}")) {
    const [name, body] = block.split("{");
    if (body === undefined) continue;
    blocks.set(name.trim(), new Map(body.split(";").map(line => {
      const colon = line.indexOf(":");
      return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()] as const;
    })));
  }
  const edits: Partial<Record<ThemeResourceRole, BubbleEditState>> = {};
  for (const { role, selector, image, insets } of iosBubbles) {
    const block = blocks.get(selector);
    const scale = scaleOf(role);
    if (!block || !scale) continue;
    // `'파일.png' 17px 17px` — 파일 이름에 공백이 있어도 되게 마지막 따옴표 뒤만 읽는다.
    const background = block.get(image) ?? "";
    const stretch = numbers(background.slice(background.search(/['"][^'"]*$/) + 1).trim().split(/\s+/), 2);
    const edge = numbers((block.get(insets) ?? "").split(/\s+/), 4);
    if (!stretch || !edge) continue;
    const [top, left, bottom, right] = edge.map(value => Math.round(value * scale));
    edits[role] = {
      geometry: {
        stretch: { x: Math.round(stretch[0] * scale), y: Math.round(stretch[1] * scale) },
        contentInsets: { top, right, bottom, left },
      },
    };
  }
  return edits;
}
