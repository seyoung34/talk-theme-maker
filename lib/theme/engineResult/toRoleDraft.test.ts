import { describe, expect, it } from "vitest";
import fixture from "@/lib/theme/engineResult/fixtures/fake-provider-result.json";
import { listSlotAssetPaths, parseEngineResultManifest, type EngineResultManifest } from "@/lib/theme/engineResult/manifest";
import { engineResultToRoleDraft } from "@/lib/theme/engineResult/toRoleDraft";
import { engineResultToUserTemplate } from "@/lib/theme/engineResult/toUserTemplate";
import type { ThemeDraft } from "@/lib/theme/project/draft";
import { liftDraftFromPlatform, projectDraftToPlatform } from "@/lib/theme/role/projection";
import { rolesVisibleOn } from "@/lib/theme/role/registry";
import type { ThemePlatform } from "@/lib/theme/types";

// 테스트가 JSON을 일부러 바꾸므로 느슨한 타입을 쓴다.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = Record<string, any>;

const platforms: ThemePlatform[] = ["ios", "android"];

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

function legacyOk(manifest: EngineResultManifest, platform: ThemePlatform) {
  const result = engineResultToUserTemplate(manifest, { platform, files: filesOf(manifest, [platform]) });
  if (!result.ok) throw new Error(result.issues.join("\n"));
  return result;
}

/** File은 구조 비교가 안 되므로 id·이름·크기·종류·출처로 요약한다. */
const summarizeUploads = (uploads: ThemeDraft["uploads"]) =>
  Object.fromEntries(
    Object.entries(uploads).map(([slotId, entries]) => [
      slotId,
      (entries ?? []).map((entry) => ({ id: entry.id, name: entry.file?.name, size: entry.file?.size, type: entry.file?.type, source: entry.source })),
    ]),
  );

describe("engineResultToRoleDraft: 두 플랫폼을 role 정본 하나로", () => {
  const manifest = load();

  for (const active of platforms) {
    describe(`활성 플랫폼 ${active}`, () => {
      const result = roleDraftOk(manifest, active);

      for (const platform of platforms) {
        it(`${platform} 투영 = engineResultToUserTemplate(${platform}) 초안 (색·후보·업로드·말풍선)`, () => {
          const legacy = legacyOk(manifest, platform).draft;
          const { draft: projected, omitted } = projectDraftToPlatform(result.draft, platform);
          expect(projected.colors).toEqual(legacy.colors);
          expect(projected.candidateSelections).toEqual(legacy.candidateSelections);
          expect(summarizeUploads(projected.uploads)).toEqual(summarizeUploads(legacy.uploads));
          expect(projected.remoteUploadRefs).toEqual({});
          expect({ geometry: projected.bubbleGeometry, markers: projected.bubbleMarkers, insets: projected.bubbleInsets, stretch: projected.bubbleStretch, flipX: projected.bubbleFlipX }).toEqual({
            geometry: {},
            markers: {},
            insets: {},
            stretch: {},
            flipX: {},
          });
          expect(projected.bubbleDesigns).toEqual(legacy.bubbleDesigns);
          // 반대 플랫폼에만 있는 role의 값은 이 플랫폼 초안에서 빠지고, 지워지지 않고 보고된다.
          for (const entry of omitted) expect(rolesVisibleOn(platform).has(entry.role)).toBe(false);
        });
      }

      it("플랫폼별로 같은 값은 정본 하나, 다른 값(업로드)만 shadow에 한 번 보관한다", () => {
        const other = active === "ios" ? "android" : "ios";
        expect(result.draft.shadow?.[active]).toBeUndefined();
        const shadow = result.draft.shadow?.[other];
        expect(shadow?.colors).toBeUndefined();
        expect(shadow?.selections).toBeDefined(); // 업로드 후보 ID가 슬롯 ID를 접두로 써서 달라진다
        expect(Object.keys(shadow?.uploads ?? {}).length).toBe(27); // 공통 이미지 role 27개: kit 25 + code-background 2
        // 색은 공통 12개를 한 번만 담고, 한쪽에만 있는 role(Android만 2, iOS만 3)도 그대로 담는다.
        expect(Object.keys(result.draft.colors).length).toBe(12 + 2 + 3);
        expect(result.report.shadowed).toBeGreaterThan(0);
        expect(result.unmapped).toEqual([]);
      });

      it("정본 업로드 값은 활성 플랫폼 자기 값이다", () => {
        const legacy = legacyOk(manifest, active).draft;
        // 정본의 업로드 role = 공통 27 + Android만 1(kit). 반대 플랫폼에만 있는 role 값도 지워지지 않고 정본에 남는다.
        expect(Object.keys(result.draft.uploads).length).toBe(28);
        expect(summarizeUploads(projectDraftToPlatform(result.draft, active).draft.uploads)).toEqual(summarizeUploads(legacy.uploads));
      });
    });
  }

  it("플랫폼별 보고가 단일 플랫폼 어댑터의 report와 같다", () => {
    const result = roleDraftOk(manifest, "ios");
    for (const platform of platforms) expect(result.report.byPlatform[platform]).toEqual(legacyOk(manifest, platform).report);
  });

  it("활성 플랫폼이 바뀌어도 두 플랫폼 투영은 같다(정본 소유만 바뀐다)", () => {
    const a = roleDraftOk(manifest, "ios");
    const b = roleDraftOk(manifest, "android");
    for (const platform of platforms) {
      const left = projectDraftToPlatform(a.draft, platform).draft;
      const right = projectDraftToPlatform(b.draft, platform).draft;
      expect(left.colors).toEqual(right.colors);
      expect(left.candidateSelections).toEqual(right.candidateSelections);
      expect(summarizeUploads(left.uploads)).toEqual(summarizeUploads(right.uploads));
    }
    expect(a.name).toBe(b.name);
  });

  it("플랫폼 전환 왕복에서 양쪽 값과 숨겨진 role이 보존된다", () => {
    const { draft } = roleDraftOk(manifest, "android");
    const androidBefore = projectDraftToPlatform(draft, "android").draft;
    const iosBefore = projectDraftToPlatform(draft, "ios").draft;
    // iOS에서 색 하나를 바꾸고 다시 올린다 → Android 값은 그대로, 바꾼 값은 iOS에만 있다.
    const edited: ThemeDraft = { ...iosBefore, colors: { ...iosBefore.colors, "ios-main-background-color": "#FF010203" } };
    const afterIos = liftDraftFromPlatform(edited, "ios", draft).draft;
    const androidAfter = projectDraftToPlatform(afterIos, "android").draft;
    expect(androidAfter.colors).toEqual(androidBefore.colors); // 공통 role인데 반대 플랫폼 색은 건드리지 않는다
    expect(summarizeUploads(androidAfter.uploads)).toEqual(summarizeUploads(androidBefore.uploads));
    expect(projectDraftToPlatform(afterIos, "ios").draft.colors["ios-main-background-color"]).toBe("#FF010203");
    // 숨겨진(Android만) role 값은 iOS 편집을 거쳐도 보존된다.
    const androidOnly = [...rolesVisibleOn("android")].filter((role) => !rolesVisibleOn("ios").has(role));
    expect(androidOnly.length).toBeGreaterThan(0);
    expect(draft.colors.main_header_color).toBeDefined();
    expect(afterIos.colors.main_header_color).toBe(draft.colors.main_header_color);
    // 반대 방향으로 한 번 더 돌아와도 iOS 편집과 처음 iOS 업로드가 그대로다.
    const back = liftDraftFromPlatform(androidAfter, "android", afterIos).draft;
    expect(projectDraftToPlatform(back, "ios").draft.colors["ios-main-background-color"]).toBe("#FF010203");
    expect(summarizeUploads(projectDraftToPlatform(back, "ios").draft.uploads)).toEqual(summarizeUploads(iosBefore.uploads));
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

describe("규칙: 별칭 충돌 · 한쪽에만 있는 role · missing · app-default", () => {
  const colorSlot = (value: Loose, platform: ThemePlatform, role: string, hex: string, alpha?: number) => {
    const index = value.slots[platform].findIndex((slot: { role: string }) => slot.role === role);
    const slot = value.slots[platform][index];
    value.slots[platform][index] = {
      slotId: slot.slotId, role: slot.role, section: slot.section, group: slot.group, platform, label: slot.label,
      status: "color", kind: "color", key: `${role} › color`, hex, ...(alpha === undefined ? {} : { alpha }),
    };
  };

  it("확정 별칭 P1: 두 플랫폼 색이 다르면 활성 값이 키 하나를 대표하고 반대 값은 shadow에 한 번 남는다", () => {
    const conflict = load((value) => {
      colorSlot(value, "android", "chat_menu_icon_color", "#112233");
      colorSlot(value, "ios", "chat_button_foreground_color", "#445566");
    });
    const active = roleDraftOk(conflict, "ios");
    expect(active.draft.colors.chat_menu_icon_color).toBe("#445566");
    expect(active.draft.shadow?.android?.colors?.chat_menu_icon_color).toBe("#112233");
    expect(active.draft.colors).not.toHaveProperty("chat_button_foreground_color");
    for (const platform of platforms) expect(projectDraftToPlatform(active.draft, platform).draft.colors).toEqual(legacyOk(conflict, platform).draft.colors);
    // 활성 플랫폼이 바뀌면 정본이 바뀌지만 투영은 같다.
    const flipped = roleDraftOk(conflict, "android");
    expect(flipped.draft.colors.chat_menu_icon_color).toBe("#112233");
    expect(flipped.draft.shadow?.ios?.colors?.chat_menu_icon_color).toBe("#445566");
    for (const platform of platforms) expect(projectDraftToPlatform(flipped.draft, platform).draft.colors).toEqual(legacyOk(conflict, platform).draft.colors);
  });

  it("확정 별칭 P1: 두 플랫폼 색이 같으면 shadow 없이 키 하나", () => {
    const same = load((value) => {
      colorSlot(value, "android", "chat_menu_icon_color", "#112233", 0.5);
      colorSlot(value, "ios", "chat_button_foreground_color", "#112233", 0.5);
    });
    const { draft } = roleDraftOk(same, "android");
    expect(draft.colors.chat_menu_icon_color).toBe("#80112233");
    expect(draft.shadow?.ios?.colors).toBeUndefined();
    for (const platform of platforms) expect(projectDraftToPlatform(draft, platform).draft.colors).toEqual(legacyOk(same, platform).draft.colors);
  });

  it("제안(proposed) 별칭 P2는 합치지 않는다(항등)", () => {
    const split = load((value) => {
      colorSlot(value, "android", "chat_input_text_color", "#111111");
      colorSlot(value, "ios", "chat_button_text_color", "#222222");
    });
    const { draft } = roleDraftOk(split, "ios");
    expect(draft.colors.chat_input_text_color).toBe("#111111");
    expect(draft.colors.chat_button_text_color).toBe("#222222");
    expect(draft.shadow?.android?.colors).toBeUndefined();
  });

  it("한쪽에만 있는 role은 그대로 담고, 반대 플랫폼 투영에서는 빠진 채 보고된다", () => {
    const { draft } = roleDraftOk(load(), "ios");
    expect(draft.colors.main_header_color).toBeDefined(); // Android만
    expect(draft.colors.tab_text_color).toBeDefined(); // iOS만
    const ios = projectDraftToPlatform(draft, "ios");
    expect(ios.omitted.map((entry) => entry.role)).toContain("main_header_color");
    expect(ios.draft.colors["android-main-header-color"]).toBeUndefined();
  });

  it("missing: 보고서에 남기고, 그 플랫폼에는 값이 없으며 에셋 있는 반대 플랫폼 값이 새지 않는다", () => {
    const withMissing = load((value) => {
      const index = value.slots.android.findIndex((slot: { status: string }) => slot.status === "kit");
      const slot = value.slots.android[index];
      value.slots.android[index] = { slotId: slot.slotId, role: slot.role, section: slot.section, group: slot.group, platform: "android", label: slot.label, status: "missing", kind: slot.kind, reason: "file not found" };
    });
    const missing = withMissing.slots.android.find((slot) => slot.status === "missing")!;
    for (const active of platforms) {
      const result = roleDraftOk(withMissing, active);
      expect(result.report.missing).toEqual([{ platform: "android", slotId: missing.slotId, role: missing.role, reason: "file not found" }]);
      for (const platform of platforms) {
        const projected = projectDraftToPlatform(result.draft, platform).draft;
        const legacy = legacyOk(withMissing, platform).draft;
        expect(summarizeUploads(projected.uploads)).toEqual(summarizeUploads(legacy.uploads));
        expect(projected.candidateSelections).toEqual(legacy.candidateSelections);
      }
      expect(projectDraftToPlatform(result.draft, "android").draft.uploads[missing.slotId]).toBeUndefined();
    }
  });

  it("app-default: 값을 만들지 않고 기본 후보 선택만 남는다", () => {
    const { draft } = roleDraftOk(load(), "ios");
    expect(draft.uploads.tab_background_image).toBeUndefined(); // Android만 있고 app-default
    expect(draft.colors.chat_menu_icon_color).toBeUndefined();
    expect(draft.selections.chat_menu_icon_color).toBe("chat_menu_icon_color:base");
    // 새 프로젝트의 시작 선택 그대로(이 슬롯의 시작 선택은 "없음").
    expect(draft.selections.tab_background_image).toBe(legacyOk(load(), "android").draft.candidateSelections["android-tab-background-image"]);
  });
});
