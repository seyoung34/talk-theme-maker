import { describe, expect, it } from "vitest";
import { getBubblePairRole, getImageAssetFallbackRole, getInheritedSourceSlot, getInitialSlotCandidateSelections, getResolvedAssetUrl, getSlotCandidates, stripVolatileUploadFields, type SlotUploads } from "@/lib/theme/project/state";
import { createThemeProjectAnalysis } from "@/lib/theme/project/diagnostics";
import { getThemeSlots, themeTemplates } from "@/lib/theme/templates";

// getImageAssetFallbackRole은 별도 지정이 없는 이미지 슬롯이 어떤 슬롯을 상속하는지 정의하는 순수 함수다.
describe("getImageAssetFallbackRole", () => {
  it("풀사이즈 프로필은 기본 프로필 이미지를 상속한다", () => {
    expect(getImageAssetFallbackRole("profile_image_full_1")).toBe("profile_image_1");
    expect(getImageAssetFallbackRole("profile_image_full_2")).toBe("profile_image_2");
    expect(getImageAssetFallbackRole("profile_image_full_3")).toBe("profile_image_3");
  });

  it("탭 선택(focused) 아이콘은 같은 탭의 기본 아이콘을 상속한다", () => {
    expect(getImageAssetFallbackRole("tab_icon_friends_focused")).toBe("tab_icon_friends");
    expect(getImageAssetFallbackRole("tab_icon_chats_focused")).toBe("tab_icon_chats");
    expect(getImageAssetFallbackRole("tab_icon_now_focused")).toBe("tab_icon_now");
    expect(getImageAssetFallbackRole("tab_icon_shopping_focused")).toBe("tab_icon_shopping");
    expect(getImageAssetFallbackRole("tab_icon_more_focused")).toBe("tab_icon_more");
    expect(getImageAssetFallbackRole("tab_icon_call_focused")).toBe("tab_icon_call");
    expect(getImageAssetFallbackRole("tab_icon_piccoma_focused")).toBe("tab_icon_piccoma");
  });

  it("기본(default) 탭 아이콘 자체는 상속 대상이 없다", () => {
    expect(getImageAssetFallbackRole("tab_icon_friends")).toBeUndefined();
    expect(getImageAssetFallbackRole("tab_icon_more")).toBeUndefined();
  });

  it("상속 규칙이 없는 슬롯은 undefined를 반환한다", () => {
    expect(getImageAssetFallbackRole("main_background")).toBeUndefined();
    expect(getImageAssetFallbackRole("chat_background")).toBeUndefined();
  });
});

describe("getBubblePairRole", () => {
  it("pairs first and grouped bubbles only within the same side", () => {
    expect(getBubblePairRole("bubble_me_1")).toBe("bubble_me_2");
    expect(getBubblePairRole("bubble_me_2")).toBe("bubble_me_1");
    expect(getBubblePairRole("bubble_you_1")).toBe("bubble_you_2");
    expect(getBubblePairRole("bubble_you_2")).toBe("bubble_you_1");
    expect(getBubblePairRole("bubble_me_1_selected")).toBeUndefined();
  });
});

describe("getInheritedSourceSlot", () => {
  const template = themeTemplates[0];
  const slots = getThemeSlots("android");
  const focused = slots.find((slot) => slot.role === "tab_icon_friends_focused")!;
  const base = slots.find((slot) => slot.role === "tab_icon_friends")!;

  it("초기 선택 아이콘은 일반 아이콘과 다른 기본 이미지를 유지한다", () => {
    const selections = getInitialSlotCandidateSelections(slots, template.id, template);
    const source = getInheritedSourceSlot(focused, {}, selections, template.id, template, slots);
    expect(source).toBeUndefined();
    expect(getResolvedAssetUrl(focused, {}, selections, template.id, template, slots)).not.toBe(getResolvedAssetUrl(base, {}, selections, template.id, template, slots));
  });

  it("일반 아이콘이 변경되면 선택 아이콘이 기본값(미선택 또는 :base)일 때 자동으로 따라간다", () => {
    const selections = { ...getInitialSlotCandidateSelections(slots, template.id, template), [base.id]: "custom" };
    expect(getInheritedSourceSlot(focused, {}, selections, template.id, template, slots)?.id).toBe(base.id);
    // 기존 시스템 템플릿처럼 선택 아이콘에 기본 후보 ID(:base)가 저장되어 있어도 일반 아이콘을 따라간다.
    selections[focused.id] = getSlotCandidates(focused, template.id, template)[0].id;
    expect(getInheritedSourceSlot(focused, {}, selections, template.id, template, slots)?.id).toBe(base.id);
  });

  it("선택 아이콘을 다른 candidate로 직접 지정하면 상속하지 않는다", () => {
    const selections = { ...getInitialSlotCandidateSelections(slots, template.id, template), [focused.id]: "some-other-candidate" };
    expect(getInheritedSourceSlot(focused, {}, selections, template.id, template, slots)).toBeUndefined();
  });

  it("상속 규칙이 없는 슬롯은 상속 대상이 없다", () => {
    const bg = slots.find((slot) => slot.role === "main_background")!;
    const selections = getInitialSlotCandidateSelections(slots, template.id, template);
    expect(getInheritedSourceSlot(bg, {}, selections, template.id, template, slots)).toBeUndefined();
  });
});

describe("basic Android bubble asset separation", () => {
  const template = themeTemplates[0];
  const slots = getThemeSlots("android");
  const bubbleRoles = ["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"] as const;

  it("candidate는 일반 PNG를 보여주고 resolved asset은 9-patch를 유지한다", () => {
    const selections = getInitialSlotCandidateSelections(slots, template.id, template);

    for (const role of bubbleRoles) {
      const slot = slots.find((candidate) => candidate.role === role)!;
      const candidate = getSlotCandidates(slot, template.id, template).find((item) => item.isDefault)!;

      expect(candidate.assetUrl).toMatch(/\.9\.png$/);
      expect(candidate.previewUrl).toMatch(/(?<!\.9)\.png$/);
      expect(getResolvedAssetUrl(slot, {}, selections, template.id, template, slots)).toBe(candidate.assetUrl);
    }
  });

  it("편집기 분석에도 export 원본과 별도의 프리뷰 URL을 전달한다", () => {
    const selections = getInitialSlotCandidateSelections(slots, template.id, template);
    const analysis = createThemeProjectAnalysis(template, "android", slots, {}, {}, selections);
    const me1 = analysis.files.find((file) => file.name === "theme_chatroom_bubble_me_01_image.9.png");

    expect(me1?.sourceUrl).toBe("/template-assets/basic/android/theme_chatroom_bubble_me_01_image.9.png");
    expect(me1?.previewUrl).toBe("/template-assets/basic/android/theme_chatroom_bubble_me_01_image.png");
    expect(me1?.previewName).toBe("theme_chatroom_bubble_me_01_image.png");
  });

  it("peer 슬롯이 소유한 공유 업로드를 편집기 분석 파일로 전달한다", () => {
    const me1Slot = slots.find((slot) => slot.role === "bubble_me_1")!;
    const me2Slot = slots.find((slot) => slot.role === "bubble_me_2")!;
    const sharedFile = new File(["shared"], "shared-bubble.png", { type: "image/png" });
    const selections = {
      ...getInitialSlotCandidateSelections(slots, template.id, template),
      [me1Slot.id]: "shared-upload",
    };
    const analysis = createThemeProjectAnalysis(
      template,
      "android",
      slots,
      { [me2Slot.id]: [{ id: "shared-upload", file: sharedFile }] },
      {},
      selections,
    );
    const me1 = analysis.files.find((file) => file.name === me1Slot.fileName);

    expect(me1?.file).toBe(sharedFile);
    expect(me1?.sourceUrl).toBeUndefined();
    expect(analysis.diagnostics).not.toContainEqual(expect.objectContaining({ code: "missing-asset", slotId: me1Slot.id }));
  });

  it("catalog-only 업로드는 preview URL을 분석에도 전달하고 missing 진단을 만들지 않는다", () => {
    const mainSlot = slots.find((slot) => slot.role === "main_background")!;
    const selections = { ...getInitialSlotCandidateSelections(slots, template.id, template), [mainSlot.id]: "catalog-upload" };
    const uploads: SlotUploads = {
      [mainSlot.id]: [{
        id: "catalog-upload",
        catalog: {
          selection: { kind: "catalog", assetId: "admin:asset-a", revision: 1, variantKey: "canonical" },
          fileName: "main@3x.png",
          mimeType: "image/png",
          size: 1024,
          sourceScale: 3,
          width: 1125,
          height: 2436,
          pngSignatureVerified: true,
          previewUrl: "https://cdn.example.com/main.webp",
        },
      }],
    };

    const analysis = createThemeProjectAnalysis(template, "android", slots, uploads, {}, selections);
    const main = analysis.files.find((file) => file.path === mainSlot.path);

    expect(main?.file).toBeUndefined();
    expect(main?.previewUrl).toBe("https://cdn.example.com/main.webp");
    expect(analysis.diagnostics).not.toContainEqual(expect.objectContaining({ code: "missing-asset", slotId: mainSlot.id }));
  });
});

describe("stripVolatileUploadFields", () => {
  const catalog = {
    selection: { kind: "catalog" as const, assetId: "admin:a", revision: 1, variantKey: "canonical" },
    fileName: "bg.png",
    mimeType: "image/png",
    size: 10,
    sourceScale: 3 as const,
    width: 9,
    height: 9,
    pngSignatureVerified: true,
    legacyStoragePath: "admin-assets/a/bg.png",
  };

  /**
   * `previewUrl`은 10분짜리 서명 URL이다. IndexedDB에 들어가면 다음 세션에서 만료된 주소를
   * `<img>`에 넘겨 슬롯이 조용히 빈다.
   */
  it("previewUrl을 떼어 내고 나머지는 보존한다", () => {
    const result = stripVolatileUploadFields({
      "slot-a": [{ id: "u1", catalog: { ...catalog, previewUrl: "https://signed.example/x?token=abc" } }],
    });
    expect(result["slot-a"]?.[0]?.catalog).toEqual(catalog);
  });

  it("previewUrl이 없으면 같은 객체를 그대로 돌려준다", () => {
    const uploads = { "slot-a": [{ id: "u1", catalog }] };
    expect(stripVolatileUploadFields(uploads)).toBe(uploads);
  });

  it("catalog 없는 항목과 빈 슬롯을 건드리지 않는다", () => {
    const file = new File([new Uint8Array([1])], "a.png", { type: "image/png" });
    const uploads = { "slot-a": [{ id: "u1", file }], "slot-b": undefined };
    expect(stripVolatileUploadFields(uploads)).toBe(uploads);
  });
});

/**
 * catalog 참조만 있는 항목은 File이 없다. 슬롯이 채워졌는지는 참조의 존재로 판정해야 하고,
 * 화면용 파생물(`previewUrl`)로 판정하면 안 된다 — 서명이 만료되거나 실패하면 정상적으로
 * 내보내지는 슬롯에 "필수 파일 필요" 경고가 뜬다.
 */
describe("createThemeProjectAnalysis catalog 참조 진단", () => {
  const template = themeTemplates.find((item) => item.id === "basic")!;
  const slots = getThemeSlots("android");
  const slot = slots.find((item) => item.id === "android-main-background")!;
  const catalogEntry = (previewUrl?: string) => ({
    id: "u1",
    source: "admin" as const,
    catalog: {
      selection: { kind: "catalog" as const, assetId: "admin:a", revision: 1, variantKey: "canonical" },
      fileName: "bg.png",
      mimeType: "image/png",
      size: 10,
      sourceScale: 3 as const,
      width: 9,
      height: 9,
      pngSignatureVerified: true,
      ...(previewUrl ? { previewUrl } : {}),
    },
  });

  function missingAssetCodes(previewUrl?: string) {
    const selections = { ...getInitialSlotCandidateSelections(slots, template.id, template), [slot.id]: "u1" };
    const analysis = createThemeProjectAnalysis(template, "android", slots, { [slot.id]: [catalogEntry(previewUrl)] }, {}, selections);
    return analysis.diagnostics.filter((item) => item.code === "missing-asset" && item.slotId === slot.id);
  }

  it("previewUrl이 없어도 필수 파일 경고를 내지 않는다", () => {
    expect(missingAssetCodes()).toHaveLength(0);
  });

  it("previewUrl이 있을 때와 없을 때 판정이 같다", () => {
    expect(missingAssetCodes("https://signed.example/x?token=abc")).toHaveLength(0);
  });

  it("catalog 참조도 File도 없으면 여전히 경고한다", () => {
    const selections = { ...getInitialSlotCandidateSelections(slots, template.id, template), [slot.id]: "u1" };
    const analysis = createThemeProjectAnalysis(template, "android", slots, { [slot.id]: [{ id: "u1", source: "admin" as const }] }, {}, selections);
    expect(analysis.diagnostics.filter((item) => item.code === "missing-asset" && item.slotId === slot.id)).toHaveLength(1);
  });
});
