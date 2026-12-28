import { describe, expect, it } from "vitest";
import { allCanonicalRoles, roleToSlot } from "@/lib/theme/role/registry";
import { classifyBundleVariants, composeRoleDraft, isKindMismatchRole, type BundleClassification } from "@/lib/theme/role/systemStore/classify";
import { projectSystemStoreDraft } from "@/lib/theme/role/systemStore/projection";
import { bundleOf, deepFreeze, makeRow, slotIdOf, squareGeometry, type RowSpec } from "@/lib/theme/role/systemStore/testFixtures";
import { systemVariantToThemeDraft } from "@/lib/theme/role/systemVariantMerge";
import type { ThemePlatform } from "@/lib/theme/types";

/** 분류 → 정본(base + overrides) → 플랫폼 투영이 variant 뷰와 같은지, 그리고 role별 분류를 합성 행으로 고정한다. */
const classify = (android?: RowSpec, ios?: RowSpec, bundle = bundleOf()): BundleClassification =>
  classifyBundleVariants({
    bundle,
    variants: [...(android ? [makeRow("android", android)] : []), ...(ios ? [makeRow("ios", ios)] : [])],
  });

const classOf = (result: BundleClassification, role: string, bucket?: string) =>
  result.entries.find((entry) => entry.role === role && (bucket === undefined || entry.bucket === bucket))?.class;

describe("classifyBundleVariants: 색", () => {
  it("값이 같으면 same(base), 다르면 differs(양쪽 overrides), 한쪽에만 있으면 onlyOne", () => {
    const result = classify(
      { colors: { main_title_color: "#FF0000FF", tab_paragraph_color: "#FF00FF00", main_background_color: "#FFFFFFFF" } },
      { colors: { main_title_color: "#FF0000FF", tab_paragraph_color: "#FF123456" } },
    );
    expect(classOf(result, "main_title_color")).toBe("same");
    expect(classOf(result, "tab_paragraph_color")).toBe("differs");
    expect(classOf(result, "main_background_color")).toBe("onlyOne");
    expect(result.base.colors).toEqual({ main_title_color: "#FF0000FF" });
    expect(result.overrides.android.colors).toEqual({ tab_paragraph_color: "#FF00FF00", main_background_color: "#FFFFFFFF" });
    expect(result.overrides.ios.colors).toEqual({ tab_paragraph_color: "#FF123456" });
    expect(result.roles.tab_paragraph_color).toBe("differs");
  });

  it("한 플랫폼에만 슬롯이 있는 role은 platformOnly로 base에 보존한다", () => {
    const result = classify({ colors: { main_header_color: "#FF111111" } }, { colors: { tab_text_color: "#FF222222" } });
    expect(classOf(result, "main_header_color")).toBe("platformOnly");
    expect(classOf(result, "tab_text_color")).toBe("platformOnly");
    expect(result.base.colors).toEqual({ main_header_color: "#FF111111", tab_text_color: "#FF222222" });
    expect(result.overrides.android.colors).toEqual({});
    expect(result.roundTrip.android?.ok).toBe(true);
    expect(result.roundTrip.ios?.ok).toBe(true);
  });

  it("iOS 행에 섹션 제목 색이 없으면 Android 값을 base에 두고, 저장본에서 다시 만들어도 iOS가 그 색을 쓴다", () => {
    const android = { colors: { main_section_title_color: "#FFFFCC00" }, selections: { main_section_title_color: "base" } };
    const result = classify(android, { colors: { main_description_color: "#FF6D7072" }, selections: { main_description_color: "base" } });
    expect(result.base.colors.main_section_title_color).toBe("#FFFFCC00");
    expect(result.overrides.android.colors.main_section_title_color).toBeUndefined();
    expect(result.overrides.ios.colors.main_section_title_color).toBeUndefined();
    expect(result.roundTrip.android?.ok).toBe(true);
    expect(result.roundTrip.ios?.ok).toBe(true);
    const ios = projectSystemStoreDraft(composeRoleDraft(result.base, result.overrides.ios), "ios", result.ids.ios!);
    expect(ios.colors[slotIdOf("main_section_title_color", "ios")]).toBe("#FFFFCC00");

    // iOS 행이 자기 색을 갖고 있으면 그대로 플랫폼별 값이다.
    const own = classify(android, { colors: { main_section_title_color: "#FF123456" }, selections: { main_section_title_color: "base" } });
    expect(classOf(own, "main_section_title_color", "colors")).toBe("differs");
  });

  it("확정 별칭(P1)은 한 키로 합쳐 같은 값이면 same, 다르면 differs", () => {
    const same = classify({ colors: { chat_menu_icon_color: "#FF010203" } }, { colors: { chat_button_foreground_color: "#FF010203" } });
    expect(classOf(same, "chat_menu_icon_color", "colors")).toBe("same");
    const differs = classify({ colors: { chat_menu_icon_color: "#FF010203" } }, { colors: { chat_button_foreground_color: "#FF999999" } });
    expect(classOf(differs, "chat_menu_icon_color", "colors")).toBe("differs");
    expect(differs.roundTrip.android?.ok && differs.roundTrip.ios?.ok).toBe(true);
  });
});

describe("classifyBundleVariants: 이미지", () => {
  const role = "main_background";

  it("catalog 좌표가 같으면 sameAsset: 업로드 id는 variant마다 그대로 두고 값은 base에 올리지 않는다", () => {
    const result = classify(
      { images: { [role]: [{ n: "a1", catalog: { assetId: "asset-1" }, size: 100 }] } },
      { images: { [role]: [{ n: "i9", catalog: { assetId: "asset-1" }, size: 100 }] } },
    );
    expect(classOf(result, role, "remoteUploadRefs")).toBe("sameAsset");
    expect(result.base.remoteUploadRefs[role]).toBeUndefined();
    expect(result.overrides.android.remoteUploadRefs[role]?.[0]?.id).toMatch(/:upload:a1$/);
    expect(result.overrides.ios.remoteUploadRefs[role]?.[0]?.id).toMatch(/:upload:i9$/);
    // 선택 id는 이미지 id를 따라 달라지지만 role 집계는 이미지 분류를 따른다.
    expect(result.entries.find((entry) => entry.bucket === "selections")?.derived).toBe(true);
    expect(result.roles[role]).toBe("sameAsset");
  });

  it("다른 이미지가 정사각이고 크기가 다르면 differs(larger-wins), 크기를 모르면 unresolved-size와 크기 판정 불가에 센다", () => {
    const larger = classify(
      { images: { [role]: [{ n: "a", catalog: { assetId: "A" }, size: 512 }] } },
      { images: { [role]: [{ n: "i", catalog: { assetId: "B" }, size: 1024 }] } },
    );
    expect(larger.entries.find((entry) => entry.bucket === "remoteUploadRefs")).toMatchObject({ class: "differs", detail: "larger-wins" });
    expect(larger.sizeUnknownRoles).toEqual([]);

    const unknown = classify({ images: { [role]: [{ n: "a", catalog: { assetId: "A" } }] } }, { images: { [role]: [{ n: "i", catalog: { assetId: "B" }, size: 100 }] } });
    expect(unknown.entries.find((entry) => entry.bucket === "remoteUploadRefs")).toMatchObject({ class: "unresolved-size", detail: "size-unknown" });
    expect(unknown.sizeUnknownRoles).toEqual([role]);

    const sameSize = classify(
      { images: { [role]: [{ n: "a", catalog: { assetId: "A" }, size: 100 }] } },
      { images: { [role]: [{ n: "i", catalog: { assetId: "B" }, size: 100 }] } },
    );
    expect(sameSize.entries.find((entry) => entry.bucket === "remoteUploadRefs")).toMatchObject({ class: "unresolved-size", detail: "same-size-different-file" });
    expect(sameSize.sizeUnknownRoles).toEqual([]);

    const wide = classify(
      { images: { [role]: [{ n: "a", catalog: { assetId: "A" }, size: { width: 100, height: 50 } }] } },
      { images: { [role]: [{ n: "i", catalog: { assetId: "B" }, size: 100 }] } },
    );
    expect(wide.entries.find((entry) => entry.bucket === "remoteUploadRefs")).toMatchObject({ class: "unresolved-size", detail: "non-square" });
  });

  it("한쪽에만 있는 이미지는 onlyOne으로 그 플랫폼 overrides에 둔다(반대 variant에 값을 만들지 않는다)", () => {
    const result = classify({ images: { [role]: [{ n: "a", catalog: { assetId: "A" } }] } }, {});
    expect(classOf(result, role, "remoteUploadRefs")).toBe("onlyOne");
    expect(result.overrides.android.remoteUploadRefs[role]).toHaveLength(1);
    expect(result.base.remoteUploadRefs[role]).toBeUndefined();
    expect(result.roundTrip.ios?.ok).toBe(true);
  });
});

describe("classifyBundleVariants: 종류 불일치(말풍선 4종·tab_background_image)", () => {
  it("매니페스트에서 종류가 다른 role은 정확히 5개다", () => {
    expect(allCanonicalRoles().filter(isKindMismatchRole).sort()).toEqual(["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2", "tab_background_image"]);
  });

  it.each(["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2", "tab_background_image"] as const)("%s: 양쪽 이미지는 kind-mismatch로 항상 플랫폼별에 둔다", (role) => {
    const result = classify(
      { images: { [role]: [{ n: "a", catalog: { assetId: "SAME" }, size: 100 }] } },
      { images: { [role]: [{ n: "i", catalog: { assetId: "SAME" }, size: 100 }] } },
    );
    expect(classOf(result, role, "remoteUploadRefs")).toBe("kind-mismatch");
    expect(result.roles[role]).toBe("kind-mismatch");
    expect(result.base.remoteUploadRefs[role]).toBeUndefined();
    expect(result.overrides.android.remoteUploadRefs[role]).toBeDefined();
    expect(result.overrides.ios.remoteUploadRefs[role]).toBeDefined();
    expect(result.roundTrip.android?.ok && result.roundTrip.ios?.ok).toBe(true);
  });

  it("말풍선 geometry도 양쪽 값이 다르면 kind-mismatch, 같으면 same", () => {
    const other = { stretch: { x: 3, y: 3 }, contentInsets: { top: 1, right: 1, bottom: 1, left: 1 } };
    expect(classOf(classify({ geometry: { bubble_me_1: squareGeometry } }, { geometry: { bubble_me_1: other } }), "bubble_me_1", "geometry")).toBe("kind-mismatch");
    expect(classOf(classify({ geometry: { bubble_me_1: squareGeometry } }, { geometry: { bubble_me_1: squareGeometry } }), "bubble_me_1", "geometry")).toBe("same");
  });
});

describe("classifyBundleVariants: 한쪽 variant만 있는 bundle", () => {
  it.each(["android", "ios"] as ThemePlatform[])("%s만 있으면 값은 그 플랫폼 overrides(또는 전용 role은 base)에 두고 반대 라운드트립은 없다", (platform) => {
    const spec: RowSpec = { colors: { main_title_color: "#FF0000FF" }, images: { main_background: [{ n: "a", catalog: { assetId: "A" }, size: 10 }] } };
    const result = platform === "android" ? classify(spec) : classify(undefined, spec);
    expect(result.pairing).toBe(`${platform}-only`);
    expect(result.variantIds[platform === "android" ? "ios" : "android"]).toBeUndefined();
    // 편집기가 열 때 채우는 자동 색상 시작 선택(selections)은 한쪽 전용 슬롯이면 platformOnly라 값 버킷만 본다.
    expect(result.entries.filter((entry) => entry.bucket !== "selections").every((entry) => entry.class === "onlyOne")).toBe(true);
    expect(Object.keys(result.roundTrip)).toEqual([platform]);
    expect(result.roundTrip[platform]?.ok).toBe(true);
    expect(result.mergeSimulation).toEqual([]);
    const other: ThemePlatform = platform === "android" ? "ios" : "android";
    expect(composeRoleDraft(result.base, result.overrides[other]).colors).toEqual({});
  });

  it("variant가 하나도 없는 bundle은 pairing none이고 비어 있다", () => {
    const result = classifyBundleVariants({ bundle: bundleOf(), variants: [] });
    expect(result.pairing).toBe("none");
    expect(result.entries).toEqual([]);
  });
});

describe("classifyBundleVariants: 라운드트립", () => {
  const full = (platform: ThemePlatform): RowSpec => ({
    colors: platform === "android" ? { main_title_color: "#FF0000FF", main_header_color: "#FF101010", tab_paragraph_color: "#FFAAAAAA" } : { main_title_color: "#FF0000FF", tab_paragraph_color: "#FFBBBBBB", tab_text_color: "#FF333333" },
    selections: { main_background_color: "base" },
    images: {
      main_background: [{ n: `${platform}-bg`, catalog: { assetId: "BG" }, size: 100 }],
      bubble_me_1: [{ n: `${platform}-b`, catalog: { assetId: `B-${platform}` }, size: 80 }],
      tab_icon_chats: [{ n: `${platform}-t`, storagePath: `system-templates/v-${platform}/revisions/r1/x/${platform}.png` }],
    },
    geometry: { bubble_me_1: squareGeometry },
    markers: platform === "android" ? { bubble_me_1: { top: { start: 3, end: 5 }, left: { start: 2, end: 4 }, right: { start: 2, end: 4 }, bottom: { start: 3, end: 5 } } as never } : undefined,
    insets: platform === "ios" ? { bubble_me_1: { top: 1, right: 2, bottom: 3, left: 4 } as never } : undefined,
    flipX: { bubble_you_1: true },
    designs: { bubble_me_1: { side: "me" } },
  });

  it("project(base + overrides[p], p)는 variant 뷰와 깊은 동치이고 모든 id·storagePath·catalog.assetId가 보존된다", () => {
    const rows = [makeRow("android", full("android")), makeRow("ios", full("ios"))];
    const result = classifyBundleVariants({ bundle: bundleOf(), variants: rows });
    for (const platform of ["android", "ios"] as ThemePlatform[]) {
      const row = rows.find((candidate) => candidate.platform === platform)!;
      // 검증기와 별개로 테스트가 직접 계산한 기대값(carried를 뺀 뷰)과 비교한다.
      const expected = systemVariantToThemeDraft(
        { id: row.id, bundleId: row.bundle_id, title: "", baseTemplateId: "basic", platform, status: "draft", visibility: "private", pricingType: "free", tags: [], createdAt: 0, updatedAt: 0, overrides: { colors: row.colors as never, uploads: {}, candidateSelections: row.candidate_selections as never, bubbleEdits: row.bubble_edits as never, uploadRefs: row.upload_refs as never } },
        {},
      );
      const projected = projectSystemStoreDraft(composeRoleDraft(result.base, result.overrides[platform]), platform, result.ids[platform]!);
      expect(projected.colors).toEqual(expected.colors);
      expect(projected.candidateSelections).toEqual(expected.candidateSelections);
      expect(projected.remoteUploadRefs).toEqual(expected.remoteUploadRefs);
      expect(projected.bubbleGeometry).toEqual(expected.bubbleGeometry);
      expect(projected.bubbleFlipX).toEqual(expected.bubbleFlipX);
      expect(projected.bubbleDesigns).toEqual(expected.bubbleDesigns);
      expect(result.roundTrip[platform]).toEqual({ platform, ok: true, mismatches: [], identityPreserved: true });
    }
    // geometry와 함께 저장된 markers/insets는 진단에만 남고 정본에서는 폐기한다.
    expect(result.carried.android?.derivedBubbleLegacy.bubbleMarkers[slotIdOf("bubble_me_1", "android")]).toBeDefined();
    expect(result.carried.ios?.derivedBubbleLegacy.bubbleInsets[slotIdOf("bubble_me_1", "ios")]).toBeDefined();
  });

  it("geometry 없는 옛 말풍선 값(markers만)은 legacy로 올려 그대로 되돌린다", () => {
    const result = classify(
      { images: { bubble_me_1: [{ n: "a", catalog: { assetId: "A" }, size: 50 }] }, markers: { bubble_me_1: { top: { start: 1, end: 3 } } as never } },
      {},
    );
    expect(result.carried.android?.derivedBubbleLegacy.bubbleMarkers).toEqual({});
    expect(result.overrides.android.bubble.legacy?.bubble_me_1).toBeDefined();
    expect(result.roundTrip.android?.ok).toBe(true);
  });

  it("레거시 슬롯 키는 variant 뷰 정규화를 거친 모양으로 분류하고 정규화가 일어난 variant를 표시한다", () => {
    const result = classifyBundleVariants({
      bundle: bundleOf(),
      variants: [makeRow("android", { raw: { colors: { "android-main-body-color": "#FF445566" } } })],
    });
    expect(result.legacyNormalized).toEqual(["android"]);
    expect(result.base.colors).toEqual({});
    expect(result.overrides.android.colors.tab_paragraph_color).toBe("#FF445566");
    expect(result.roundTrip.android?.ok).toBe(true);
  });

  it("role로 올릴 수 없는 슬롯 값(매니페스트에 없는 슬롯 ID)은 유실하지 않고 carried에 원문으로 보관한다", () => {
    const result = classifyBundleVariants({
      bundle: bundleOf(),
      variants: [makeRow("android", { raw: { colors: { "android-removed-slot": "#FF000000", [slotIdOf("main_title_color", "android")]: "#FF010101" } } })],
    });
    expect(result.carried.android?.unmapped).toEqual([{ bucket: "colors", slotId: "android-removed-slot", value: "#FF000000" }]);
    expect(result.roundTrip.android?.ok).toBe(true);
  });

  it.each(["same-asset", "unknown-size", "selection"])("반대 플랫폼 접두 ID를 보존한다: %s", (scenario) => {
    const iosSlot = slotIdOf("profile_image_1", "ios");
    const androidSlot = slotIdOf("profile_image_1", "android");
    const row = makeRow("android", {
      raw: {
        upload_refs: { [androidSlot]: [{ id: `${iosSlot}:upload:x`, fileName: "x.png", mimeType: "image/png", size: 1, storagePath: "synthetic/path", catalog: { assetId: scenario === "same-asset" ? "shared" : "android" } }] },
        candidate_selections: { [androidSlot]: `${iosSlot}:upload:x` },
      },
    });
    const other = makeRow("ios", { images: { profile_image_1: [{ n: "other", catalog: { assetId: scenario === "same-asset" ? "shared" : "ios" } }] } });
    const result = classifyBundleVariants({ bundle: bundleOf(), variants: [row, other] });
    expect(result.roundTrip.android).toEqual({ platform: "android", ok: true, mismatches: [], identityPreserved: true });
    const ids = JSON.parse(JSON.stringify(result.ids.android));
    const view = projectSystemStoreDraft(composeRoleDraft(result.base, result.overrides.android), "android", ids);
    expect(view.candidateSelections[androidSlot]).toBe(`${iosSlot}:upload:x`);
    expect(view.remoteUploadRefs[androidSlot]?.[0].id).toBe(`${iosSlot}:upload:x`);
  });
});

describe("classifyBundleVariants: ID 충돌 후보·합침 시뮬레이션·입력 이슈", () => {
  it("role 키로 올리면 같은 업로드 id가 되는데 내용이 다른 role을 후보로 센다", () => {
    const result = classify(
      { images: { main_background: [{ n: "7", catalog: { assetId: "A" }, size: 10 }] } },
      { images: { main_background: [{ n: "7", catalog: { assetId: "B" }, size: 20 }] } },
    );
    expect(result.idCollisionRoles).toEqual(["main_background"]);
  });

  it("양쪽 variant가 있으면 PR #82 합침을 플랫폼별로 돌려 conflicts·needsResize를 값 없이 기록한다", () => {
    const result = classify(
      { images: { main_background: [{ n: "a", catalog: { assetId: "A" }, size: 100 }], tab_icon_chats: [{ n: "a2", catalog: { assetId: "A2" } }] } },
      { images: { main_background: [{ n: "i", catalog: { assetId: "B" }, size: 200 }], tab_icon_chats: [{ n: "i2", catalog: { assetId: "B2" } }] } },
    );
    expect(result.mergeSimulation.map((run) => run.active)).toEqual(["android", "ios"]);
    expect(result.mergeSimulation.every((run) => run.needsResize === 1)).toBe(true);
    expect(result.mergeSimulation[0]!.conflicts).toContainEqual({ role: "tab_icon_chats", bucket: "remoteUploadRefs", reason: "unresolved-size" });
    expect(JSON.stringify(result.mergeSimulation)).not.toContain("catalog");
  });

  it("잘못된 platform·중복 variant·깨진 컬럼은 이슈 코드로 남기고 계속 진행한다", () => {
    const good = makeRow("android", { colors: { main_title_color: "#FF000000" } });
    const result = classifyBundleVariants({
      bundle: bundleOf(),
      variants: [
        good,
        { ...makeRow("android", {}), id: "dup" },
        { ...makeRow("ios", {}), id: "bad-platform", platform: "web" },
        { ...makeRow("ios", {}), id: "bad-colors", colors: "oops" },
      ],
    });
    expect(result.issues).toEqual(expect.arrayContaining(["duplicate-variant:android:dup", "invalid-platform:bad-platform", "malformed-column:colors:bad-colors"]));
    expect(result.pairing).toBe("both");
    expect(result.variantIds.android).toBe(good.id);
  });
});

describe("classifyBundleVariants: 입력 불변", () => {
  it("깊게 얼린 행을 받아도 던지지 않고 입력이 그대로다", () => {
    const rows = [
      makeRow("android", { colors: { main_title_color: "#FF0000FF" }, images: { main_background: [{ n: "a", catalog: { assetId: "A" }, size: 10 }], bubble_me_1: [{ n: "b", catalog: { assetId: "B" } }] }, geometry: { bubble_me_1: squareGeometry }, flipX: { bubble_me_1: true } }),
      makeRow("ios", { colors: { main_title_color: "#FF0000FF" }, images: { main_background: [{ n: "i", catalog: { assetId: "I" }, size: 20 }] } }),
    ];
    const bundle = bundleOf();
    const before = JSON.stringify({ rows, bundle });
    deepFreeze(rows);
    deepFreeze(bundle);
    expect(() => classifyBundleVariants({ bundle, variants: rows })).not.toThrow();
    expect(JSON.stringify({ rows, bundle })).toBe(before);
  });

  it("매니페스트 슬롯이 role과 1:1이라 슬롯 ID 규칙을 추정하지 않는다(공통 role의 두 슬롯 ID는 다르다)", () => {
    expect(roleToSlot("main_title_color", "android")!.id).not.toBe(roleToSlot("main_title_color", "ios")!.id);
  });
});
