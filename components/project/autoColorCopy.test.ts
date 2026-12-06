import { describe, expect, it } from "vitest";
import { autoColorAllLabel, autoColorCopy, autoColorSingleLabel, autoColorSummaryText, countUnlinked } from "./autoColorCopy";

describe("자동 맞춤 문구", () => {
  it("상태를 자동과 직접으로 표시한다", () => {
    expect(autoColorCopy.on).toBe("자동");
    expect(autoColorCopy.off).toBe("직접");
  });
  it("끊긴 수와 전체 적용 문구를 표시한다", () => {
    const summary = { linked: 3, total: 12 };
    expect(countUnlinked(summary)).toBe(9);
    expect(autoColorAllLabel(summary)).toBe("끊긴 9곳 모두 자동으로 맞추기");
    expect(autoColorSummaryText(summary)).toBe("자동 맞춤 3/12곳 · 나머지 9곳은 직접 고른 색");
  });
  it("모두 켜졌으면 완료 문구를 표시한다", () => {
    const summary = { linked: 12, total: 12 };
    expect(countUnlinked(summary)).toBe(0);
    expect(autoColorAllLabel(summary)).toBe(autoColorCopy.allOn);
    expect(autoColorSummaryText(summary)).toBe(autoColorCopy.allOn);
    expect(autoColorSingleLabel(true)).toBe("자동으로 맞춰지는 중");
  });
});
