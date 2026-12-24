/**
 * 크기·여백 비율만 다르게 렌더한 같은 그림(프로필 ↔ 테마 아이콘)을 픽셀로 판별한다. 순수 함수.
 *
 * 엔진은 두 이미지를 같은 원본(인물 사진 또는 캐릭터 머리)에서 만들지만 크기와 크롭 비율이 달라 sha256이 항상 다르다.
 * 전체 평균 차이는 옅은 그림끼리 다른 그림도 가깝게 나오므로, 배경색을 뺀 **내용 영역**만 잘라 같은 격자로 맞춘 뒤
 * 내용 크기에 대한 상대 오차로 비교한다. 애매하면 다른 그림으로 본다(따로 보여 주는 쪽이 안전하다).
 */
const GRID = 16;
/** 배경과 이만큼 다르면 내용 픽셀이다(0..255, 채널 최대값). */
const CONTENT_DELTA = 12;
const MAX_RELATIVE_ERROR = 0.35;
const MAX_ASPECT_GAP = 0.12;
const MAX_BACKGROUND_GAP = 24;

export type ArtworkPixels = { data: ArrayLike<number>; width: number; height: number };

function signature({ data, width, height }: ArtworkPixels) {
  const corners = [0, width - 1, (height - 1) * width, height * width - 1];
  const background = [0, 1, 2].map((c) => corners.reduce((sum, pixel) => sum + data[pixel * 4 + c]!, 0) / corners.length);
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (Math.max(...background.map((value, c) => Math.abs(data[i + c]! - value))) <= CONTENT_DELTA) continue;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
  }
  if (right < 0) return null;
  const boxWidth = right - left + 1;
  const boxHeight = bottom - top + 1;
  const cells = new Float64Array(GRID * GRID * 3);
  for (let gy = 0; gy < GRID; gy++) {
    const y0 = top + Math.floor((gy * boxHeight) / GRID);
    const y1 = Math.max(y0 + 1, top + Math.floor(((gy + 1) * boxHeight) / GRID));
    for (let gx = 0; gx < GRID; gx++) {
      const x0 = left + Math.floor((gx * boxWidth) / GRID);
      const x1 = Math.max(x0 + 1, left + Math.floor(((gx + 1) * boxWidth) / GRID));
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) sum += data[(y * width + x) * 4 + c]!;
        cells[(gy * GRID + gx) * 3 + c] = sum / ((y1 - y0) * (x1 - x0)) - background[c]!;
      }
    }
  }
  return { cells, aspect: boxWidth / boxHeight, background };
}

export function isSameArtwork(a: ArtworkPixels, b: ArtworkPixels): boolean {
  const first = signature(a);
  const second = signature(b);
  // 단색 타일은 비교할 내용이 없다.
  if (!first || !second) return false;
  if (first.background.some((value, c) => Math.abs(value - second.background[c]!) > MAX_BACKGROUND_GAP)) return false;
  if (Math.abs(first.aspect / second.aspect - 1) > MAX_ASPECT_GAP) return false;
  let error = 0;
  let size = 0;
  for (let i = 0; i < first.cells.length; i++) {
    error += Math.abs(first.cells[i]! - second.cells[i]!);
    size += Math.max(Math.abs(first.cells[i]!), Math.abs(second.cells[i]!));
  }
  return size > 0 && error / size <= MAX_RELATIVE_ERROR;
}
