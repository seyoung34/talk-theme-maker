import { describe, expect, it } from "vitest";
import { systemTemplateMergeMessage } from "./systemTemplateMergeNotice";

describe("systemTemplateMergeMessage", () => {
  it("has no notice for clean or absent metadata", () => {
    expect(systemTemplateMergeMessage()).toBeNull();
    expect(systemTemplateMergeMessage({ conflicts: [], needsResize: [] })).toBeNull();
  });
  it.each([[1, 0], [0, 2], [1, 2]])("reports conflicts %s and resize %s", (conflicts, resize) => {
    const message = systemTemplateMergeMessage({ conflicts: Array(conflicts).fill({}), needsResize: Array(resize).fill({}) });
    if (conflicts) expect(message).toContain("이미지 충돌 1건");
    if (resize) expect(message).toContain("크기 조정이 필요한 이미지 2건");
  });
});
