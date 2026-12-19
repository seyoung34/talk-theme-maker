import { describe, expect, it } from "vitest";
import { encodeQrMatrix, qrMatrixToSvgPath } from "./qrCode";

function isFinderPatternPresent(modules: boolean[][], top: number, left: number): boolean {
  for (let r = 0; r < 7; r += 1) {
    for (let c = 0; c < 7; c += 1) {
      const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
      const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      const expected = isBorder || isCenter;
      if (modules[top + r][left + c] !== expected) return false;
    }
  }
  return true;
}

describe("qrCode", () => {
  it("encodes short handoff URL into valid version 3 QR matrix with finder and timing patterns", () => {
    const url = "https://talktheme.shop/account#exports"; // 38 bytes -> v3 (29x29)
    const matrix = encodeQrMatrix(url);

    expect(matrix.size).toBe(29);
    expect(matrix.modules).toHaveLength(29);
    expect(isFinderPatternPresent(matrix.modules, 0, 0)).toBe(true);
    expect(isFinderPatternPresent(matrix.modules, 0, matrix.size - 7)).toBe(true);
    expect(isFinderPatternPresent(matrix.modules, matrix.size - 7, 0)).toBe(true);

    // Timing patterns alternate on row 6 and col 6 between separators
    for (let i = 8; i < matrix.size - 8; i += 1) {
      expect(matrix.modules[6][i]).toBe(i % 2 === 0);
      expect(matrix.modules[i][6]).toBe(i % 2 === 0);
    }

    // Dark module at (4*version + 9, 8)
    expect(matrix.modules[4 * 3 + 9][8]).toBe(true);

    const path = qrMatrixToSvgPath(matrix, 2);
    expect(path.startsWith("M")).toBe(true);
    expect(path).toContain("z");
  });

  it("encodes URL with UUID highlight into version 6 QR matrix", () => {
    const url = "https://talktheme.shop/account?highlight=123e4567-e89b-12d3-a456-426614174000#exports"; // 85 bytes -> v6 (41x41)
    const matrix = encodeQrMatrix(url);
    expect(matrix.size).toBe(41); // version 6
    expect(isFinderPatternPresent(matrix.modules, 0, 0)).toBe(true);
    expect(isFinderPatternPresent(matrix.modules, 0, matrix.size - 7)).toBe(true);
    expect(isFinderPatternPresent(matrix.modules, matrix.size - 7, 0)).toBe(true);
  });

  it("throws when payload exceeds supported byte capacity", () => {
    expect(() => encodeQrMatrix("a".repeat(120))).toThrow(RangeError);
  });
});
