// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { createEditorSignature, createRoleDraftSignature } from "@/components/project/draftSignature";
import { bubbleGeometryToLegacyEdit, centeredBubbleGeometry, resolveBubbleGeometry } from "@/lib/theme/bubbleGeometry";
import { resolveAndroidNinePatchMarkers } from "@/lib/theme/android/export";
import { getIosCssValues } from "@/lib/theme/ios/export";
import { createInitialThemeDraft, type ThemeDraft } from "@/lib/theme/project/draft";
import { applyDraftCommand, type DraftCommandContext } from "@/lib/theme/project/draftCommands";
import type { BubbleEditState } from "@/lib/theme/project/state";
import { liftDraftFromPlatform } from "@/lib/theme/role/projection";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import type { BubbleGeometry, Markers, StretchPoint, Insets, ThemePlatform } from "@/lib/theme/types";

/**
 * W6 골든: 말풍선 편집을 "레거시 3종 + geometry 동시 쓰기"(W6 이전)로 남긴 초안과
 * "geometry 단일 쓰기"(W6)로 남긴 초안이, Android 나인패치 marker와 iOS cap-inset 입력에서 같은 값을 내는지 본다.
 * 두 플랫폼 모두 geometry가 있으면 레거시 값을 읽지 않기 때문에 같아야 한다(`resolveBubbleGeometry`가 geometry 우선).
 *
 * 말풍선 픽셀 자체는 happy-dom에 2D 캔버스가 없어 다루지 않는다. 나인패치 marker와 iOS CSS 값이 픽셀을 정한다.
 */

const templateId = "basic" as const;
const template = getThemeTemplate(templateId);

/** 대표 말풍선 4종. 크기가 서로 달라야 반전·marker 변환이 폭/높이를 잘못 섞는 회귀를 잡는다. */
const bubbles = [
  { role: "bubble_me_1", width: 120, height: 87 },
  { role: "bubble_me_2", width: 96, height: 72 },
  { role: "bubble_you_1", width: 133, height: 91 },
  { role: "bubble_you_2", width: 101, height: 64 },
] as const;

const editedGeometry = (width: number, height: number): BubbleGeometry => ({
  stretch: { x: Math.round(width * 0.4), y: Math.round(height * 0.55) },
  contentInsets: { top: 7, right: 11, bottom: 9, left: 13 },
});

function contextFor(platform: ThemePlatform): DraftCommandContext {
  return { slots: getThemeSlots(platform), templateId, template, platform, now: 1_700_000_000_000 };
}

function slotFor(platform: ThemePlatform, role: string) {
  const slot = getThemeSlots(platform).find((item) => item.role === role);
  if (!slot) throw new Error(`slot not found: ${platform}/${role}`);
  return slot;
}

/** W6 이전 편집기 적용 경로의 결과: 마커→인셋→스트레치(각각 geometry를 지움)→geometry 순서로 쓴 초안. */
function legacyCombinedWrite(draft: ThemeDraft, slotId: string, geometry: BubbleGeometry, width: number, height: number): ThemeDraft {
  const legacy = bubbleGeometryToLegacyEdit(geometry, width, height);
  return {
    ...draft,
    bubbleMarkers: { ...draft.bubbleMarkers, [slotId]: legacy.markers },
    bubbleInsets: { ...draft.bubbleInsets, [slotId]: legacy.insets },
    bubbleStretch: { ...draft.bubbleStretch, [slotId]: legacy.stretch },
    bubbleGeometry: { ...draft.bubbleGeometry, [slotId]: legacy.geometry },
  };
}

/** `exportClient`가 `bubbleEditsBySlotId`를 만드는 모양 그대로. */
function exportEdit(draft: ThemeDraft, slotId: string): BubbleEditState {
  return {
    geometry: draft.bubbleGeometry[slotId],
    markers: draft.bubbleMarkers[slotId],
    insets: draft.bubbleInsets[slotId],
    stretch: draft.bubbleStretch[slotId],
    flipX: draft.bubbleFlipX[slotId],
  };
}

/** 내보내기 입력: Android는 나인패치 marker, iOS는 cap-inset CSS 값. */
function exportInputs(draft: ThemeDraft, androidSlotId: string, iosSlotId: string, width: number, height: number) {
  const edit = (id: string) => exportEdit(draft, id);
  const sourceMarkers = bubbleGeometryToLegacyEdit(centeredBubbleGeometry(width, height), width, height).markers;
  return {
    android: resolveAndroidNinePatchMarkers(edit(androidSlotId), sourceMarkers, width, height),
    ios: getIosCssValues(edit(iosSlotId), { top: 1, right: 1, bottom: 1, left: 1 }, { x: 1, y: 1 }, 2, { width, height }),
  };
}

/** 같은 편집을 두 플랫폼 슬롯 id에 모두 적용한 초안 한 쌍(Android 슬롯 키 / iOS 슬롯 키는 서로 다르다). */
function bothPlatforms(role: string) {
  return { android: slotFor("android", role), ios: slotFor("ios", role) };
}

describe("W6 골든 — geometry 단일 쓰기 vs 레거시+geometry 동시 쓰기", () => {
  describe.each(bubbles)("$role ($width×$height)", ({ role, width, height }) => {
    const { android, ios } = bothPlatforms(role);

    const singleWrite = (platform: ThemePlatform, geometry: BubbleGeometry, flipX?: boolean) => {
      const slot = platform === "android" ? android : ios;
      const base = createInitialThemeDraft(platform, templateId);
      return applyDraftCommand(base, { type: "set-bubble-edit", slotId: slot.id, edit: { geometry, ...(flipX === undefined ? {} : { flipX }) } }, contextFor(platform)).draft;
    };
    const dualWrite = (platform: ThemePlatform, geometry: BubbleGeometry, flipX?: boolean) => {
      const slot = platform === "android" ? android : ios;
      const written = legacyCombinedWrite(createInitialThemeDraft(platform, templateId), slot.id, geometry, width, height);
      return flipX ? { ...written, bubbleFlipX: { [slot.id]: true } } : written;
    };

    it("geometry 편집: Android marker와 iOS cap-inset이 동일하다", () => {
      const geometry = editedGeometry(width, height);
      const before = exportInputs(dualWrite("android", geometry), android.id, ios.id, width, height).android;
      const after = exportInputs(singleWrite("android", geometry), android.id, ios.id, width, height).android;
      expect(after).toEqual(before);
      expect(after).toBeDefined();

      const iosBefore = exportInputs(dualWrite("ios", geometry), android.id, ios.id, width, height).ios;
      const iosAfter = exportInputs(singleWrite("ios", geometry), android.id, ios.id, width, height).ios;
      expect(iosAfter).toEqual(iosBefore);
    });

    it("반전: geometry 편집 + flipX가 두 경로에서 같은 결과를 낸다", () => {
      const geometry = editedGeometry(width, height);
      expect(exportInputs(singleWrite("android", geometry, true), android.id, ios.id, width, height).android)
        .toEqual(exportInputs(dualWrite("android", geometry, true), android.id, ios.id, width, height).android);
      expect(exportInputs(singleWrite("ios", geometry, true), android.id, ios.id, width, height).ios)
        .toEqual(exportInputs(dualWrite("ios", geometry, true), android.id, ios.id, width, height).ios);
    });

    it("반전만 켜고 좌표 편집이 없으면 export 입력에 레거시도 geometry도 생기지 않는다", () => {
      const base = createInitialThemeDraft("android", templateId);
      const flipped = applyDraftCommand(base, { type: "set-bubble-edit", slotId: android.id, edit: { flipX: true } }, contextFor("android")).draft;
      expect(exportEdit(flipped, android.id)).toEqual({ flipX: true });
    });

    it("레거시만 있는 기존 초안: 건드리지 않으면 export 입력이 그대로이고, 열기만 해서는 geometry가 생기지 않는다", () => {
      const geometry = editedGeometry(width, height);
      const legacy = bubbleGeometryToLegacyEdit(geometry, width, height);
      const draft: ThemeDraft = {
        ...createInitialThemeDraft("android", templateId),
        bubbleMarkers: { [android.id]: legacy.markers },
        bubbleInsets: { [android.id]: legacy.insets },
        bubbleStretch: { [android.id]: legacy.stretch },
      };
      const baseline = exportInputs(draft, android.id, ios.id, width, height);
      // 편집기를 열어 보여 주는 값은 읽기 전용 해석이다. 초안은 새 객체가 되지 않는다.
      const shown = resolveBubbleGeometry({
        platform: "android",
        geometry: draft.bubbleGeometry[android.id],
        markers: draft.bubbleMarkers[android.id],
        insets: draft.bubbleInsets[android.id],
        stretch: draft.bubbleStretch[android.id],
        fallbackMarkers: legacy.markers,
        fallbackInsets: legacy.insets,
        fallbackStretch: legacy.stretch,
        width,
        height,
      });
      expect(shown).toBeDefined();
      expect(draft.bubbleGeometry[android.id]).toBeUndefined();
      expect(exportInputs(draft, android.id, ios.id, width, height)).toEqual(baseline);
      // Android는 레거시 marker를 그대로 낸다(geometry 승격 전에도 같은 marker).
      expect(baseline.android).toEqual(legacy.markers);
    });

    it("레거시만 있는 초안에서 편집을 적용하면 geometry로 승격되고 레거시는 지워진다", () => {
      const legacy = bubbleGeometryToLegacyEdit(editedGeometry(width, height), width, height);
      const draft: ThemeDraft = {
        ...createInitialThemeDraft("android", templateId),
        bubbleMarkers: { [android.id]: legacy.markers },
        bubbleInsets: { [android.id]: legacy.insets },
        bubbleStretch: { [android.id]: legacy.stretch },
      };
      const applied = applyDraftCommand(draft, { type: "set-bubble-edit", slotId: android.id, edit: { geometry: legacy.geometry } }, contextFor("android")).draft;
      expect(applied.bubbleGeometry[android.id]).toEqual(legacy.geometry);
      expect(applied.bubbleMarkers[android.id]).toBeUndefined();
      expect(applied.bubbleInsets[android.id]).toBeUndefined();
      expect(applied.bubbleStretch[android.id]).toBeUndefined();
      // 승격 전후 Android marker 값은 같다(편집값이 geometry 한 곳에서 파생될 뿐).
      expect(exportInputs(applied, android.id, ios.id, width, height).android).toEqual(exportInputs(draft, android.id, ios.id, width, height).android);
    });
  });
});

describe("W6 — legacy-only 초안을 열기만 했을 때 자동저장 서명 불변", () => {
  const platform = "android" as const;
  const slot = slotFor(platform, "bubble_me_1");
  const markers = { top: { start: 10, end: 12 }, left: { start: 8, end: 10 }, bottom: { start: 3, end: 90 }, right: { start: 4, end: 70 } } as Markers;
  const insets: Insets = { top: 4, right: 5, bottom: 6, left: 7 };
  const stretch: StretchPoint = { x: 20, y: 12 };
  const legacyOnly: ThemeDraft = {
    ...createInitialThemeDraft(platform, templateId),
    bubbleMarkers: { [slot.id]: markers },
    bubbleInsets: { [slot.id]: insets },
    bubbleStretch: { [slot.id]: stretch },
  };

  it("편집기가 읽는 값(resolveBubbleGeometry)을 계산해도 초안·서명이 바뀌지 않는다", () => {
    const signature = createEditorSignature(legacyOnly, null);
    const roleSignature = createRoleDraftSignature(liftDraftFromPlatform(legacyOnly, platform).draft);
    const snapshot = structuredClone({ markers: legacyOnly.bubbleMarkers, insets: legacyOnly.bubbleInsets, stretch: legacyOnly.bubbleStretch, geometry: legacyOnly.bubbleGeometry });

    const centered = centeredBubbleGeometry(120, 87);
    resolveBubbleGeometry({
      platform,
      geometry: legacyOnly.bubbleGeometry[slot.id],
      markers: legacyOnly.bubbleMarkers[slot.id],
      insets: legacyOnly.bubbleInsets[slot.id],
      stretch: legacyOnly.bubbleStretch[slot.id],
      fallbackMarkers: markers,
      fallbackInsets: centered.contentInsets,
      fallbackStretch: centered.stretch,
      width: 120,
      height: 87,
    });

    expect(createEditorSignature(legacyOnly, null)).toBe(signature);
    expect(createRoleDraftSignature(liftDraftFromPlatform(legacyOnly, platform).draft)).toBe(roleSignature);
    expect({ markers: legacyOnly.bubbleMarkers, insets: legacyOnly.bubbleInsets, stretch: legacyOnly.bubbleStretch, geometry: legacyOnly.bubbleGeometry }).toEqual(snapshot);
    expect(legacyOnly.bubbleGeometry[slot.id]).toBeUndefined();
  });

  it("사용자가 적용했을 때만 서명이 바뀌고 geometry로 승격된다", () => {
    const before = createEditorSignature(legacyOnly, null);
    const geometry = editedGeometry(120, 87);
    const applied = applyDraftCommand(legacyOnly, { type: "set-bubble-edit", slotId: slot.id, edit: { geometry } }, contextFor(platform)).draft;
    expect(createEditorSignature(applied, null)).not.toBe(before);
    expect(applied.bubbleGeometry[slot.id]).toEqual(geometry);
  });
});
