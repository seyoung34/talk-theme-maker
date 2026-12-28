import { describe, expect, it } from "vitest";
import fixture from "@/lib/theme/engineResult/fixtures/fake-provider-result.json";
import { listSlotAssetPaths, parseEngineResultManifest, type EngineResultManifest } from "@/lib/theme/engineResult/manifest";
import { engineResultToRoleDraft } from "@/lib/theme/engineResult/toRoleDraft";
import { importEnginePlatform } from "@/lib/theme/engineResult/importPlatform";
import type { ThemeDraft } from "@/lib/theme/project/draft";
import { liftDraftFromPlatform, projectDraftToPlatform } from "@/lib/theme/role/projection";
import { rolesVisibleOn } from "@/lib/theme/role/registry";
import type { ThemePlatform } from "@/lib/theme/types";

// 테스트가 JSON을 일부러 바꾸므로 느슨한 타입을 쓴다.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = Record<string, any>;

const platforms: ThemePlatform[] = ["ios", "android"];
/** 픽스처에서 내용(sha256)이 달라 큰 쪽이 정본이 되는 정사각 role 둘. */
const resizeRoles = ["profile_image_1", "theme_icon"];

function load(mutate?: (value: Loose) => void): EngineResultManifest {
  const value = structuredClone(fixture) as unknown as Loose;
  mutate?.(value);
  const result = parseEngineResultManifest(value);
  if (!result.ok) throw new Error(result.issues.join("\n"));
  return result.manifest;
}

/** 매니페스트가 말하는 크기와 같은 크기의 바이트. 기본은 두 플랫폼 경로의 합집합. */
function filesOf(manifest: EngineResultManifest, only: ThemePlatform[] = platforms) {
  const sizes = new Map(manifest.assets.map((asset) => [asset.path, asset.bytes]));
  return new Map(only.flatMap((platform) => listSlotAssetPaths(manifest, platform)).map((path) => [path, new Blob([new Uint8Array(sizes.get(path) ?? 0)])]));
}

function roleDraftOk(manifest: EngineResultManifest, activePlatform: ThemePlatform) {
  const result = engineResultToRoleDraft(manifest, filesOf(manifest), { activePlatform });
  if (!result.ok) throw new Error(result.issues.join("\n"));
  return result;
}

function platformImport(manifest: EngineResultManifest, platform: ThemePlatform) {
  const result = importEnginePlatform(manifest, platform, filesOf(manifest, [platform]));
  if (result.issues.length) throw new Error(result.issues.join("\n"));
  return { report: result.report, draft: { ...result, bubbleDesigns: {} } };
}

/**
 * 픽스처는 iOS 섹션 제목 슬롯이 생기기 전의 결과라 iOS에 그 값이 없다.
 * 정본으로 합칠 때는 Android 색을 이어받으므로, 단일 플랫폼 어댑터의 색에 그 하나를 더한 것이 기대값이다.
 */
function expectedColors(manifest: EngineResultManifest, platform: ThemePlatform) {
  const colors = platformImport(manifest, platform).draft.colors;
  if (platform === "android") return colors;
  return { ...colors, "ios-main-section-title-color": platformImport(manifest, "android").draft.colors["android-main-section-title-color"] };
}

/** File은 구조 비교가 안 되므로 id·이름·크기·종류·출처로 요약한다. */
const summarize = (uploads: ThemeDraft["uploads"]) =>
  Object.fromEntries(
    Object.entries(uploads).map(([slotId, entries]) => [
      slotId,
      (entries ?? []).map((entry) => ({ id: entry.id, name: entry.file?.name, size: entry.file?.size, type: entry.file?.type, source: entry.source })),
    ]),
  );

/** 업로드 ID는 role 접두라(`<role>:upload:…`) 어느 플랫폼 슬롯의 항목인지 ID로는 알 수 없다. 원본 파일 이름으로 가린다. */
const ownerPlatform = (manifest: EngineResultManifest, role: string, entry: { file?: File } | undefined) =>
  platforms.filter((platform) => manifest.slots[platform].some((slot) => slot.role === role && "fileName" in slot && slot.fileName === entry?.file?.name));

const roleOf = (manifest: EngineResultManifest, platform: ThemePlatform) => new Map(manifest.slots[platform].map((slot) => [slot.slotId, slot.role]));

describe("engineResultToRoleDraft: 두 플랫폼을 role 정본 하나로 (같은 에셋은 role당 하나)", () => {
  const manifest = load();

  for (const active of platforms) {
    describe(`활성 플랫폼 ${active}`, () => {
      const result = roleDraftOk(manifest, active);

      // @good-test 2026-11-29 로컬: lib/theme/engineResult/toRoleDraft.ts의 실수를 잡아냈다.
      it("같은 에셋(sha256+바이트)은 role당 업로드 하나, 큰 정사각이 정본, 서로 다른 값 보고는 비어 있다", () => {
        const slotsByRole = new Map(manifest.slots[active].map((slot) => [slot.role, slot]));
        const other = platforms.find((platform) => platform !== active)!;
        const otherByRole = new Map(manifest.slots[other].map((slot) => [slot.role, slot]));
        const commonImageRoles = [...slotsByRole.keys()].filter((role) => "assetPath" in slotsByRole.get(role)! && otherByRole.has(role) && "assetPath" in otherByRole.get(role)!);
        expect(commonImageRoles.length).toBe(27); // 공통 이미지 role: kit 25 + code-background 2
        // 정본에는 role당 업로드가 하나. 합계 = 공통 27 + Android만 1(kit).
        expect(Object.keys(result.draft.uploads).length).toBe(28);
        for (const role of commonImageRoles) expect(result.draft.uploads[role as keyof typeof result.draft.uploads]).toHaveLength(1);
        expect(result.report.needsResize.map((entry) => entry.role).sort()).toEqual(resizeRoles);
        expect(result.report.conflicts).toEqual([]);
        expect(result.report.shared).toEqual([]);
        // Shared role recipes no longer create platform-dependent selection conflicts.
        expect(result.report.mergeConflicts).toEqual([]);
        expect(result.report.shadowedColors).toBe(0);
        expect(result.draft.shadow).toBeUndefined();
        expect(result.unmapped).toEqual([]);
      });

      // @good-test 2026-11-29 로컬: lib/theme/role/persistence.ts의 실수를 잡아냈다.
      it("정사각 role은 큰 쪽(iOS 162·240)이 정본이고 줄여야 할 플랫폼 크기를 알린다", () => {
        expect(result.report.needsResize).toEqual(
          expect.arrayContaining([
            { role: "theme_icon", canonical: { platform: "ios", width: 162, height: 162 }, target: { platform: "android", width: 144, height: 144 } },
            { role: "profile_image_1", canonical: { platform: "ios", width: 240, height: 240 }, target: { platform: "android", width: 220, height: 220 } },
          ]),
        );
        expect(result.draft.uploads.theme_icon?.[0]?.id.startsWith("theme_icon:upload:")).toBe(true); // 업로드 ID는 role 접두
        expect(ownerPlatform(manifest, "theme_icon", result.draft.uploads.theme_icon?.[0])).toEqual(["ios"]); // 큰 쪽(iOS) 항목
      });

      for (const platform of platforms) {
        describe(`${platform} 투영 vs platform import(${platform})`, () => {
          const legacy = platformImport(manifest, platform).draft;
          const { draft: projected, omitted } = projectDraftToPlatform(result.draft, platform);
          const roles = roleOf(manifest, platform);
          const uploadSlotIds = Object.keys(legacy.uploads);

          it("색·remote 참조·말풍선 편집·designs는 동일", () => {
            expect(projected.colors).toEqual(expectedColors(manifest, platform));
            expect(projected.remoteUploadRefs).toEqual({});
            expect({ geometry: projected.bubbleGeometry, markers: projected.bubbleMarkers, insets: projected.bubbleInsets, stretch: projected.bubbleStretch, flipX: projected.bubbleFlipX }).toEqual({ geometry: {}, markers: {}, insets: {}, stretch: {}, flipX: {} });
            expect(projected.bubbleDesigns).toEqual(legacy.bubbleDesigns);
            for (const entry of omitted) expect(rolesVisibleOn(platform).has(entry.role)).toBe(false); // 반대 플랫폼에만 있는 role은 지워지지 않고 보고된다
          });

          it("업로드는 같은 슬롯에 같은 내용(바이트 수)으로 들어간다. 다른 것은 큰 쪽을 정본으로 한 두 role의 크기와 id·파일명뿐", () => {
            expect(Object.keys(projected.uploads).sort()).toEqual(uploadSlotIds.sort());
            const diffs: Record<string, string[]> = {};
            for (const slotId of uploadSlotIds) {
              const a = summarize({ [slotId]: legacy.uploads[slotId] })[slotId]![0]!;
              const b = summarize({ [slotId]: projected.uploads[slotId] })[slotId]![0]!;
              const what = (["id", "name", "size"] as const).filter((field) => a[field] !== b[field]);
              if (what.length) diffs[roles.get(slotId) ?? slotId] = what;
              if (!resizeRoles.includes(roles.get(slotId) ?? "")) expect(b.size).toBe(a.size);
              expect(b.type).toBe(a.type);
              expect(b.source).toBe(a.source);
            }
            // 정본을 가진 플랫폼(활성)은 id·파일명까지 같고, 반대 플랫폼은 정본의 id·파일명을 그대로 받는다.
            const differing = Object.keys(diffs).sort();
            if (platform === active) expect(differing).toEqual(Object.entries(diffs).filter(([role]) => resizeRoles.includes(role) && platform !== "ios").map(([role]) => role).sort());
            // 반대 플랫폼: 공통 이미지 role 전부 정본의 id·파일명을 받는다(큰 정사각 둘은 크기도 다르다). 단 iOS가 반대 플랫폼이면
            // 큰 정사각 둘의 정본이 iOS 항목이라 이 둘은 legacy와 같다. 한쪽에만 있는 kit은 해당 없음.
            else expect(differing.length).toBe(platform === "ios" ? 25 : 27);
          });

          it("후보 선택은 업로드 role만 정본 업로드 id를 가리키고 나머지는 동일", () => {
            const differing = Object.keys(legacy.candidateSelections).filter((slotId) => legacy.candidateSelections[slotId] !== projected.candidateSelections[slotId]);
            // Only uploaded image selections differ; shared color selections are identical.
            for (const slotId of differing) expect(projected.uploads[slotId]).toBeDefined();
            for (const slotId of differing) if (projected.uploads[slotId]) expect(projected.candidateSelections[slotId]).toBe(projected.uploads[slotId]![0]!.id);
            // 선택은 항상 자기 슬롯의 업로드 항목을 가리킨다(미리보기·내보내기가 같은 읽기 경로로 읽는다).
            for (const slotId of Object.keys(projected.uploads)) expect(projected.candidateSelections[slotId]).toBe(projected.uploads[slotId]![0]!.id);
            // 값이 undefined인 키(iOS `*_selected` 말풍선 시작 선택)는 정본에 없고 투영에도 없다.
            const defined = (map: Record<string, unknown>) => Object.keys(map).filter((key) => map[key] !== undefined).sort();
            expect(defined(projected.candidateSelections)).toEqual(defined(legacy.candidateSelections));
          });
        });
      }
    });
  }

  it("플랫폼별 보고가 단일 플랫폼 어댑터의 report와 같다", () => {
    const result = roleDraftOk(manifest, "ios");
    for (const platform of platforms) expect(result.report.byPlatform[platform]).toEqual(platformImport(manifest, platform).report);
  });

  // @good-test 2026-11-29 로컬: lib/theme/role/persistence.ts의 실수를 잡아냈다.
  it("활성 플랫폼이 바뀌어도 정본 값이 같다(같은 에셋은 활성 항목, 큰 정사각은 항상 iOS)", () => {
    const ios = roleDraftOk(manifest, "ios").draft;
    const android = roleDraftOk(manifest, "android").draft;
    expect(android.colors).toEqual(ios.colors);
    expect(Object.keys(android.uploads).sort()).toEqual(Object.keys(ios.uploads).sort());
    for (const role of resizeRoles) expect(summarize({ r: android.uploads[role as "theme_icon"] })).toEqual(summarize({ r: ios.uploads[role as "theme_icon"] }));
    // 크기가 같은 role은 활성 플랫폼 슬롯의 항목이 정본이다.
    expect(ownerPlatform(manifest, "tab_icon_friends", ios.uploads.tab_icon_friends?.[0])).toEqual(["ios"]);
    expect(ownerPlatform(manifest, "tab_icon_friends", android.uploads.tab_icon_friends?.[0])).toEqual(["android"]);
    expect(ios.uploads.tab_icon_friends?.[0]?.id.startsWith("tab_icon_friends:upload:")).toBe(true);
  });

  it("플랫폼 전환 왕복에서 양쪽 값과 숨겨진 role이 보존된다", () => {
    const { draft } = roleDraftOk(manifest, "android");
    const androidBefore = projectDraftToPlatform(draft, "android").draft;
    const iosBefore = projectDraftToPlatform(draft, "ios").draft;
    // iOS에서 색 하나를 바꾸고 다시 올린다.
    const edited: ThemeDraft = { ...iosBefore, colors: { ...iosBefore.colors, "ios-main-background-color": "#FF010203" } };
    const afterIos = liftDraftFromPlatform(edited, "ios", draft).draft;
    expect(projectDraftToPlatform(afterIos, "ios").draft.colors["ios-main-background-color"]).toBe("#FF010203");
    // 업로드는 role당 하나라 어느 플랫폼에서 올려도 값이 같다.
    expect(summarize(projectDraftToPlatform(afterIos, "android").draft.uploads)).toEqual(summarize(androidBefore.uploads));
    expect(summarize(projectDraftToPlatform(afterIos, "ios").draft.uploads)).toEqual(summarize(iosBefore.uploads));
    // 숨겨진(Android만) role 값은 iOS 편집을 거쳐도 보존된다.
    expect([...rolesVisibleOn("android")].filter((role) => !rolesVisibleOn("ios").has(role)).length).toBeGreaterThan(0);
    expect(draft.colors.main_header_color).toBeDefined();
    expect(afterIos.colors.main_header_color).toBe(draft.colors.main_header_color);
    expect(summarize(afterIos.uploads as ThemeDraft["uploads"])).toEqual(summarize(draft.uploads as ThemeDraft["uploads"])); // Android만 있는 kit 업로드 포함
  });

  it("다른 플랫폼 파일이 없으면 실패하고 입력을 바꾸지 않는다", () => {
    const frozen = JSON.stringify(manifest);
    const result = engineResultToRoleDraft(manifest, filesOf(manifest, ["ios"]), { activePlatform: "ios" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issues.join("\n")).toContain("android");
    expect(JSON.stringify(manifest)).toBe(frozen);
  });

  it("결정적이다: 같은 입력이면 같은 정본", () => {
    const a = roleDraftOk(manifest, "ios").draft;
    const b = roleDraftOk(manifest, "ios").draft;
    expect(Object.keys(b.uploads)).toEqual(Object.keys(a.uploads));
    expect(b.colors).toEqual(a.colors);
    expect(b.selections).toEqual(a.selections);
  });
});

describe("규칙: 같은 에셋 판정 · 크기 · 충돌 · 한쪽 에셋 · 별칭 색 충돌", () => {
  const colorSlot = (value: Loose, platform: ThemePlatform, role: string, hex: string, alpha?: number) => {
    const index = value.slots[platform].findIndex((slot: { role: string }) => slot.role === role);
    const slot = value.slots[platform][index];
    value.slots[platform][index] = {
      slotId: slot.slotId, role: slot.role, section: slot.section, group: slot.group, platform, label: slot.label,
      status: "color", kind: "color", key: `${role} › color`, hex, ...(alpha === undefined ? {} : { alpha }),
    };
  };
  const assetOf = (value: Loose, platform: ThemePlatform, role: string) => {
    const slot = value.slots[platform].find((item: { role: string }) => item.role === role);
    return { slot, asset: value.assets.find((item: { path: string }) => item.path === slot.assetPath) };
  };

  // @good-test 2026-11-29 로컬: lib/theme/engineResult/toRoleDraft.ts의 실수를 잡아냈다.
  it("경로·파일명이 달라도 sha256과 바이트 수가 같으면 같은 에셋이다(role당 하나)", () => {
    const { draft } = roleDraftOk(load(), "ios");
    expect(draft.uploads.tab_icon_friends).toHaveLength(1);
    // 판정은 경로가 아니라 sha256: 한 글자만 바꾸면 같은 크기에서도 충돌로 보고된다.
    const changed = load((value) => { assetOf(value, "android", "tab_icon_chats").asset.sha256 = "0".repeat(64); });
    const result = roleDraftOk(changed, "ios");
    expect(result.report.conflicts.map((entry) => entry.role)).toEqual(["tab_icon_chats"]);
  });

  // @good-test 2026-11-29 로컬: lib/theme/engineResult/toRoleDraft.ts의 실수를 잡아냈다.
  it("바이트 수만 달라도 같은 에셋이 아니다", () => {
    const changed = load((value) => {
      const { asset } = assetOf(value, "android", "tab_icon_chats");
      asset.bytes += 1;
    });
    const result = engineResultToRoleDraft(changed, filesOf(changed), { activePlatform: "ios" });
    expect(result.ok && result.report.conflicts.map((entry) => entry.role)).toEqual(["tab_icon_chats"]);
  });

  // @good-test 2026-11-29 로컬: lib/theme/role/persistence.ts의 실수를 잡아냈다.
  it("크기가 달라도 정사각이 아니면 큰 쪽 규칙을 쓰지 않고 활성 값 + 충돌 보고(조용한 폐기 금지)", () => {
    const changed = load((value) => {
      const a = assetOf(value, "android", "tab_icon_chats");
      a.asset.sha256 = "1".repeat(64); a.asset.width = 100; a.asset.height = 50; a.slot.size = { width: 100, height: 50 };
    });
    for (const active of platforms) {
      const result = roleDraftOk(changed, active);
      expect(result.report.needsResize.map((entry) => entry.role)).not.toContain("tab_icon_chats");
      expect(result.report.conflicts).toEqual([expect.objectContaining({ role: "tab_icon_chats", active: expect.objectContaining({ platform: active }) })]);
      expect(ownerPlatform(changed, "tab_icon_chats", result.draft.uploads.tab_icon_chats?.[0])).toEqual([active]);
    }
  });

  // @good-test 2026-11-29 로컬: lib/theme/role/persistence.ts의 실수를 잡아냈다.
  it("정사각이고 크기만 다르면 활성 플랫폼과 상관없이 큰 쪽이 정본이다(Android가 클 때도)", () => {
    const flipped = load((value) => {
      const a = assetOf(value, "android", "tab_icon_chats");
      a.asset.sha256 = "2".repeat(64); a.asset.width = 300; a.asset.height = 300; a.slot.size = { width: 300, height: 300 };
    });
    for (const active of platforms) {
      const result = roleDraftOk(flipped, active);
      expect(ownerPlatform(flipped, "tab_icon_chats", result.draft.uploads.tab_icon_chats?.[0])).toEqual(["android"]);
      expect(result.report.needsResize).toContainEqual(expect.objectContaining({ role: "tab_icon_chats", canonical: expect.objectContaining({ platform: "android", width: 300 }), target: expect.objectContaining({ platform: "ios" }) }));
    }
  });

  it("확정 별칭 P1: 두 플랫폼 색이 다르면 활성 값이 키 하나를 대표하고 반대 값은 shadow에 한 번 남는다", () => {
    const conflict = load((value) => {
      colorSlot(value, "android", "chat_menu_icon_color", "#112233");
      colorSlot(value, "ios", "chat_button_foreground_color", "#445566");
    });
    const active = roleDraftOk(conflict, "ios");
    expect(active.draft.colors.chat_menu_icon_color).toBe("#445566");
    expect(active.draft.shadow?.chat_menu_icon_color).toEqual({ role: "chat_menu_icon_color", value: "#112233" }); // 반대(Android) role 이름과 값
    expect(active.draft.colors).not.toHaveProperty("chat_button_foreground_color");
    expect(active.report.shadowedColors).toBe(1);
    const flipped = roleDraftOk(conflict, "android");
    expect(flipped.draft.colors.chat_menu_icon_color).toBe("#112233");
    expect(flipped.draft.shadow?.chat_menu_icon_color).toEqual({ role: "chat_button_foreground_color", value: "#445566" });
  });

  it("확정 별칭 P1: 두 플랫폼 색이 같으면 shadow 없이 키 하나, 투영은 각자 슬롯에 같은 색", () => {
    const same = load((value) => {
      colorSlot(value, "android", "chat_menu_icon_color", "#112233", 0.5);
      colorSlot(value, "ios", "chat_button_foreground_color", "#112233", 0.5);
    });
    const { draft } = roleDraftOk(same, "android");
    expect(draft.colors.chat_menu_icon_color).toBe("#80112233");
    expect(draft.shadow).toBeUndefined();
    for (const platform of platforms) expect(projectDraftToPlatform(draft, platform).draft.colors).toEqual(expectedColors(same, platform));
  });

  it("제안(proposed) 별칭 P2는 합치지 않는다(항등)", () => {
    const split = load((value) => {
      colorSlot(value, "android", "chat_input_text_color", "#111111");
      colorSlot(value, "ios", "chat_button_text_color", "#222222");
    });
    const { draft } = roleDraftOk(split, "ios");
    expect(draft.colors.chat_input_text_color).toBe("#111111");
    expect(draft.colors.chat_button_text_color).toBe("#222222");
    expect(draft.shadow).toBeUndefined();
  });

  it("한쪽에만 있는 role은 그대로 담고, 반대 플랫폼 투영에서는 빠진 채 보고된다", () => {
    const { draft } = roleDraftOk(load(), "ios");
    expect(draft.colors.main_header_color).toBeDefined(); // Android만
    expect(draft.colors.tab_text_color).toBeDefined(); // iOS만
    const ios = projectDraftToPlatform(draft, "ios");
    expect(ios.omitted.map((entry) => entry.role)).toContain("main_header_color");
    expect(ios.draft.colors["android-main-header-color"]).toBeUndefined();
  });

  // @good-test 2026-11-29 로컬: lib/theme/role/persistence.ts의 실수를 잡아냈다.
  it("missing: 보고서에 남기고, 반대 플랫폼에 에셋이 있으면 그 role은 그 에셋을 함께 쓴다(shared 보고)", () => {
    const withMissing = load((value) => {
      const index = value.slots.android.findIndex((slot: { role: string }) => slot.role === "tab_icon_chats");
      const slot = value.slots.android[index];
      value.slots.android[index] = { slotId: slot.slotId, role: slot.role, section: slot.section, group: slot.group, platform: "android", label: slot.label, status: "missing", kind: slot.kind, reason: "file not found" };
    });
    const missing = withMissing.slots.android.find((slot) => slot.status === "missing")!;
    for (const active of platforms) {
      const result = roleDraftOk(withMissing, active);
      expect(result.report.missing).toEqual([{ platform: "android", slotId: missing.slotId, role: "tab_icon_chats", reason: "file not found" }]);
      expect(result.report.shared).toEqual([{ role: "tab_icon_chats", from: "ios", to: "android" }]);
      // 두 플랫폼 투영이 같은 업로드(iOS 에셋)를 쓴다.
      const android = projectDraftToPlatform(result.draft, "android").draft;
      const ios = projectDraftToPlatform(result.draft, "ios").draft;
      // 같은 업로드(role 접두 ID)라 슬롯 ID 접두만 다르고 나머지는 같다.
      expect(android.uploads[missing.slotId]?.[0]?.id.replace(/^[^:]+/, "")).toBe(ios.uploads["ios-tab-chats"]?.[0]?.id.replace(/^[^:]+/, ""));
      expect(android.uploads[missing.slotId]?.[0]?.file).toBe(ios.uploads["ios-tab-chats"]?.[0]?.file);
      expect(android.candidateSelections[missing.slotId]).toBe(android.uploads[missing.slotId]![0]!.id);
    }
  });

  it("app-default: 값을 만들지 않고 기본 후보 선택만 남는다", () => {
    const { draft } = roleDraftOk(load(), "ios");
    expect(draft.uploads.tab_background_image).toBeUndefined(); // Android만 있고 app-default
    expect(draft.colors.chat_menu_icon_color).toBeUndefined();
    expect(draft.selections.chat_menu_icon_color).toBe("chat_menu_icon_color:base");
    // 새 프로젝트의 시작 선택 그대로(이 슬롯의 시작 선택은 "없음").
    expect(draft.selections.tab_background_image).toBe(platformImport(load(), "android").draft.candidateSelections["android-tab-background-image"]);
  });
});
