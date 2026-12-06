import { describe, expect, it } from "vitest";
import { createEmptyThemeDraft, type ThemeDraft } from "@/lib/theme/project/draft";
import { createRoleDraftFromView, reselectPlatform } from "@/lib/theme/role/editorState";
import { liftDraftFromPlatform } from "@/lib/theme/role/projection";
import { roleToSlot, type CanonicalRole } from "@/lib/theme/role/registry";
import { mergeSystemVariantViews, systemVariantToThemeDraft } from "@/lib/theme/role/systemVariantMerge";
import type { SystemTemplateMetadataRecord } from "@/lib/theme/systemTemplates/types";
import type { BubbleGeometry, ThemePlatform } from "@/lib/theme/types";

const slotId = (role: CanonicalRole, platform: ThemePlatform) => roleToSlot(role, platform)!.id;
const upload = (id: string) => ({ id });
const geometry: BubbleGeometry = { stretch: { x: 20, y: 10 }, contentInsets: { top: 5, right: 8, bottom: 6, left: 9 } };

function view(build: (draft: ThemeDraft) => void): ThemeDraft {
  const draft = createEmptyThemeDraft();
  build(draft);
  return draft;
}

// 공통 role: main_title_color(색), chat_background(이미지), bubble_me_1. Android 전용: main_header_color. iOS 전용: tab_text_color.
const android = (build: (d: ThemeDraft) => void) => ({ platform: "android" as const, view: view(build) });
const ios = (build: (d: ThemeDraft) => void) => ({ platform: "ios" as const, view: view(build) });

describe("mergeSystemVariantViews: 양쪽 variant를 role 하나로", () => {
  it("공통 role은 활성 variant에 값이 없어도 반대 variant 값으로 채워진다(뷰에도 보인다)", () => {
    const merged = mergeSystemVariantViews({
      templateId: "basic",
      active: android(() => undefined),
      other: ios((d) => { d.colors[slotId("main_title_color", "ios")] = "#FF010203"; }),
    });
    expect(merged.roleDraft.colors.main_title_color).toBe("#FF010203");
    expect(merged.view.colors[slotId("main_title_color", "android")]).toBe("#FF010203");
  });

  it("한쪽 전용 role은 숨겨진 값으로 보존되고, 전환하면 저장 없이 그 값이 보인다", () => {
    const merged = mergeSystemVariantViews({
      templateId: "basic",
      active: android((d) => { d.colors[slotId("main_header_color", "android")] = "#FF111111"; }),
      other: ios((d) => { d.colors[slotId("tab_text_color", "ios")] = "#FF222222"; }),
    });
    expect(merged.roleDraft.colors).toMatchObject({ main_header_color: "#FF111111", tab_text_color: "#FF222222" });
    // Android 뷰에는 iOS 전용 슬롯이 없다.
    expect(Object.keys(merged.view.colors)).toContain(slotId("main_header_color", "android"));
    expect(Object.values(merged.view.colors)).not.toContain("#FF222222");

    const toIos = reselectPlatform({ view: merged.view, platform: "android", next: "ios", base: merged.roleDraft });
    expect(toIos.view.colors[slotId("tab_text_color", "ios")]).toBe("#FF222222");
    const back = reselectPlatform({ view: toIos.view, platform: "ios", next: "android", base: toIos.roleDraft });
    expect(back.view.colors[slotId("main_header_color", "android")]).toBe("#FF111111");
  });

  it("색이 충돌하면 활성 플랫폼이 이기고 반대 값은 shadow에 보관된다", () => {
    const build = (a: ThemePlatform, value: string) => (d: ThemeDraft) => { d.colors[slotId("main_title_color", a)] = value; };
    const merged = mergeSystemVariantViews({ templateId: "basic", active: android(build("android", "#FF0000AA")), other: ios(build("ios", "#FF0000BB")) });
    expect(merged.roleDraft.colors.main_title_color).toBe("#FF0000AA");
    expect(merged.roleDraft.shadow?.main_title_color).toEqual({ role: "main_title_color", value: "#FF0000BB" });
    expect(merged.shadowedColors).toBe(1);

    // 활성 플랫폼을 뒤집으면 정본도 뒤집힌다(활성 우선 규칙).
    const flipped = mergeSystemVariantViews({ templateId: "basic", active: ios(build("ios", "#FF0000BB")), other: android(build("android", "#FF0000AA")) });
    expect(flipped.roleDraft.colors.main_title_color).toBe("#FF0000BB");
    expect(flipped.roleDraft.shadow?.main_title_color).toEqual({ role: "main_title_color", value: "#FF0000AA" });
  });

  it("색 밖의 값이 충돌하면 활성 값이 정본이고 충돌로 보고한다(업로드·말풍선 geometry)", () => {
    const merged = mergeSystemVariantViews({
      templateId: "basic",
      active: android((d) => { d.uploads[slotId("chat_background", "android")] = [upload("a")]; d.bubbleGeometry[slotId("bubble_me_1", "android")] = geometry; }),
      other: ios((d) => { d.uploads[slotId("chat_background", "ios")] = [upload("i")]; d.bubbleGeometry[slotId("bubble_me_1", "ios")] = { ...geometry, stretch: { x: 1, y: 1 } }; }),
    });
    expect(merged.roleDraft.uploads.chat_background).toEqual([upload("a")]);
    expect(merged.roleDraft.bubble.geometry.bubble_me_1).toEqual(geometry);
    expect(merged.conflicts).toEqual(expect.arrayContaining([
      { bucket: "uploads", role: "chat_background", otherPlatform: "ios", reason: "differs" },
      { bucket: "geometry", role: "bubble_me_1", otherPlatform: "ios", reason: "differs" },
    ]));
  });

  it("활성 variant에 없는 반대 variant의 업로드·말풍선은 정본에 들어가 뷰에 투영된다", () => {
    const merged = mergeSystemVariantViews({
      templateId: "basic",
      active: android(() => undefined),
      other: ios((d) => { d.uploads[slotId("chat_background", "ios")] = [upload("i")]; d.bubbleGeometry[slotId("bubble_me_1", "ios")] = geometry; d.bubbleFlipX[slotId("bubble_me_1", "ios")] = true; }),
    });
    expect(merged.view.uploads[slotId("chat_background", "android")]).toEqual([upload("i")]);
    expect(merged.view.bubbleGeometry[slotId("bubble_me_1", "android")]).toEqual(geometry);
    expect(merged.view.bubbleFlipX[slotId("bubble_me_1", "android")]).toBe(true);
    expect(merged.conflicts).toEqual([]);
  });

  it("반대 variant가 비어 있으면 활성 variant 하나를 올린 것과 같다", () => {
    const active = android((d) => { d.colors[slotId("main_header_color", "android")] = "#FF111111"; d.uploads[slotId("chat_background", "android")] = [upload("a")]; });
    const merged = mergeSystemVariantViews({ templateId: "basic", active, other: ios(() => undefined) });
    expect(merged.roleDraft).toEqual(createRoleDraftFromView(active.view, "android", "basic"));
  });

  it("합친 정본의 활성 role은 뷰와 어긋나지 않는다(lift(view) = 정본의 활성 role)", () => {
    const merged = mergeSystemVariantViews({
      templateId: "basic",
      active: android((d) => { d.colors[slotId("main_header_color", "android")] = "#FF111111"; }),
      other: ios((d) => { d.colors[slotId("main_title_color", "ios")] = "#FF010203"; d.colors[slotId("tab_text_color", "ios")] = "#FF222222"; }),
    });
    expect(liftDraftFromPlatform(merged.view, "android", merged.roleDraft).draft).toEqual(merged.roleDraft);
  });

  it("입력 뷰를 바꾸지 않는다", () => {
    const active = android((d) => { d.colors[slotId("main_title_color", "android")] = "#FF0000AA"; });
    const other = ios((d) => { d.colors[slotId("main_title_color", "ios")] = "#FF0000BB"; d.uploads[slotId("chat_background", "ios")] = [upload("i")]; });
    const before = JSON.stringify([active, other]);
    mergeSystemVariantViews({ templateId: "basic", active, other });
    expect(JSON.stringify([active, other])).toBe(before);
  });

  it("같은 플랫폼 둘은 합치지 않는다", () => {
    expect(() => mergeSystemVariantViews({ templateId: "basic", active: android(() => undefined), other: android(() => undefined) })).toThrow();
  });
});

describe("systemVariantToThemeDraft", () => {
  it("variant 행을 슬롯 키 초안으로 바꾸고 서버 행은 바꾸지 않는다", () => {
    const record = {
      id: "v1", bundleId: "b1", title: "t", baseTemplateId: "basic", platform: "android", status: "published", visibility: "public", pricingType: "free",
      tags: [], createdAt: 1, updatedAt: 2,
      overrides: {
        colors: { [slotId("main_header_color", "android")]: "#FF111111" },
        uploads: {},
        candidateSelections: {},
        uploadRefs: { [slotId("chat_background", "android")]: [{ id: "r", fileName: "r.png", mimeType: "image/png", size: 1, storagePath: "system-templates/r.png" }] },
        bubbleEdits: { geometry: { [slotId("bubble_me_1", "android")]: geometry }, markers: {}, insets: {}, stretch: {}, flipX: { [slotId("bubble_me_1", "android")]: true }, designs: {} },
      },
    } as unknown as SystemTemplateMetadataRecord;
    const before = JSON.stringify(record);
    const draft = systemVariantToThemeDraft(record, {});
    expect(draft.colors[slotId("main_header_color", "android")]).toBe("#FF111111");
    expect(draft.remoteUploadRefs).toBe(record.overrides.uploadRefs);
    expect(draft.bubbleGeometry[slotId("bubble_me_1", "android")]).toEqual(geometry);
    expect(draft.bubbleFlipX[slotId("bubble_me_1", "android")]).toBe(true);
    expect(JSON.stringify(record)).toBe(before);
  });
});
