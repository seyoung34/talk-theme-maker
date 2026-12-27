import { describe, expect, it } from "vitest";
import { createRoleDraftSignature } from "@/components/project/draftSignature";
import { createEmptyThemeDraft, createInitialThemeDraft, type ThemeDraft } from "@/lib/theme/project/draft";
import {
  createRoleDraftFromView,
  fillDefaultSelections,
  getPlatformSwitchBlock,
  prepareRestoredEditorState,
  reselectPlatform,
  type PlatformSwitchContext,
} from "@/lib/theme/role/editorState";
import { liftDraftFromPlatform, projectDraftToPlatform, type RoleDraft } from "@/lib/theme/role/projection";
import { rolesVisibleOn, roleToSlot, slotToRole, type CanonicalRole } from "@/lib/theme/role/registry";
import { getThemeSlots } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";

const slotId = (role: CanonicalRole, platform: ThemePlatform) => roleToSlot(role, platform)!.id;
const file = (name: string) => new File([new Uint8Array(4)], name, { type: "image/png", lastModified: 11 });

/** 활성 플랫폼의 모든 색 슬롯에 색을, 모든 이미지 슬롯에 업로드(+그 선택)를 채운 뷰. 말풍선 4개에는 geometry와 flipX도 둔다. */
function richView(platform: ThemePlatform): ThemeDraft {
  const draft = createInitialThemeDraft(platform, "basic");
  let index = 0;
  for (const slot of getThemeSlots(platform)) {
    index += 1;
    if (slot.kind === "color") {
      draft.colors[slot.id] = `#FF${(index % 256).toString(16).padStart(2, "0")}${((index * 7) % 256).toString(16).padStart(2, "0")}33`;
      continue;
    }
    const uploadId = `${slot.id}:upload:${index}`;
    draft.uploads[slot.id] = [{ id: uploadId, file: file(`${slot.id}.png`), source: "user" }];
    draft.candidateSelections[slot.id] = uploadId;
  }
  for (const role of ["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"] as const) {
    const id = slotId(role, platform);
    draft.bubbleGeometry[id] = { stretch: { x: 20, y: 12 }, contentInsets: { top: 5, right: 6, bottom: 7, left: 8 } };
    draft.bubbleFlipX[id] = true;
  }
  return draft;
}

/** 슬롯 키가 모두 `platform` 슬롯인지(반대 플랫폼 슬롯이나 모르는 키가 섞이지 않았는지). */
function foreignKeys(view: ThemeDraft, platform: ThemePlatform) {
  const own = new Set(getThemeSlots(platform).map((slot) => slot.id));
  const keys = [
    ...Object.keys(view.colors), ...Object.keys(view.uploads), ...Object.keys(view.remoteUploadRefs), ...Object.keys(view.candidateSelections),
    ...Object.keys(view.bubbleGeometry), ...Object.keys(view.bubbleMarkers), ...Object.keys(view.bubbleInsets), ...Object.keys(view.bubbleStretch), ...Object.keys(view.bubbleFlipX),
  ];
  return keys.filter((key) => !own.has(key));
}

const androidOnly = [...rolesVisibleOn("android")].filter((role) => !rolesVisibleOn("ios").has(role));
const iosOnly = [...rolesVisibleOn("ios")].filter((role) => !rolesVisibleOn("android").has(role));
const androidOnlyColor = androidOnly.find((role) => roleToSlot(role, "android")!.kind === "color")!;
const iosOnlyColor = iosOnly.find((role) => roleToSlot(role, "ios")!.kind === "color")!;
const commonColor = "main_title_color" as CanonicalRole;
const manualAndroidOnlyColor = androidOnly.find((role) => roleToSlot(role, "android")!.kind === "color" && !roleToSlot(role, "android")!.autoColorRecipe)!;
/** 자동 팔레트가 아닌(사용자가 직접 정하는) 공통 색 role. 자동 연동 색은 서명에서 빠지므로 서명 테스트는 이 role을 쓴다. */
const manualCommonColor = [...rolesVisibleOn("android")].find((role) => {
  const a = roleToSlot(role, "android")!;
  const i = roleToSlot(role, "ios");
  return a.kind === "color" && i?.kind === "color" && !a.autoColorRecipe && !i.autoColorRecipe;
})!;

describe("createRoleDraftFromView / fillDefaultSelections", () => {
  it("값은 활성 플랫폼 것만 담고, 반대 플랫폼 전용 role은 값이 비어 있다", () => {
    const view = richView("android");
    const roleDraft = createRoleDraftFromView(view, "android", "basic");
    expect(roleDraft.colors[androidOnlyColor]).toBeDefined();
    expect(roleDraft.colors[iosOnlyColor]).toBeUndefined();
    expect(roleDraft.uploads[iosOnly.find((role) => roleToSlot(role, "ios")!.kind !== "color")!]).toBeUndefined();
  });

  it("반대 플랫폼 전용 role에도 시작 선택은 채운다(전환해도 값이 생기지 않게)", () => {
    const roleDraft = createRoleDraftFromView(createInitialThemeDraft("android", "basic"), "android", "basic");
    for (const role of iosOnly) {
      const slot = roleToSlot(role, "ios")!;
      if (slot.autoColorRecipe) expect(roleDraft.selections[role]).toBe("auto-color:main-palette-v2");
    }
    // 이미 있는 선택은 건드리지 않는다.
    const filled = fillDefaultSelections({ ...roleDraft, selections: { ...roleDraft.selections, [commonColor]: "custom" } }, "basic", "android");
    expect(filled.selections[commonColor]).toBe("custom");
    // 이미 다 채워졌으면 같은 객체를 돌려준다.
    expect(fillDefaultSelections(roleDraft, "basic", "android")).toBe(roleDraft);
  });
});

describe("reselectPlatform (투영 재선택)", () => {
  it("공통 role 값은 전환 뒤 반대 플랫폼에 미리 채워지고, 뷰에는 그 플랫폼 슬롯 키만 있다", () => {
    const android = richView("android");
    const switched = reselectPlatform({ view: android, platform: "android", next: "ios", base: createRoleDraftFromView(android, "android", "basic") });
    expect(foreignKeys(switched.view, "ios")).toEqual([]);
    expect(switched.view.colors[slotId(commonColor, "ios")]).toBe(android.colors[slotId(commonColor, "android")]);
    // Android 전용 role의 값은 iOS 뷰에 없다(내보내기에 섞이지 않는다).
    for (const role of androidOnly) {
      const slot = roleToSlot(role, "android")!;
      expect(switched.view.colors[slot.id]).toBeUndefined();
      expect(switched.view.uploads[slot.id]).toBeUndefined();
    }
    // 하지만 정본에는 남아 있다.
    expect(switched.roleDraft.colors[androidOnlyColor]).toBe(android.colors[slotId(androidOnlyColor, "android")]);
  });

  it("android → ios → android 왕복 뒤 뷰가 같다(색·업로드·선택·말풍선)", () => {
    const android = richView("android");
    const base = createRoleDraftFromView(android, "android", "basic");
    const toIos = reselectPlatform({ view: android, platform: "android", next: "ios", base });
    const back = reselectPlatform({ view: toIos.view, platform: "ios", next: "android", base: toIos.roleDraft });
    expect(back.view.colors).toEqual(android.colors);
    expect(back.view.uploads).toEqual(android.uploads);
    expect(back.view.candidateSelections).toEqual(android.candidateSelections);
    expect(back.view.bubbleGeometry).toEqual(android.bubbleGeometry);
    expect(back.view.bubbleFlipX).toEqual(android.bubbleFlipX);
  });

  it("iOS에서 한 공통 role 편집은 Android로 돌아와도 보이고, 반대 플랫폼 전용 값은 보존된다", () => {
    const android = richView("android");
    const base = createRoleDraftFromView(android, "android", "basic");
    const toIos = reselectPlatform({ view: android, platform: "android", next: "ios", base });
    const edited: ThemeDraft = { ...toIos.view, colors: { ...toIos.view.colors, [slotId(commonColor, "ios")]: "#FF010203", [slotId(iosOnlyColor, "ios")]: "#FF0A0B0C" } };
    const back = reselectPlatform({ view: edited, platform: "ios", next: "android", base: toIos.roleDraft });
    expect(back.view.colors[slotId(commonColor, "android")]).toBe("#FF010203");
    expect(back.view.colors[slotId(androidOnlyColor, "android")]).toBe(android.colors[slotId(androidOnlyColor, "android")]);
    expect(back.roleDraft.colors[iosOnlyColor]).toBe("#FF0A0B0C");
    // 다시 iOS로 가면 iOS 전용 값이 돌아온다.
    const again = reselectPlatform({ view: back.view, platform: "android", next: "ios", base: back.roleDraft });
    expect(again.view.colors[slotId(iosOnlyColor, "ios")]).toBe("#FF0A0B0C");
  });

  it("전환만으로는 role 서명이 바뀌지 않고, 값을 바꾸면 바뀐다", () => {
    const android = richView("android");
    const base = createRoleDraftFromView(android, "android", "basic");
    const before = createRoleDraftSignature(liftDraftFromPlatform(android, "android", base).draft);
    const toIos = reselectPlatform({ view: android, platform: "android", next: "ios", base });
    const afterIos = createRoleDraftSignature(liftDraftFromPlatform(toIos.view, "ios", toIos.roleDraft).draft);
    expect(afterIos).toBe(before);
    const back = reselectPlatform({ view: toIos.view, platform: "ios", next: "android", base: toIos.roleDraft });
    expect(createRoleDraftSignature(liftDraftFromPlatform(back.view, "android", back.roleDraft).draft)).toBe(before);

    const changed = liftDraftFromPlatform({ ...toIos.view, colors: { ...toIos.view.colors, [slotId(manualCommonColor, "ios")]: "#FF111111" } }, "ios", toIos.roleDraft).draft;
    expect(createRoleDraftSignature(changed)).not.toBe(before);
    // 숨겨진(Android 전용) role 값이 달라져도 서명이 바뀐다 — 놓치면 저장 안 한 변경이 사라진다.
    const hiddenChanged = { ...toIos.roleDraft, colors: { ...toIos.roleDraft.colors, [manualAndroidOnlyColor]: "#FF121212" } };
    expect(createRoleDraftSignature(hiddenChanged)).not.toBe(before);
  });

  it("새 프로젝트(시작 선택만)도 전환 때 서명이 바뀌지 않는다", () => {
    for (const first of ["android", "ios"] as const) {
      const next: ThemePlatform = first === "android" ? "ios" : "android";
      const view = createInitialThemeDraft(first, "basic");
      const base = createRoleDraftFromView(view, first, "basic");
      const before = createRoleDraftSignature(liftDraftFromPlatform(view, first, base).draft);
      const switched = reselectPlatform({ view, platform: first, next, base });
      expect(createRoleDraftSignature(liftDraftFromPlatform(switched.view, next, switched.roleDraft).draft)).toBe(before);
      expect(foreignKeys(switched.view, next)).toEqual([]);
    }
  });

  it("업로드·후보 선택 id의 소유자는 전환 뒤 활성 플랫폼 슬롯을 가리킨다", () => {
    const android = richView("android");
    const base = createRoleDraftFromView(android, "android", "basic");
    const toIos = reselectPlatform({ view: android, platform: "android", next: "ios", base });
    const iosSlot = roleToSlot("chat_background", "ios")!;
    expect(toIos.view.candidateSelections[iosSlot.id]?.startsWith(`${iosSlot.id}:upload:`)).toBe(true);
    expect(toIos.view.uploads[iosSlot.id]?.[0]?.id.startsWith(`${iosSlot.id}:upload:`)).toBe(true);
  });

  it("뷰 → 정본 → 같은 플랫폼 뷰가 불변이다 (project ∘ lift)", () => {
    for (const platform of ["android", "ios"] as const) {
      const view = richView(platform);
      const roleDraft = createRoleDraftFromView(view, platform, "basic");
      const projected = projectDraftToPlatform(roleDraft, platform).draft;
      expect(projected.colors).toEqual(view.colors);
      expect(projected.uploads).toEqual(view.uploads);
      expect(projected.candidateSelections).toEqual(view.candidateSelections);
    }
  });

  it("정본이 비어 있어도(구형 레코드) 전환은 값을 만들지 않는다", () => {
    const empty = createEmptyThemeDraft();
    const switched = reselectPlatform({ view: empty, platform: "android", next: "ios" });
    expect(switched.view).toEqual(empty);
  });
});

describe("getPlatformSwitchBlock", () => {
  const ok: PlatformSwitchContext = {
    enabled: true, current: "android", next: "ios", ready: true,
    activeSystemTemplate: false, activeUserTemplate: false, busy: false, materializationPending: false,
  };
  it("막을 이유가 없으면 null", () => expect(getPlatformSwitchBlock(ok)).toBeNull());
  it("플래그 꺼짐·같은 플랫폼·준비 전·저장/내보내기 중·재료화 대기를 막는다", () => {
    expect(getPlatformSwitchBlock({ ...ok, enabled: false })).toBe("disabled");
    expect(getPlatformSwitchBlock({ ...ok, next: "android" })).toBe("same-platform");
    expect(getPlatformSwitchBlock({ ...ok, ready: false })).toBe("not-ready");
    expect(getPlatformSwitchBlock({ ...ok, busy: true })).toBe("busy");
    expect(getPlatformSwitchBlock({ ...ok, materializationPending: true })).toBe("materialization-pending");
  });
  it("시스템 템플릿은 내 템플릿으로 저장되기 전까지 거부하고, 저장된 뒤에는 허용한다", () => {
    expect(getPlatformSwitchBlock({ ...ok, activeSystemTemplate: true })).toBe("system-template");
    expect(getPlatformSwitchBlock({ ...ok, activeSystemTemplate: true, activeUserTemplate: true })).toBeNull();
  });
  it("시스템 템플릿의 양쪽 variant를 합쳐 열었으면(roleMerged) 저장 없이 전환을 허용한다", () => {
    expect(getPlatformSwitchBlock({ ...ok, activeSystemTemplate: true, roleMerged: true })).toBeNull();
    expect(getPlatformSwitchBlock({ ...ok, activeSystemTemplate: true, roleMerged: false })).toBe("system-template");
  });
  it("합쳐 열었어도 플래그 꺼짐·준비 전·저장/내보내기 중·재료화 대기는 그대로 막는다", () => {
    const merged = { ...ok, activeSystemTemplate: true, roleMerged: true };
    expect(getPlatformSwitchBlock({ ...merged, enabled: false })).toBe("disabled");
    expect(getPlatformSwitchBlock({ ...merged, ready: false })).toBe("not-ready");
    expect(getPlatformSwitchBlock({ ...merged, busy: true })).toBe("busy");
    expect(getPlatformSwitchBlock({ ...merged, materializationPending: true })).toBe("materialization-pending");
  });
});

describe("prepareRestoredEditorState", () => {
  const hydrate = async (uploads: Record<string, unknown>) => uploads as never;

  it("정본이 없으면(플래그 꺼짐) 지금처럼 구형 필드 그대로이고 정본을 만들지 않는다", async () => {
    const draft = richView("android");
    const prepared = await prepareRestoredEditorState({ ok: true, via: "legacy-fields", draft }, "android", "basic", hydrate);
    expect(prepared.roleDraft).toBeUndefined();
    expect(prepared.draft.colors).toBe(draft.colors);
  });

  it("정본이 있으면 정본 업로드를 수화하고 시작 선택을 채워 활성 플랫폼 뷰로 투영한다", async () => {
    const view = richView("ios");
    const roleDraft: RoleDraft = { ...liftDraftFromPlatform(view, "ios").draft, selections: {} };
    roleDraft.colors[androidOnlyColor] = "#FF334455";
    let hydratedKeys: string[] = [];
    const prepared = await prepareRestoredEditorState({ ok: true, via: "roleDraft", draft: view, roleDraft }, "ios", "basic", async (uploads) => {
      hydratedKeys = Object.keys(uploads);
      return uploads;
    });
    // 수화는 role 키 업로드 전체(숨겨진 role 포함)에 대해 한 번 돈다.
    expect(hydratedKeys.length).toBeGreaterThan(0);
    expect(hydratedKeys.every((key) => slotToRole({ id: key, platform: "ios" }) === undefined)).toBe(true);
    expect(prepared.roleDraft!.colors[androidOnlyColor]).toBe("#FF334455");
    expect(Object.keys(prepared.roleDraft!.selections).length).toBeGreaterThan(0);
    expect(foreignKeys(prepared.draft as ThemeDraft, "ios")).toEqual([]);
  });
});

it("releases the old Android launcher when replacing or resetting the icon from iOS", () => {
  const android = createInitialThemeDraft("android", "basic");
  const bg = slotId("launcher_background", "android");
  android.uploads[bg] = [{ id: "old", file: file("old.png") }];
  android.candidateSelections[bg] = "old";
  const ios = reselectPlatform({ view: android, platform: "android", next: "ios" });
  expect(ios.roleDraft.selections.launcher_background).toBe("old");
  const icon = slotId("theme_icon", "ios");
  for (const selection of ["new", icon + ":base"]) {
    const edited: ThemeDraft = {
      ...ios.view, setBy: { theme_icon: "operator" },
      uploads: { [icon]: [{ id: "new", file: file("new.png") }] },
      candidateSelections: { ...ios.view.candidateSelections, [icon]: selection },
    };
    const back = reselectPlatform({ view: edited, platform: "ios", next: "android", base: ios.roleDraft });
    expect(back.view.candidateSelections[bg]).toBe(bg + ":base");
  }
});
