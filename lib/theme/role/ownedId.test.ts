import { describe, expect, it } from "vitest";
import { baseCandidateId, isOwnCandidate, ownedId, ownedIdRest, ownerTokenOf, rebaseOwnedId } from "@/lib/theme/role/ownedId";

// 헬퍼로 모으기 전 호출 지점이 쓰던 인라인 식. 동작이 같은지 이 식과 직접 견준다.
const legacyIsOwn = (slotId: string, candidateId: string) => candidateId.startsWith(`${slotId}:`);

describe("ownedId: 접두 결합 판정", () => {
  const slotId = "android-main-background";
  const samples = [
    `${slotId}:base`,
    `${slotId}:upload:1789`,
    `${slotId}:edited:1`,
    `${slotId}:bubble-copy:2`,
    `${slotId}:palette:#ffffff`,
    `${slotId}:`,
    slotId, // 접두 구분자가 없는 같은 이름
    `${slotId}-extra:base`, // 이름이 긴 다른 슬롯
    "android-main-backgroun:base",
    "ios-main-background-image:base",
    "__none__",
    "auto-main-palette",
    "6f1c2b8e-0000-4000-8000-000000000000",
    "",
  ];

  it("isOwnCandidate는 기존 startsWith(`${slot.id}:`) 판정과 모든 표본에서 같다", () => {
    for (const sample of samples) {
      expect(isOwnCandidate(slotId, sample), sample).toBe(legacyIsOwn(slotId, sample));
      expect(isOwnCandidate({ id: slotId }, sample), sample).toBe(legacyIsOwn(slotId, sample));
    }
  });

  it("ownedId·baseCandidateId는 기존 템플릿 리터럴과 같은 문자열을 만든다", () => {
    expect(baseCandidateId(slotId)).toBe(`${slotId}:base`);
    expect(baseCandidateId({ id: slotId })).toBe(`${slotId}:base`);
    expect(ownedId(slotId, "upload", 1789)).toBe(`${slotId}:upload:1789`);
    expect(ownedId({ id: slotId }, "bubble-builder", "family", 12, "first")).toBe(`${slotId}:bubble-builder:family:12:first`);
    expect(ownedId(slotId, "palette", "#aabbcc")).toBe(`${slotId}:palette:#aabbcc`);
  });

  it("rebaseOwnedId는 소유자 접두만 바꾸고 나머지는 보존한다", () => {
    expect(rebaseOwnedId("old-id:base", "old-id", "new-id")).toBe("new-id:base");
    expect(rebaseOwnedId("old-id:upload:1:2", "old-id", "new-id")).toBe("new-id:upload:1:2");
    expect(rebaseOwnedId("other:base", "old-id", "new-id")).toBeUndefined();
    expect(rebaseOwnedId("old-id", "old-id", "new-id")).toBeUndefined();
    expect(ownedIdRest("old-id", "old-id:a:b")).toBe("a:b");
  });

  it("ownerTokenOf는 첫 `:` 앞을 소유자로 읽는다", () => {
    expect(ownerTokenOf("a:b:c")).toEqual({ owner: "a", rest: "b:c" });
    expect(ownerTokenOf("nocolon")).toBeUndefined();
    expect(ownerTokenOf(":x")).toBeUndefined();
  });
});
