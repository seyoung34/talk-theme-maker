import { describe, expect, it } from "vitest";
import { androidMarkersToBubbleGeometry, bubbleGeometryToAndroidMarkers, bubbleGeometryToLegacyEdit } from "@/lib/theme/bubbleGeometry";
import { createEmptyThemeDraft, type ThemeDraft } from "@/lib/theme/project/draft";
import { aliasKeyToPlatformRole, resolveRoleAlias } from "@/lib/theme/role/aliases";
import {
  createEmptyRoleDraft,
  liftDraftFromPlatform,
  mergePlatformRoleDrafts,
  platformTranslationRules,
  projectDraftToPlatform,
  promoteLegacyBubbleGeometry,
  resolveProjectedColor,
  type RoleDraft,
} from "@/lib/theme/role/projection";
import { allCanonicalRoles, roleToSlot, rolesVisibleOn, type CanonicalRole } from "@/lib/theme/role/registry";
import type { BubbleGeometry, ThemePlatform } from "@/lib/theme/types";

const platforms: ThemePlatform[] = ["android", "ios"];
const upload = (id: string) => ({ id });
const geometry: BubbleGeometry = { stretch: { x: 20, y: 10 }, contentInsets: { top: 5, right: 8, bottom: 6, left: 9 } };

/** 모든 role에 색/업로드(종류에 맞게)와 후보 선택을 채운 정본. */
function fullRoleDraft(): RoleDraft {
  const draft = createEmptyRoleDraft();
  for (const role of allCanonicalRoles()) {
    const key = resolveRoleAlias(role).canonical;
    const slot = roleToSlot(role, "android") ?? roleToSlot(role, "ios")!;
    if (slot.kind === "color") draft.colors[key] = "#FF0000FF".replace("FF", key.length.toString(16).padStart(2, "0").slice(-2));
    else draft.uploads[key] = [upload(`${role}:upload:1`)];
    draft.selections[key] = `${role}:base`;
  }
  draft.bubble.geometry = { bubble_me_1: geometry, bubble_you_2: { ...geometry, stretch: { x: 3, y: 4 } } };
  draft.bubble.flipX = { bubble_me_2: true };
  return draft;
}

describe("108 role 왕복", () => {
  // @good-test 2026-11-29 로컬: lib/theme/role/persistence.ts의 실수를 잡아냈다.
  it("project → lift가 활성 플랫폼 role 값을 그대로 돌려준다(① lift(project(d,p),p,d)=d)", () => {
    const d = fullRoleDraft();
    for (const platform of platforms) {
      const { draft: slotDraft } = projectDraftToPlatform(d, platform);
      const { draft: back, unmapped } = liftDraftFromPlatform(slotDraft, platform, d);
      expect(unmapped).toEqual([]);
      expect(back).toEqual(d);
    }
  });

  it("각 플랫폼 투영은 그 플랫폼 슬롯 수만큼 값을 쓴다", () => {
    const d = fullRoleDraft();
    for (const platform of platforms) {
      const { draft, omitted } = projectDraftToPlatform(d, platform);
      const written = new Set([...Object.keys(draft.colors), ...Object.keys(draft.uploads)]);
      expect(written.size).toBe(rolesVisibleOn(platform).size);
      // 반대 플랫폼에만 있는 role은 지워지지 않고 보고된다.
      const other = platform === "android" ? "ios" : "android";
      const onlyOther = [...rolesVisibleOn(other)].filter((role) => !rolesVisibleOn(platform).has(role));
      for (const role of onlyOther) {
        const key = resolveRoleAlias(role).canonical;
        if (rolesVisibleOn(platform).has(aliasKeyToPlatformRole(key, platform))) continue; // 확정 별칭은 이쪽 슬롯으로 간다
        expect(omitted.some((entry) => entry.role === key)).toBe(true);
      }
    }
  });
});

describe("불변식", () => {
  it("② project(lift(s,p),p) = s (슬롯 키 초안)", () => {
    for (const platform of platforms) {
      const s: ThemeDraft = createEmptyThemeDraft();
      const colorSlot = [...rolesVisibleOn(platform)].map((role) => roleToSlot(role, platform)!).find((slot) => slot.kind === "color")!;
      const imageSlot = [...rolesVisibleOn(platform)].map((role) => roleToSlot(role, platform)!).find((slot) => slot.kind === "image")!;
      s.colors[colorSlot.id] = "#FF112233";
      s.candidateSelections[colorSlot.id] = `${colorSlot.id}:base`;
      s.uploads[imageSlot.id] = [upload(`${imageSlot.id}:upload:x`)];
      s.candidateSelections[imageSlot.id] = `${imageSlot.id}:upload:x`; // 업로드 후보는 불투명 통과
      const bubble = roleToSlot("bubble_me_1", platform)!;
      s.bubbleGeometry[bubble.id] = geometry;
      s.bubbleFlipX[bubble.id] = true;
      const { draft } = liftDraftFromPlatform(s, platform);
      expect(projectDraftToPlatform(draft, platform).draft).toEqual(s);
    }
  });

  it("③ android 값은 ios를 거쳐도 보존된다(숨겨진 role 포함)", () => {
    const androidOnly = [...rolesVisibleOn("android")].filter((role) => !rolesVisibleOn("ios").has(role));
    const colorRole = androidOnly.find((role) => roleToSlot(role, "android")!.kind === "color")!;
    const slot = roleToSlot(colorRole, "android")!;
    const s = createEmptyThemeDraft();
    s.colors[slot.id] = "#FFABCDEF";
    s.colors[roleToSlot("chat_menu_icon_color", "android")!.id] = "#FF010203"; // 확정 별칭

    const a = liftDraftFromPlatform(s, "android").draft;
    const ios = projectDraftToPlatform(a, "ios");
    expect(ios.omitted.find((entry) => entry.role === colorRole)).toBeDefined();
    // iOS에서 편집(빈 iOS 초안)해도 숨겨진 Android 전용 role은 base에서 살아남는다.
    const afterIosEdit = liftDraftFromPlatform(ios.draft, "ios", a).draft;
    expect(afterIosEdit.colors[colorRole]).toBe("#FFABCDEF");
    // 확정 별칭은 iOS 슬롯을 통해 같은 값으로 왕복한다.
    expect(ios.draft.colors[roleToSlot("chat_button_foreground_color", "ios")!.id]).toBe("#FF010203");
    expect(projectDraftToPlatform(afterIosEdit, "android").draft).toEqual(s);
  });

  it("활성 플랫폼 슬롯에서 값이 사라지면 정본에서도 지워진다(숨겨진 role은 아니다)", () => {
    const d = fullRoleDraft();
    const { draft: back } = liftDraftFromPlatform(createEmptyThemeDraft(), "ios", d);
    for (const role of rolesVisibleOn("ios")) expect(back.colors[resolveRoleAlias(role).canonical]).toBeUndefined();
    const androidOnlyColor = [...rolesVisibleOn("android")].find((role) => !rolesVisibleOn("ios").has(role) && roleToSlot(role, "android")!.kind === "color")!;
    expect(back.colors[androidOnlyColor]).toBe(d.colors[androidOnlyColor]);
  });

  it("알 수 없는 슬롯 ID는 unmapped로 보고하고 버리지 않는다", () => {
    const s = createEmptyThemeDraft();
    s.colors["nope-slot"] = "#FF000000";
    s.bubbleGeometry[roleToSlot("bubble_me_1_selected" as CanonicalRole, "ios")!.id] = geometry; // 편집 대상이 아닌 말풍선
    const { unmapped } = liftDraftFromPlatform(s, "ios");
    expect(unmapped).toEqual(expect.arrayContaining([
      { slotId: "nope-slot", bucket: "colors" },
      { slotId: "ios-bubble-me-1-selected", bucket: "bubbleGeometry" },
    ]));
  });

  it("kind가 맞지 않는 값은 omitted(kind-mismatch)로 남고 쓰지 않는다", () => {
    const d = createEmptyRoleDraft();
    d.colors.bubble_me_1 = "#FF000000";
    const { draft, omitted } = projectDraftToPlatform(d, "android");
    expect(draft.colors).toEqual({});
    expect(omitted).toEqual([{ role: "bubble_me_1", reason: "kind-mismatch" }]);
  });

  it("제안 별칭 구성원이 슬롯 없는 플랫폼에서는 needs-human으로 보고한다", () => {
    // P2/P3은 양쪽 슬롯이 있으므로, 슬롯이 없는 경우는 Android 전용 role로만 확인한다.
    const d = createEmptyRoleDraft();
    d.colors.main_section_title_color = "#FF000000";
    const { omitted } = projectDraftToPlatform(d, "ios");
    expect(omitted).toEqual([{ role: "main_section_title_color", reason: "no-slot", rule: "ios-read-substitute:main_section_title_color" }]);
  });

  it("제안 쌍은 키를 합치지 않아 서로 다른 값이 각자 자리로 간다", () => {
    const d = createEmptyRoleDraft();
    d.colors.chat_input_text_color = "#FF111111";
    d.colors.chat_button_text_color = "#FF222222";
    const android = projectDraftToPlatform(d, "android").draft.colors;
    const ios = projectDraftToPlatform(d, "ios").draft.colors;
    expect(android[roleToSlot("chat_input_text_color", "android")!.id]).toBe("#FF111111");
    expect(ios[roleToSlot("chat_button_text_color", "ios")!.id]).toBe("#FF222222");
  });

  it("후보 ID <role>:base는 슬롯 ID로 번역하고 나머지는 그대로 통과한다", () => {
    const d = createEmptyRoleDraft();
    d.selections.main_title_color = "main_title_color:base";
    d.selections.main_background = "opaque-upload-id";
    const { draft } = projectDraftToPlatform(d, "android");
    expect(draft.candidateSelections[roleToSlot("main_title_color", "android")!.id]).toBe(`${roleToSlot("main_title_color", "android")!.id}:base`);
    expect(draft.candidateSelections[roleToSlot("main_background", "android")!.id]).toBe("opaque-upload-id");
  });
});

describe("β 번역 규칙 표", () => {
  it("platformColor.ts의 함수에서 얻은 값이며 대상 role이 해당 플랫폼에 있다", () => {
    expect(platformTranslationRules.length).toBe(7);
    for (const rule of platformTranslationRules) {
      expect(rolesVisibleOn(rule.platform).has(rule.via), rule.id).toBe(true);
      if (rule.kind === "read-substitute") {
        expect(rolesVisibleOn(rule.platform).has(rule.role), rule.id).toBe(false);
        expect(rule.via).not.toBe(rule.role);
      } else {
        expect(rolesVisibleOn(rule.platform).has(rule.role), rule.id).toBe(true);
      }
    }
  });

  it("iOS 섹션 제목 색은 description 색을 대신 읽는다", () => {
    const d = createEmptyRoleDraft();
    d.colors.main_description_color = "#FF336699";
    d.colors.main_section_title_color = "#FF000000";
    expect(resolveProjectedColor(d, "main_section_title_color", "#FFFFFFFF", "ios")).toBe(resolveProjectedColor({ ...createEmptyRoleDraft(), colors: { main_description_color: "#FF336699", main_section_title_color: "#FF336699" } }, "main_description_color", "#FFFFFFFF", "ios"));
    expect(resolveProjectedColor(d, "main_section_title_color", "#FFFFFFFF", "android")).not.toBe(resolveProjectedColor(d, "main_section_title_color", "#FFFFFFFF", "ios"));
  });

  it("iOS 눌린 셀 색은 알파를 전용 슬롯 값으로 합성한다", () => {
    const d = createEmptyRoleDraft();
    d.colors.main_body_cell_pressed_color = "#FF000000";
    const withoutAlpha = resolveProjectedColor(d, "main_body_cell_pressed_color", "#FF000000", "ios");
    d.colors.main_selected_background_alpha = "0.5";
    expect(resolveProjectedColor(d, "main_body_cell_pressed_color", "#FF000000", "ios")).not.toBe(withoutAlpha);
  });
});

describe("말풍선", () => {
  const size = { width: 120, height: 80 };
  const imageSize = () => size;

  it("geometry가 있으면 lift는 그대로 두고 파생 필드는 정본에 저장하지 않는다", () => {
    const s = createEmptyThemeDraft();
    const slot = roleToSlot("bubble_me_1", "android")!;
    const edit = bubbleGeometryToLegacyEdit(geometry, size.width, size.height);
    s.bubbleGeometry[slot.id] = edit.geometry;
    s.bubbleMarkers[slot.id] = edit.markers;
    s.bubbleInsets[slot.id] = edit.insets;
    s.bubbleStretch[slot.id] = edit.stretch;
    const { draft } = liftDraftFromPlatform(s, "android");
    expect(draft.bubble.geometry.bubble_me_1).toEqual(edit.geometry);
    expect(draft.bubble.legacy).toBeUndefined();
    // 크기를 주면 project가 같은 파생 필드를 다시 만든다.
    expect(projectDraftToPlatform(draft, "android", { imageSize }).draft).toEqual(s);
    // 크기를 모르면 geometry만 쓴다.
    const bare = projectDraftToPlatform(draft, "android").draft;
    expect(bare.bubbleGeometry[slot.id]).toEqual(edit.geometry);
    expect(bare.bubbleMarkers).toEqual({});
  });

  it("같은 geometry가 iOS 슬롯에서는 iOS용 insets/stretch로 파생된다", () => {
    const d = createEmptyRoleDraft();
    d.bubble.geometry.bubble_you_1 = geometry;
    const slot = roleToSlot("bubble_you_1", "ios")!;
    const { draft } = projectDraftToPlatform(d, "ios", { imageSize });
    expect(draft.bubbleInsets[slot.id]).toEqual(geometry.contentInsets);
    expect(draft.bubbleStretch[slot.id]).toEqual(geometry.stretch);
  });

  it("geometry → markers → geometry는 가장자리 1px를 잃는 알려진 예외가 있다", () => {
    const { width, height } = size;
    // 안쪽(가장자리 아님)은 손실이 없다.
    const inner = androidMarkersToBubbleGeometry(bubbleGeometryToAndroidMarkers(geometry, width, height), width, height);
    expect(inner).toEqual(geometry);
    // stretch가 마지막 픽셀이면 2px span 클램프로 한 칸 앞으로 돌아온다. contentInsets는 그대로다.
    const edge: BubbleGeometry = { ...geometry, stretch: { x: width - 1, y: height - 1 } };
    const back = androidMarkersToBubbleGeometry(bubbleGeometryToAndroidMarkers(edge, width, height), width, height);
    expect(back.stretch).toEqual({ x: width - 2, y: height - 2 });
    expect(back.contentInsets).toEqual(edge.contentInsets);
  });

  it("geometry 없는 옛 레코드는 legacy에 보관되고 project로 그대로 돌아간다", () => {
    const s = createEmptyThemeDraft();
    const slot = roleToSlot("bubble_me_1", "android")!;
    s.bubbleMarkers[slot.id] = bubbleGeometryToAndroidMarkers(geometry, size.width, size.height);
    const { draft } = liftDraftFromPlatform(s, "android");
    expect(draft.bubble.geometry.bubble_me_1).toBeUndefined();
    expect(draft.bubble.legacy?.bubble_me_1).toEqual({ platform: "android", markers: s.bubbleMarkers[slot.id] });
    expect(projectDraftToPlatform(draft, "android").draft).toEqual(s);
    // 반대 플랫폼 편집을 거쳐도 base의 legacy 출처 표시가 유지된다.
    const iosSide = liftDraftFromPlatform(projectDraftToPlatform(draft, "ios").draft, "ios", draft).draft;
    expect(iosSide.bubble.legacy?.bubble_me_1?.platform).toBe("android");
  });

  it("legacy는 그림 크기를 아는 시점에 geometry로 승격되고 크기를 모르면 남는다", () => {
    const s = createEmptyThemeDraft();
    const slot = roleToSlot("bubble_me_1", "android")!;
    s.bubbleMarkers[slot.id] = bubbleGeometryToAndroidMarkers(geometry, size.width, size.height);
    const { draft } = liftDraftFromPlatform(s, "android");

    const unknown = promoteLegacyBubbleGeometry(draft, () => undefined);
    expect(unknown.bubble.legacy).toBeDefined();
    expect(unknown.bubble.geometry.bubble_me_1).toBeUndefined();

    const promoted = promoteLegacyBubbleGeometry(draft, imageSize);
    expect(promoted.bubble.geometry.bubble_me_1).toEqual(geometry);
    expect(promoted.bubble.legacy).toBeUndefined();
    expect(draft.bubble.legacy).toBeDefined(); // 입력은 바뀌지 않는다

    // 크기를 lift 때 알려 주면 바로 승격한다.
    expect(liftDraftFromPlatform(s, "android", undefined, { imageSize }).draft.bubble.geometry.bubble_me_1).toEqual(geometry);
  });

  it("iOS legacy(insets/stretch)도 승격된다", () => {
    const s = createEmptyThemeDraft();
    const slot = roleToSlot("bubble_me_1", "ios")!;
    s.bubbleInsets[slot.id] = geometry.contentInsets;
    s.bubbleStretch[slot.id] = geometry.stretch;
    const { draft } = liftDraftFromPlatform(s, "ios", undefined, { imageSize: () => size });
    expect(draft.bubble.geometry.bubble_me_1).toEqual(geometry);
  });

  it("designs와 decorationSources는 role/레이어 키 그대로 왕복한다", () => {
    const s = createEmptyThemeDraft();
    const file = new File(["x"], "d.png");
    s.bubbleDecorationSources = { layer1: file };
    const { draft } = liftDraftFromPlatform(s, "ios");
    expect(projectDraftToPlatform(draft, "android").draft.bubbleDecorationSources).toEqual({ layer1: file });
  });
});

describe("기본 후보(`:base`)는 저장 키 기준", () => {
  it("별칭 role의 기본 후보가 반대 플랫폼 슬롯의 기본 후보로 투영된다", () => {
    const androidSlot = roleToSlot("chat_menu_icon_color", "android")!;
    const iosSlot = roleToSlot("chat_button_foreground_color", "ios")!;
    const a = createEmptyThemeDraft();
    a.candidateSelections[androidSlot.id] = `${androidSlot.id}:base`;
    const lifted = liftDraftFromPlatform(a, "android").draft;
    expect(lifted.selections.chat_menu_icon_color).toBe("chat_menu_icon_color:base");
    expect(projectDraftToPlatform(lifted, "ios").draft.candidateSelections[iosSlot.id]).toBe(`${iosSlot.id}:base`);
    // iOS 쪽에서 올려도 같은 키가 되어 두 플랫폼의 기본 선택이 같은 값이다.
    const i = createEmptyThemeDraft();
    i.candidateSelections[iosSlot.id] = `${iosSlot.id}:base`;
    expect(liftDraftFromPlatform(i, "ios").draft.selections).toEqual(lifted.selections);
  });
});

describe("mergePlatformRoleDrafts: 플랫폼별로 올린 정본 둘을 하나로", () => {
  const slot = (role: CanonicalRole, platform: ThemePlatform) => roleToSlot(role, platform)!;
  const lift = (platform: ThemePlatform, build: (s: ThemeDraft) => void) => {
    const s = createEmptyThemeDraft();
    build(s);
    return liftDraftFromPlatform(s, platform).draft;
  };

  it("같은 값은 한 번, 한쪽에만 있는 값은 그대로 담는다", () => {
    const a = lift("android", (s) => { s.colors[slot("main_title_color", "android").id] = "#FF111111"; s.colors[slot("main_header_color", "android").id] = "#FF222222"; });
    const o = lift("ios", (s) => { s.colors[slot("main_title_color", "ios").id] = "#FF111111"; s.colors[slot("tab_text_color", "ios").id] = "#FF333333"; });
    const { draft, conflicts } = mergePlatformRoleDrafts(a, o, "ios");
    expect(draft.colors).toEqual({ main_title_color: "#FF111111", main_header_color: "#FF222222", tab_text_color: "#FF333333" });
    expect(draft.shadow).toBeUndefined();
    expect(conflicts).toEqual([]);
  });

  it("색이 다르면 활성 값이 정본이고 반대 값은 반대 플랫폼 role 이름과 함께 shadow에 한 번 남는다(resolveAliasConflict)", () => {
    const a = lift("android", (s) => { s.colors[slot("chat_menu_icon_color", "android").id] = "#FF111111"; s.colors[slot("main_title_color", "android").id] = "#FF010101"; });
    const o = lift("ios", (s) => { s.colors[slot("chat_button_foreground_color", "ios").id] = "#FF222222"; s.colors[slot("main_title_color", "ios").id] = "#FF020202"; });
    const merged = mergePlatformRoleDrafts(a, o, "ios").draft;
    expect(merged.colors).toMatchObject({ chat_menu_icon_color: "#FF111111", main_title_color: "#FF010101" });
    expect(merged.shadow).toEqual({
      chat_menu_icon_color: { role: "chat_button_foreground_color", value: "#FF222222" },
      main_title_color: { role: "main_title_color", value: "#FF020202" },
    });
    // 반대로 합치면 반대 값이 정본이다.
    const flipped = mergePlatformRoleDrafts(o, a, "android").draft;
    expect(flipped.colors.chat_menu_icon_color).toBe("#FF222222");
    expect(flipped.shadow?.chat_menu_icon_color).toEqual({ role: "chat_menu_icon_color", value: "#FF111111" });
  });

  it("색 밖의 값이 다르면 활성 값을 쓰고 충돌로 보고한다(조용한 폐기 금지)", () => {
    const a = lift("android", (s) => { s.uploads[slot("chat_background", "android").id] = [upload("a")]; s.bubbleGeometry[slot("bubble_me_1", "android").id] = geometry; });
    const o = lift("ios", (s) => { s.uploads[slot("chat_background", "ios").id] = [upload("i")]; s.bubbleGeometry[slot("bubble_me_1", "ios").id] = { ...geometry, stretch: { x: 1, y: 1 } }; });
    const { draft, conflicts } = mergePlatformRoleDrafts(a, o, "ios");
    expect(draft.uploads.chat_background).toEqual([upload("a")]);
    expect(draft.bubble.geometry.bubble_me_1).toEqual(geometry);
    expect(conflicts).toEqual(expect.arrayContaining([{ bucket: "uploads", role: "chat_background" }, { bucket: "geometry", role: "bubble_me_1" }]));
  });

  it("같은 업로드 항목(같은 파일)은 충돌이 아니다", () => {
    const file = new File(["x"], "same.png", { type: "image/png" });
    const entry = { id: "e1", file, source: "user" as const };
    const a = lift("android", (s) => { s.uploads[slot("chat_background", "android").id] = [entry]; });
    const o = lift("ios", (s) => { s.uploads[slot("chat_background", "ios").id] = [{ ...entry }]; });
    expect(mergePlatformRoleDrafts(a, o, "ios").conflicts).toEqual([]);
  });

  it("입력을 바꾸지 않는다", () => {
    const a = lift("android", (s) => { s.colors[slot("main_title_color", "android").id] = "#FF010101"; });
    const o = lift("ios", (s) => { s.colors[slot("main_title_color", "ios").id] = "#FF020202"; });
    const frozen = JSON.stringify([a, o]);
    mergePlatformRoleDrafts(a, o, "ios");
    expect(JSON.stringify([a, o])).toBe(frozen);
  });
});

describe("업로드·후보 ID의 소유자 접두는 role 키로 번역된다 (`:base`와 같은 방식)", () => {
  const slot = (role: CanonicalRole, platform: ThemePlatform) => roleToSlot(role, platform)!;
  const entry = (id: string) => ({ id, source: "user" as const });

  it("lift는 슬롯 접두(`<slotId>:upload:…`, `:edited:`, `:bubble-copy:`, `:base`)를 `<role>:…`로 바꾼다", () => {
    for (const platform of platforms) {
      const s = createEmptyThemeDraft();
      const bg = slot("chat_background", platform);
      s.uploads[bg.id] = [entry(`${bg.id}:upload:1789`), entry(`${bg.id}:edited:1790`)];
      s.candidateSelections[bg.id] = `${bg.id}:edited:1790`;
      const tab = slot("main_background", platform);
      s.candidateSelections[tab.id] = `${tab.id}:base`;
      const { draft, unmapped } = liftDraftFromPlatform(s, platform);
      expect(unmapped).toEqual([]);
      expect(draft.uploads.chat_background?.map((item) => item.id)).toEqual(["chat_background:upload:1789", "chat_background:edited:1790"]);
      expect(draft.selections.chat_background).toBe("chat_background:edited:1790");
      expect(draft.selections.main_background).toBe("main_background:base");
    }
  });

  it("project는 반대로 그 플랫폼 슬롯 접두를 붙이고, 왕복하면 원래 값이다(양 플랫폼)", () => {
    for (const platform of platforms) {
      const s = createEmptyThemeDraft();
      const bg = slot("chat_background", platform);
      s.uploads[bg.id] = [entry(`${bg.id}:upload:1`)];
      s.remoteUploadRefs[bg.id] = [{ id: `${bg.id}:upload:2`, fileName: "a.png", mimeType: "image/png", size: 1 }];
      s.candidateSelections[bg.id] = `${bg.id}:upload:1`;
      const lifted = liftDraftFromPlatform(s, platform).draft;
      expect(lifted.remoteUploadRefs.chat_background?.[0]?.id).toBe("chat_background:upload:2");
      expect(projectDraftToPlatform(lifted, platform).draft).toEqual(normalizeForCompare(s));
      // 반대 플랫폼으로 투영하면 그 플랫폼의 슬롯 접두가 붙는다.
      const other: ThemePlatform = platform === "android" ? "ios" : "android";
      const otherSlot = slot("chat_background", other);
      const projected = projectDraftToPlatform(lifted, other).draft;
      expect(projected.uploads[otherSlot.id]?.[0]?.id).toBe(`${otherSlot.id}:upload:1`);
      expect(projected.candidateSelections[otherSlot.id]).toBe(`${otherSlot.id}:upload:1`);
      expect(projected.remoteUploadRefs[otherSlot.id]?.[0]?.id).toBe(`${otherSlot.id}:upload:2`);
    }
  });

  it("공유 말풍선: 짝 슬롯 버킷의 업로드를 가리키는 선택도 같은 role 접두로 맞는다", () => {
    for (const platform of platforms) {
      const me1 = slot("bubble_me_1", platform);
      const me2 = slot("bubble_me_2", platform);
      const s = createEmptyThemeDraft();
      s.uploads[me1.id] = [entry(`${me1.id}:upload:9`)];
      s.candidateSelections[me1.id] = `${me1.id}:upload:9`;
      s.candidateSelections[me2.id] = `${me1.id}:upload:9`; // me_2가 me_1의 업로드를 고른다
      const lifted = liftDraftFromPlatform(s, platform).draft;
      expect(lifted.uploads.bubble_me_1?.[0]?.id).toBe("bubble_me_1:upload:9");
      expect(lifted.selections.bubble_me_2).toBe("bubble_me_1:upload:9");
      expect(projectDraftToPlatform(lifted, platform).draft.candidateSelections).toEqual(s.candidateSelections);
    }
  });

  it("두 플랫폼 슬롯 접두를 단 같은 업로드는 같은 role ID로 모인다", () => {
    const a = createEmptyThemeDraft();
    const i = createEmptyThemeDraft();
    const aSlot = slot("tab_icon_chats", "android");
    const iSlot = slot("tab_icon_chats", "ios");
    const shared = entry(`${iSlot.id}:upload:engine-1-r1`); // iOS 슬롯 접두를 단 항목을 Android도 쓴다(엔진 결과)
    a.uploads[aSlot.id] = [shared];
    i.uploads[iSlot.id] = [shared];
    expect(liftDraftFromPlatform(a, "android").draft.uploads.tab_icon_chats?.[0]?.id).toBe("tab_icon_chats:upload:engine-1-r1");
    expect(liftDraftFromPlatform(i, "ios").draft.uploads.tab_icon_chats?.[0]?.id).toBe("tab_icon_chats:upload:engine-1-r1");
  });

  it("슬롯 ID가 아닌 접두와 접두 없는 ID(관리자 UUID, 자동 후보 등)는 불투명하게 통과한다", () => {
    const opaque = ["6f1c2b8e-0000-4000-8000-000000000000", "__none__", "weird:thing:1", "main_background_x:base"];
    for (const platform of platforms) {
      const bg = slot("main_background", platform);
      const s = createEmptyThemeDraft();
      s.uploads[bg.id] = opaque.map(entry);
      s.candidateSelections[bg.id] = opaque[0];
      const lifted = liftDraftFromPlatform(s, platform).draft;
      expect(lifted.uploads.main_background?.map((item) => item.id)).toEqual(opaque);
      expect(lifted.selections.main_background).toBe(opaque[0]);
      expect(projectDraftToPlatform(lifted, platform).draft.uploads[bg.id]?.map((item) => item.id)).toEqual(opaque);
    }
  });

  it("숨겨진 role의 업로드 ID는 투영에서 그대로 두고 지우지 않는다", () => {
    const d = createEmptyRoleDraft();
    d.uploads.splash = [entry("splash:upload:5")]; // Android에만 있는 role
    const { draft, omitted } = projectDraftToPlatform(d, "ios");
    expect(draft.uploads).toEqual({});
    expect(omitted.map((o) => o.role)).toContain("splash");
    expect(d.uploads.splash?.[0]?.id).toBe("splash:upload:5");
    expect(projectDraftToPlatform(d, "android").draft.uploads[slot("splash", "android").id]?.[0]?.id).toBe(`${slot("splash", "android").id}:upload:5`);
  });

  it("매니페스트의 슬롯 ID는 `:`를 포함하지 않고 어떤 role 키와도 겹치지 않는다(접두 번역의 전제)", () => {
    const roleKeys = new Set(allCanonicalRoles());
    for (const platform of platforms) {
      for (const role of rolesVisibleOn(platform)) {
        const { id } = roleToSlot(role, platform)!;
        expect(id.includes(":"), id).toBe(false);
        expect(roleKeys.has(id as CanonicalRole), id).toBe(false);
      }
    }
  });
});

function normalizeForCompare(draft: ThemeDraft): ThemeDraft {
  return JSON.parse(JSON.stringify(draft)) as ThemeDraft;
}
