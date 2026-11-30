import { describe, expect, it } from "vitest";
import { autoMainPaletteCandidateId } from "@/lib/theme/autoColor";
import { createEmptyThemeDraft, createInitialThemeDraft, getSystemVariantIdForPlatform, normalizeThemeDraft, type PersistedThemeDraft } from "@/lib/theme/project/draft";

/**
 * 저장 레코드 → 런타임 초안 승격 계약.
 *
 * 나중에 추가된 필드는 예전 레코드에 없다. optional로 읽기 때문에 승격을 빠뜨려도 타입은
 * 통과하고, 화면에서만 `undefined` 참조로 터진다. 승격을 한 함수에 모아 두고 여기서 잠근다.
 */
describe("normalizeThemeDraft", () => {
  function legacyRecord(): PersistedThemeDraft {
    const { bubbleGeometry, bubbleFlipX, bubbleDesigns, bubbleDecorationSources, ...rest } = createEmptyThemeDraft();
    void bubbleGeometry;
    void bubbleFlipX;
    void bubbleDesigns;
    void bubbleDecorationSources;
    return rest;
  }

  it("나중에 추가된 필드가 없는 레코드를 빈 객체로 채운다", () => {
    const normalized = normalizeThemeDraft(legacyRecord());

    expect(normalized.bubbleGeometry).toEqual({});
    expect(normalized.bubbleFlipX).toEqual({});
    expect(normalized.bubbleDesigns).toEqual({});
    expect(normalized.bubbleDecorationSources).toEqual({});
  });

  it("이미 있는 값은 덮어쓰지 않는다", () => {
    const flipX = { "slot-a": true };
    expect(normalizeThemeDraft({ ...legacyRecord(), bubbleFlipX: flipX }).bubbleFlipX).toBe(flipX);
  });

  it("나머지 필드는 그대로 통과시킨다", () => {
    const record = { ...legacyRecord(), colors: { "slot-a": "#ffffff" }, candidateSelections: { "slot-a": "candidate" } };
    const normalized = normalizeThemeDraft(record);

    expect(normalized.colors).toBe(record.colors);
    expect(normalized.candidateSelections).toBe(record.candidateSelections);
    expect(normalized.uploads).toBe(record.uploads);
  });

  it("빈 초안에는 반전 맵이 항상 존재한다", () => {
    // 런타임 계약이다. 컴포넌트가 `draft.bubbleFlipX[slotId]`를 조건 없이 읽을 수 있어야 한다.
    expect(createEmptyThemeDraft().bubbleFlipX).toEqual({});
  });

  it("새 iOS 초안은 어두운 배경 연동 슬롯을 자동 후보로 시작한다", () => {
    const draft = createInitialThemeDraft("ios", "basic");

    expect(draft.candidateSelections["ios-main-text-color"]).toBe(autoMainPaletteCandidateId);
    expect(draft.candidateSelections["ios-main-description-color"]).toBe(autoMainPaletteCandidateId);
    expect(draft.candidateSelections["ios-tab-background-color"]).toBe(autoMainPaletteCandidateId);
  });
});

describe("getSystemVariantIdForPlatform (시스템 템플릿 출처 variant)", () => {
  const opened = { id: "v-android" };
  const merged = { id: "v-android", roleMerge: { variantIds: { android: "v-android", ios: "v-ios" } } };

  it("합치지 않았으면 연 variant 그대로다(플랫폼과 무관)", () => {
    expect(getSystemVariantIdForPlatform(opened, "android")).toBe("v-android");
    expect(getSystemVariantIdForPlatform(opened, "ios")).toBe("v-android");
  });

  it("합쳐 열었으면 현재 플랫폼의 variant를 가리킨다", () => {
    expect(getSystemVariantIdForPlatform(merged, "android")).toBe("v-android");
    expect(getSystemVariantIdForPlatform(merged, "ios")).toBe("v-ios");
  });

  it("한쪽 variant ID만 알면 반대 플랫폼은 연 variant로 되돌아간다", () => {
    expect(getSystemVariantIdForPlatform({ id: "v-android", roleMerge: { variantIds: { android: "v-android" } } }, "ios")).toBe("v-android");
  });

  it("시스템 템플릿이 아니면 undefined", () => {
    expect(getSystemVariantIdForPlatform(null, "ios")).toBeUndefined();
    expect(getSystemVariantIdForPlatform(undefined, "android")).toBeUndefined();
  });
});
