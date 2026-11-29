// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { estimateFacingFromMask } from "./facing";
import type { RgbaImage } from "./stretch";

/**
 * 방향 마스크 추정의 상수(`topShare`, `decisiveShift`)를 factory 순수 함수가 같은 실루엣에서 낸 값과 대조한다.
 * factory에도 이 추정만 따로 보는 테스트가 없어서, 경계(좌/우/front가 갈리는 곳) 근처의 실루엣을 골라 골든으로 고정했다.
 * `sensitiveTo`는 그 상수를 바꾸면 결과가 달라지는 케이스다. 만든 법은 `fixtures/README.md`.
 */
type Rect = [number, number, number, number];
type GoldenCase = { name: string; width: number; height: number; rects: Rect[]; sensitiveTo: string[]; expected: { facing: string; score: number; box?: unknown } };
const golden = JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures/facing-ledge-golden.json"), "utf8")) as { facing: GoldenCase[] };

function mask({ width, height, rects }: { width: number; height: number; rects: Rect[] }): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (const [x0, y0, x1, y1] of rects) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data[(y * width + x) * 4 + 3] = 255;
  return { width, height, data };
}

describe("estimateFacingFromMask against factory-v2", () => {
  it("covers left, right and front on both sides of each constant", () => {
    expect(new Set(golden.facing.map((item) => item.expected.facing))).toEqual(new Set(["left", "right", "front"]));
    expect(golden.facing.some((item) => item.sensitiveTo.includes("topShare"))).toBe(true);
    expect(golden.facing.some((item) => item.sensitiveTo.includes("decisiveShift"))).toBe(true);
  });

  it.each(golden.facing)("$name reads $expected.facing like factory-v2", (item) => {
    const estimate = estimateFacingFromMask(mask(item));
    expect({ facing: estimate.facing, score: estimate.score, box: estimate.box }).toEqual(item.expected);
  });
});
