import { describe, expect, it } from "vitest";
import { captureAutoColorSnapshot, restoreAutoColorSnapshot } from "./autoColorUndo";

describe("자동 색상 실행 취소", () => {
  it("이전 값과 없던 키를 복구하고 다른 슬롯의 편집은 유지한다", () => {
    const snapshot = captureAutoColorSnapshot(["one", "two"], { one: "#123456" }, { one: "manual" });
    const restored = restoreAutoColorSnapshot(snapshot, { one: "#ABCDEF", two: "#FFFFFF", other: "#000000" }, { one: "auto", two: "auto", other: "new" });
    expect(restored.colors).toEqual({ one: "#123456", other: "#000000" });
    expect(restored.selections).toEqual({ one: "manual", other: "new" });
  });
});
