import { describe, expect, it } from "vitest";
import { themeDraftReducer, type ThemeDraftAction } from "@/components/project/hooks/useThemeDraft";
import { buildAutoColorRecommendations } from "@/components/project/autoColorRecommendations";
import { liftDraftIncremental } from "@/lib/theme/role/incrementalLift";
import { liftDraftFromPlatform, projectDraftToPlatform } from "@/lib/theme/role/projection";
import { autoMainPaletteCandidateId } from "@/lib/theme/autoColor";
import { createBubbleFamilyDesignSpec, type GeneratedBubbleDesign } from "@/lib/theme/bubbleBuilder";
import { getDerivedColorRule } from "@/lib/theme/project/colorInheritance";
import { createEmptyThemeDraft, createInitialThemeDraft, type ThemeDraft } from "@/lib/theme/project/draft";
import { resolveProjectImageSource, shouldUseDerivedAssetSource } from "@/lib/theme/project/assetSource";
import { applyBubbleDesignToDraft } from "@/lib/theme/project/applyBubbleDesign";
import {
  applyDraftCommand,
  type DraftCommand,
  type DraftCommandContext,
} from "@/lib/theme/project/draftCommands";
import { getInitialSlotCandidateSelections, getSelectedCandidate, isSlotColorLinked, type SlotUploadEntry } from "@/lib/theme/project/state";
import { getThemeSlots, getThemeTemplate, type ThemeAssetSlot } from "@/lib/theme/templates";
import type { RemoteSlotUploads } from "@/lib/theme/systemTemplates";
import type { BubbleGeometry, Insets, Markers, StretchPoint } from "@/lib/theme/types";

/**
 * 골든 테스트: 예전 핸들러가 setter를 나열해 만들던 초안(= `themeDraftReducer` 액션 시퀀스)과
 * 새 명령(`applyDraftCommand`)의 결과 `ThemeDraft`가 같은 입력에서 같은지 비교한다.
 * 아래 `legacy*` 함수는 W2 이전 `ProjectImporterClient` 핸들러의 setter 순서를 그대로 옮긴 기준(oracle)이다.
 */

const platform = "android" as const;
const templateId = "basic" as const;
const template = getThemeTemplate(templateId);
const slots = getThemeSlots(platform);
const ctx: DraftCommandContext = { slots, templateId, template, platform, now: 1_700_000_000_000 };

function slotByRole(role: string) {
  const slot = slots.find((item) => item.role === role);
  if (!slot) throw new Error(`slot not found: ${role}`);
  return slot;
}

const bubbleMe1 = slotByRole("bubble_me_1");
const bubbleMe2 = slotByRole("bubble_me_2");
const mainBackground = slotByRole("main_background");
const autoColorSlot = slots.find((slot) => slot.kind === "color" && slot.autoColorRecipe) as ThemeAssetSlot;
const derivedColorSlot = slots.find((slot) => slot.kind === "color" && getDerivedColorRule(slot.role)) as ThemeAssetSlot;
const plainImageSlot = slots.find((slot) => slot.kind !== "color" && !slot.role.startsWith("bubble_") && !["main_background", "chat_background", "passcode_background"].includes(slot.role)) as ThemeAssetSlot;

const range = { start: 1, end: 2 };
const markers: Markers = { top: range, left: range, right: range, bottom: range } as Markers;
const insets: Insets = { top: 5, right: 6, bottom: 7, left: 8 };
const stretch: StretchPoint = { x: 20, y: 12 };
const geometryA: BubbleGeometry = { stretch: { x: 10, y: 20 }, contentInsets: { top: 1, right: 2, bottom: 3, left: 4 } };
const geometryB: BubbleGeometry = { stretch: { x: 30, y: 40 }, contentInsets: { top: 5, right: 6, bottom: 7, left: 8 } };

function file(name: string) {
  return new File([name], `${name}.png`, { type: "image/png" });
}

function userEntry(id: string, extra: Partial<SlotUploadEntry> = {}): SlotUploadEntry {
  return { id, file: file(id), source: "user", ...extra };
}

function remoteRef(id: string) {
  return { id } as unknown as RemoteSlotUploads[string] extends Array<infer T> | undefined ? T : never;
}

/** 공유 풀(bubble_me_1 owner, bubble_me_2도 같은 업로드 선택)·원격 ref·말풍선 편집값이 모두 들어 있는 초안. */
function seedDraft(): ThemeDraft {
  const base = createInitialThemeDraft(platform, templateId);
  return {
    ...base,
    setBy: {},
    uploads: {
      [bubbleMe1.id]: [
        userEntry("shared-a", { bubbleGeometryByRole: { bubble_me_1: geometryA } }),
        { id: "admin-x", file: file("admin-x"), source: "admin" },
        userEntry("shared-b"),
      ],
      [bubbleMe2.id]: [userEntry("own-2")],
      [mainBackground.id]: [userEntry("bg-old")],
    },
    remoteUploadRefs: {
      [bubbleMe1.id]: [remoteRef("shared-a"), remoteRef("shared-b")],
      [mainBackground.id]: [remoteRef("bg-remote")],
    },
    candidateSelections: {
      ...base.candidateSelections,
      [bubbleMe1.id]: "shared-a",
      [bubbleMe2.id]: "shared-a",
      [mainBackground.id]: "bg-old",
    },
    bubbleGeometry: { [bubbleMe1.id]: geometryB, [bubbleMe2.id]: geometryA },
    bubbleMarkers: { [bubbleMe1.id]: markers },
    bubbleInsets: { [bubbleMe1.id]: insets },
    bubbleStretch: { [bubbleMe1.id]: stretch },
    bubbleFlipX: { [bubbleMe1.id]: true },
  };
}

const r = (draft: ThemeDraft, action: ThemeDraftAction) => themeDraftReducer(draft, action);
const mark = (draft: ThemeDraft, role: string) => r(draft, { type: "mark-user-role", role });
const omit = <T,>(values: Partial<Record<string, T>>, slotId: string) => {
  if (!(slotId in values)) return values;
  const next = { ...values };
  delete next[slotId];
  return next;
};

function legacyClearBubbleEdits(draft: ThemeDraft, slotId: string) {
  let next = r(draft, { type: "set-bubble-geometry", updater: (current) => omit(current, slotId) });
  next = r(next, { type: "set-bubble-markers", updater: (current) => omit(current, slotId) });
  next = r(next, { type: "set-bubble-insets", updater: (current) => omit(current, slotId) });
  next = r(next, { type: "set-bubble-stretch", updater: (current) => omit(current, slotId) });
  return r(next, { type: "set-bubble-flip-x", updater: (current) => omit(current, slotId) });
}

function legacyDropRemoteRef(draft: ThemeDraft, slotId: string) {
  return r(draft, { type: "set-remote-upload-refs", updater: (current) => { const next = { ...current }; delete next[slotId]; return next; } });
}

const isBubble = (slot: ThemeAssetSlot) => /^bubble_(me|you)_[12]$/.test(slot.role);

/** `uploadSlot`(clearStale=true) / `uploadEditedSlot`(false). */
function legacyAddUpload(draft: ThemeDraft, slot: ThemeAssetSlot, entry: SlotUploadEntry, clearStale: boolean) {
  let next = mark(draft, slot.role);
  next = r(next, { type: "set-uploads", updater: (current) => ({ ...current, [slot.id]: [...(current[slot.id] ?? []), entry] }) });
  next = legacyDropRemoteRef(next, slot.id);
  if (isBubble(slot)) return r(next, { type: "select-bubble-candidate", slotId: slot.id, role: slot.role, candidateId: entry.id });
  if (clearStale) next = legacyClearBubbleEdits(next, slot.id);
  return r(next, { type: "set-candidate-selections", updater: (current) => ({ ...current, [slot.id]: entry.id }) });
}

function legacySelectCandidate(draft: ThemeDraft, slot: ThemeAssetSlot, candidateId: string) {
  let next = mark(draft, slot.role);
  const candidateChanged = draft.candidateSelections[slot.id] !== candidateId;
  next = isBubble(slot)
    ? r(next, { type: "select-bubble-candidate", slotId: slot.id, role: slot.role, candidateId })
    : r(next, { type: "set-candidate-selections", updater: (current) => ({ ...current, [slot.id]: candidateId }) });
  if (slot.kind === "color") {
    next = r(next, { type: "set-colors", updater: (current) => { const copy = { ...current }; delete copy[slot.id]; return copy; } });
  } else if (candidateChanged && !isBubble(slot)) {
    next = legacyClearBubbleEdits(next, slot.id);
  }
  return next;
}

function legacyAdminAsset(
  draft: ThemeDraft,
  slot: ThemeAssetSlot,
  entry: SlotUploadEntry,
  bubble: { geometry?: BubbleGeometry; markers?: Markers; insets?: Insets; stretch?: StretchPoint } | undefined,
) {
  let next = mark(draft, slot.role);
  next = r(next, {
    type: "set-uploads",
    updater: (current) => {
      const entries = current[slot.id] ?? [];
      const nextEntries = entries.some((existing) => existing.id === entry.id)
        ? entries.map((existing) => (existing.id === entry.id && !existing.imageEdit ? entry : existing))
        : [...entries, entry];
      return { ...current, [slot.id]: nextEntries };
    },
  });
  next = legacyDropRemoteRef(next, slot.id);
  if (isBubble(slot)) next = r(next, { type: "select-bubble-candidate", slotId: slot.id, role: slot.role, candidateId: entry.id });
  if (bubble) {
    next = r(next, { type: "set-bubble-geometry", updater: (current) => { const copy = { ...current }; if (bubble.geometry) copy[slot.id] = bubble.geometry; else delete copy[slot.id]; return copy; } });
    next = r(next, { type: "set-bubble-flip-x", updater: (current) => omit(current, slot.id) });
    if (bubble.markers) next = r(next, { type: "set-bubble-markers", updater: (current) => ({ ...current, [slot.id]: bubble.markers }) });
    if (bubble.insets) next = r(next, { type: "set-bubble-insets", updater: (current) => ({ ...current, [slot.id]: bubble.insets }) });
    if (bubble.stretch) next = r(next, { type: "set-bubble-stretch", updater: (current) => ({ ...current, [slot.id]: bubble.stretch }) });
  }
  if (!isBubble(slot)) next = r(next, { type: "set-candidate-selections", updater: (current) => ({ ...current, [slot.id]: entry.id }) });
  return next;
}

function legacyRemove(draft: ThemeDraft, slot: ThemeAssetSlot, ownerSlotId: string, uploadId: string) {
  const fallback = getInitialSlotCandidateSelections([slot], templateId, template)[slot.id];
  const sourceChanged = draft.candidateSelections[slot.id] === uploadId;
  let next = r(draft, { type: "remove-upload-candidate", slotId: slot.id, ownerSlotId, uploadId, fallbackCandidateId: fallback });
  if (sourceChanged) next = mark(next, slot.role);
  return next;
}

const copyValue = <T,>(current: Partial<Record<string, T>>, sourceSlotId: string, targetSlotId: string) => {
  const next = { ...current };
  const value = current[sourceSlotId];
  if (value === undefined) delete next[targetSlotId];
  else next[targetSlotId] = typeof value === "object" && value !== null ? structuredClone(value) : value;
  return next;
};

function legacyCopyEdits(draft: ThemeDraft, source: ThemeAssetSlot, target: ThemeAssetSlot) {
  let next = mark(draft, target.role);
  next = r(next, { type: "set-bubble-markers", updater: (current) => copyValue(current, source.id, target.id) });
  next = r(next, { type: "set-bubble-insets", updater: (current) => copyValue(current, source.id, target.id) });
  next = r(next, { type: "set-bubble-stretch", updater: (current) => copyValue(current, source.id, target.id) });
  next = r(next, { type: "set-bubble-geometry", updater: (current) => copyValue(current, source.id, target.id) });
  return r(next, { type: "set-bubble-flip-x", updater: (current) => copyValue(current, source.id, target.id) });
}

function run(draft: ThemeDraft, command: DraftCommand) {
  return applyDraftCommand(draft, command, ctx);
}

describe("applyDraftCommand — 골든(기존 setter 경로와 deep-equal)", () => {
  describe("add-upload", () => {
    it("일반 이미지 업로드(uploadSlot)", () => {
      const entry = userEntry("new-plain");
      const draft = seedDraft();
      const result = run(draft, { type: "add-upload", slotId: plainImageSlot.id, entry, clearStaleBubbleEdits: true });
      expect(result.draft).toStrictEqual(legacyAddUpload(draft, plainImageSlot, entry, true));
      expect(result.touchedRoles).toEqual([plainImageSlot.role]);
      expect(result.effects).toEqual([]);
    });

    it("배경 업로드는 원격 ref를 끊고 배경 안내 효과를 낸다", () => {
      const entry = userEntry("new-bg");
      const draft = seedDraft();
      const result = run(draft, { type: "add-upload", slotId: mainBackground.id, entry, clearStaleBubbleEdits: true });
      expect(result.draft).toStrictEqual(legacyAddUpload(draft, mainBackground, entry, true));
      expect(result.draft.remoteUploadRefs[mainBackground.id]).toBeUndefined();
      expect(result.draft.remoteUploadRefs[bubbleMe1.id]).toBe(draft.remoteUploadRefs[bubbleMe1.id]);
      expect(result.effects).toEqual(["background-source-changed"]);
    });

    it("편집 업로드(uploadEditedSlot)는 비말풍선 슬롯의 편집값을 지우지 않는다", () => {
      const entry = userEntry("edited-plain", {
        imageEdit: { originalName: "o.png", originalSize: 1, originalFile: file("orig"), editedAt: 1, state: {} as never },
      });
      const draft = { ...seedDraft(), bubbleGeometry: { ...seedDraft().bubbleGeometry, [plainImageSlot.id]: geometryA } };
      const result = run(draft, { type: "add-upload", slotId: plainImageSlot.id, entry, clearStaleBubbleEdits: false });
      expect(result.draft).toStrictEqual(legacyAddUpload(draft, plainImageSlot, entry, false));
      expect(result.draft.bubbleGeometry[plainImageSlot.id]).toBe(geometryA);
    });

    it("말풍선 업로드는 떠나는 업로드에 geometry를 보관하고 새 그림에는 좌표를 적용하지 않는다", () => {
      const entry = userEntry("new-bubble");
      const draft = seedDraft();
      const result = run(draft, { type: "add-upload", slotId: bubbleMe1.id, entry, clearStaleBubbleEdits: true });
      expect(result.draft).toStrictEqual(legacyAddUpload(draft, bubbleMe1, entry, true));
      expect(result.draft.bubbleGeometry[bubbleMe1.id]).toBeUndefined();
      expect(result.draft.uploads[bubbleMe1.id]?.find((item) => item.id === "shared-a")?.bubbleGeometryByRole?.bubble_me_1).toEqual(geometryB);
    });
  });

  describe("select-candidate", () => {
    it("일반 후보 선택 — 이전 말풍선 편집값 제거", () => {
      const draft = { ...seedDraft(), bubbleGeometry: { [plainImageSlot.id]: geometryA } };
      const result = run(draft, { type: "select-candidate", slotId: plainImageSlot.id, candidateId: "other-candidate" });
      expect(result.draft).toStrictEqual(legacySelectCandidate(draft, plainImageSlot, "other-candidate"));
      expect(result.effects).toEqual(["bubble-source-changed"]);
    });

    it("같은 후보를 다시 고르면 효과가 없다", () => {
      const draft = seedDraft();
      const current = draft.candidateSelections[plainImageSlot.id] as string;
      const result = run(draft, { type: "select-candidate", slotId: plainImageSlot.id, candidateId: current });
      expect(result.draft).toStrictEqual(legacySelectCandidate(draft, plainImageSlot, current));
      expect(result.effects).toEqual([]);
    });

    it("말풍선 후보 선택 — 업로드별 geometry 보관·복원", () => {
      const draft = seedDraft();
      const toB = run(draft, { type: "select-candidate", slotId: bubbleMe1.id, candidateId: "shared-b" });
      expect(toB.draft).toStrictEqual(legacySelectCandidate(draft, bubbleMe1, "shared-b"));
      const back = run(toB.draft, { type: "select-candidate", slotId: bubbleMe1.id, candidateId: "shared-a" });
      expect(back.draft).toStrictEqual(legacySelectCandidate(toB.draft, bubbleMe1, "shared-a"));
      expect(back.draft.bubbleGeometry[bubbleMe1.id]).toEqual(geometryB);
    });

    it("말풍선 후보를 바꿔도 변경 없는 owner bucket은 uploads 참조를 유지한다", () => {
      const draft: ThemeDraft = { ...seedDraft(), bubbleGeometry: {}, candidateSelections: { ...seedDraft().candidateSelections, [bubbleMe1.id]: "shared-b" } };
      const result = run(draft, { type: "select-candidate", slotId: bubbleMe1.id, candidateId: "admin-x" });
      expect(result.draft.uploads).toBe(draft.uploads);
    });

    it("배경 이미지 후보를 바꾸면 배경 안내 효과", () => {
      const draft = seedDraft();
      const result = run(draft, { type: "select-candidate", slotId: mainBackground.id, candidateId: "main_background:base" });
      expect(result.draft).toStrictEqual(legacySelectCandidate(draft, mainBackground, "main_background:base"));
      expect(result.effects).toContain("background-source-changed");
    });

    it("색 슬롯 후보 선택은 직접 지정 색을 지우고, 연동이 끊기면 알린다", () => {
      const draft = { ...seedDraft(), colors: { [derivedColorSlot.id]: "#123456" } };
      const baseCandidate = getSelectedCandidate(derivedColorSlot, {}, templateId, template)?.id as string;
      const result = run(draft, { type: "select-candidate", slotId: derivedColorSlot.id, candidateId: baseCandidate });
      expect(result.draft).toStrictEqual(legacySelectCandidate(draft, derivedColorSlot, baseCandidate));
      expect(result.draft.colors[derivedColorSlot.id]).toBeUndefined();

      const linked = seedDraft();
      expect(isSlotColorLinked(autoColorSlot, linked.colors, linked.candidateSelections, templateId, template, slots)).toBe(true);
      const unlinked = run(linked, { type: "select-candidate", slotId: autoColorSlot.id, candidateId: "custom-color-candidate" });
      expect(unlinked.draft).toStrictEqual(legacySelectCandidate(linked, autoColorSlot, "custom-color-candidate"));
      expect(unlinked.effects).toEqual(["color-unlinked-from-auto"]);
    });
  });

  describe("apply-admin-asset", () => {
    it("일반 슬롯", () => {
      const entry: SlotUploadEntry = { id: "admin-plain", file: file("admin-plain"), source: "admin" };
      const draft = seedDraft();
      const result = run(draft, { type: "apply-admin-asset", slotId: plainImageSlot.id, entry });
      expect(result.draft).toStrictEqual(legacyAdminAsset(draft, plainImageSlot, entry, undefined));
      expect(result.draft.candidateSelections[plainImageSlot.id]).toBe("admin-plain");
    });

    it("배경 슬롯 — 원격 ref를 끊고 배경 안내 효과", () => {
      const entry: SlotUploadEntry = { id: "admin-bg", file: file("admin-bg"), source: "admin" };
      const draft = seedDraft();
      const result = run(draft, { type: "apply-admin-asset", slotId: mainBackground.id, entry });
      expect(result.draft).toStrictEqual(legacyAdminAsset(draft, mainBackground, entry, undefined));
      expect(result.effects).toEqual(["background-source-changed"]);
    });

    it("말풍선 슬롯 — 조정값(geometry/markers/insets/stretch)을 덮고 반전을 지운다", () => {
      const entry: SlotUploadEntry = { id: "admin-bubble", file: file("admin-bubble"), source: "admin" };
      const bubble = { geometry: geometryA, markers, insets, stretch };
      const draft = seedDraft();
      const result = run(draft, { type: "apply-admin-asset", slotId: bubbleMe1.id, entry, bubble });
      expect(result.draft).toStrictEqual(legacyAdminAsset(draft, bubbleMe1, entry, bubble));
      expect(result.draft.bubbleFlipX[bubbleMe1.id]).toBeUndefined();
    });

    it("말풍선 슬롯 — 플랫폼 geometry가 없으면 기존 geometry를 지운다", () => {
      const entry: SlotUploadEntry = { id: "admin-bubble", file: file("admin-bubble"), source: "admin" };
      const bubble = { markers };
      const draft = seedDraft();
      const result = run(draft, { type: "apply-admin-asset", slotId: bubbleMe1.id, entry, bubble });
      expect(result.draft).toStrictEqual(legacyAdminAsset(draft, bubbleMe1, entry, bubble));
      expect(result.draft.bubbleGeometry[bubbleMe1.id]).toBeUndefined();
    });

    it("이미 편집한 같은 id 항목은 덮어쓰지 않는다", () => {
      const edited: SlotUploadEntry = { id: "admin-bubble", file: file("baked"), source: "admin", imageEdit: { originalName: "o", originalSize: 1, originalFile: file("o"), editedAt: 1, state: {} as never } };
      const entry: SlotUploadEntry = { id: "admin-bubble", file: file("fresh"), source: "admin" };
      const draft = { ...seedDraft(), uploads: { ...seedDraft().uploads, [plainImageSlot.id]: [edited] } };
      const result = run(draft, { type: "apply-admin-asset", slotId: plainImageSlot.id, entry });
      expect(result.draft).toStrictEqual(legacyAdminAsset(draft, plainImageSlot, entry, undefined));
      expect(result.draft.uploads[plainImageSlot.id]?.[0]).toBe(edited);
    });
  });

  describe("remove-upload", () => {
    it("선택 중이 아닌 업로드 삭제는 선택·편집값을 건드리지 않고 원격 ref만 끊는다", () => {
      const draft = seedDraft();
      const result = run(draft, { type: "remove-upload", slotId: bubbleMe1.id, ownerSlotId: bubbleMe1.id, uploadId: "shared-b" });
      expect(result.draft).toStrictEqual(legacyRemove(draft, bubbleMe1, bubbleMe1.id, "shared-b"));
      expect(result.draft.remoteUploadRefs[bubbleMe1.id]?.map((ref) => ref.id)).toEqual(["shared-a"]);
      expect(result.touchedRoles).toEqual([]);
      expect(result.effects).toEqual([]);
    });

    it("선택 중인 업로드 삭제는 기본 후보로 되돌리고 말풍선 편집값을 함께 비운다", () => {
      const draft = seedDraft();
      const result = run(draft, { type: "remove-upload", slotId: bubbleMe1.id, ownerSlotId: bubbleMe1.id, uploadId: "shared-a" });
      expect(result.draft).toStrictEqual(legacyRemove(draft, bubbleMe1, bubbleMe1.id, "shared-a"));
      expect(result.draft.bubbleGeometry[bubbleMe1.id]).toBeUndefined();
      expect(result.draft.bubbleFlipX[bubbleMe1.id]).toBeUndefined();
      expect(result.touchedRoles).toEqual([bubbleMe1.role]);
      expect(result.effects).toEqual(["bubble-source-changed"]);
    });

    it("공유 풀 — owner와 요청 슬롯이 다르면 bucket은 owner, 선택 해제는 요청 슬롯 기준", () => {
      const draft = { ...seedDraft(), candidateSelections: { ...seedDraft().candidateSelections, [bubbleMe1.id]: "shared-b" } };
      const result = run(draft, { type: "remove-upload", slotId: bubbleMe2.id, ownerSlotId: bubbleMe1.id, uploadId: "shared-a" });
      expect(result.draft).toStrictEqual(legacyRemove(draft, bubbleMe2, bubbleMe1.id, "shared-a"));
      expect(result.draft.uploads[bubbleMe1.id]?.some((entry) => entry.id === "shared-a")).toBe(false);
      expect(result.draft.candidateSelections[bubbleMe1.id]).toBe("shared-b");
      expect(result.draft.remoteUploadRefs[bubbleMe1.id]?.map((ref) => ref.id)).toEqual(["shared-b"]);
    });

    it("원격 ref가 없는 업로드를 지워도 remoteUploadRefs 참조를 유지한다", () => {
      const draft = seedDraft();
      const result = run(draft, { type: "remove-upload", slotId: bubbleMe2.id, ownerSlotId: bubbleMe2.id, uploadId: "own-2" });
      expect(result.draft.remoteUploadRefs).toBe(draft.remoteUploadRefs);
    });
  });

  describe("copy-bubble-to-pair", () => {
    it("공유 업로드는 참조만 복사하고 편집값을 target에 복제한다", () => {
      const draft = seedDraft();
      const result = run(draft, { type: "copy-bubble-to-pair", sourceSlotId: bubbleMe1.id, targetSlotId: bubbleMe2.id, plan: { kind: "reference", uploadId: "shared-b" } });
      let expected = r(draft, { type: "select-bubble-candidate", slotId: bubbleMe2.id, role: bubbleMe2.role, candidateId: "shared-b" });
      expected = legacyCopyEdits(expected, bubbleMe1, bubbleMe2);
      expect(result.draft).toStrictEqual(expected);
      expect(result.draft.bubbleGeometry[bubbleMe2.id]).toEqual(geometryB);
      expect(result.draft.bubbleGeometry[bubbleMe2.id]).not.toBe(draft.bubbleGeometry[bubbleMe1.id]);
      expect(result.touchedRoles).toEqual([bubbleMe2.role]);
    });

    it("duplicate(추천 에셋)는 target bucket에 entry를 넣는다", () => {
      const draft = seedDraft();
      const entry: SlotUploadEntry = { id: "admin-x", file: file("admin-x"), source: "admin" };
      const result = run(draft, { type: "copy-bubble-to-pair", sourceSlotId: bubbleMe1.id, targetSlotId: bubbleMe2.id, plan: { kind: "duplicate", uploadId: "admin-x", entry } });
      let expected = r(draft, { type: "set-uploads", updater: (current) => ({ ...current, [bubbleMe2.id]: [...(current[bubbleMe2.id] ?? []), entry] }) });
      expected = r(expected, { type: "select-bubble-candidate", slotId: bubbleMe2.id, role: bubbleMe2.role, candidateId: "admin-x" });
      expected = legacyCopyEdits(expected, bubbleMe1, bubbleMe2);
      expect(result.draft).toStrictEqual(expected);
    });

    it("target에 같은 이미지의 후보가 이미 있으면 그 후보를 고른다", () => {
      const draft = seedDraft();
      const result = run(draft, { type: "copy-bubble-to-pair", sourceSlotId: bubbleMe1.id, targetSlotId: bubbleMe2.id, plan: { kind: "existing-candidate", candidateId: "bubble_me_2:base" } });
      let expected = r(draft, { type: "select-bubble-candidate", slotId: bubbleMe2.id, role: bubbleMe2.role, candidateId: "bubble_me_2:base" });
      expected = legacyCopyEdits(expected, bubbleMe1, bubbleMe2);
      expect(result.draft).toStrictEqual(expected);
    });

    it("fetch 결과(fetched-upload)는 target 업로드로 추가한다", () => {
      const draft = seedDraft();
      const entry = userEntry("bubble_me_2:bubble-copy:1");
      const result = run(draft, { type: "copy-bubble-to-pair", sourceSlotId: bubbleMe1.id, targetSlotId: bubbleMe2.id, plan: { kind: "fetched-upload", entry } });
      let expected = r(draft, { type: "set-uploads", updater: (current) => ({ ...current, [bubbleMe2.id]: [...(current[bubbleMe2.id] ?? []), entry] }) });
      expected = r(expected, { type: "select-bubble-candidate", slotId: bubbleMe2.id, role: bubbleMe2.role, candidateId: entry.id });
      expected = legacyCopyEdits(expected, bubbleMe1, bubbleMe2);
      expect(result.draft).toStrictEqual(expected);
    });

    it("source에 편집값이 없으면 target의 편집값도 비운다", () => {
      const draft = { ...seedDraft(), bubbleMarkers: {}, bubbleInsets: {}, bubbleStretch: {}, bubbleGeometry: { [bubbleMe2.id]: geometryA }, bubbleFlipX: { [bubbleMe2.id]: true } };
      const result = run(draft, { type: "copy-bubble-to-pair", sourceSlotId: bubbleMe1.id, targetSlotId: bubbleMe2.id, plan: { kind: "reference", uploadId: "shared-b" } });
      expect(result.draft.bubbleGeometry[bubbleMe2.id]).toBeUndefined();
      expect(result.draft.bubbleFlipX[bubbleMe2.id]).toBeUndefined();
    });
  });

  describe("색", () => {
    it("set-color — 자동 연동 슬롯이면 선택을 기본 후보로 풀고 알린다", () => {
      const draft = seedDraft();
      const result = run(draft, { type: "set-color", slotId: autoColorSlot.id, value: "#ABCDEF" });
      let expected = mark(draft, autoColorSlot.role);
      expected = r(expected, { type: "set-colors", updater: (current) => ({ ...current, [autoColorSlot.id]: "#ABCDEF" }) });
      expected = r(expected, { type: "set-candidate-selections", updater: (current) => ({ ...current, [autoColorSlot.id]: getSelectedCandidate(autoColorSlot, {}, templateId, template)?.id }) });
      expect(result.draft).toStrictEqual(expected);
      expect(result.effects).toEqual(["color-unlinked-from-auto"]);
    });

    it("set-color — 이미 직접 지정한 슬롯은 안내하지 않는다", () => {
      const draft = { ...seedDraft(), colors: { [derivedColorSlot.id]: "#111111" } };
      const result = run(draft, { type: "set-color", slotId: derivedColorSlot.id, value: "#222222" });
      let expected = mark(draft, derivedColorSlot.role);
      expected = r(expected, { type: "set-colors", updater: (current) => ({ ...current, [derivedColorSlot.id]: "#222222" }) });
      expect(result.draft).toStrictEqual(expected);
      expect(result.effects).toEqual([]);
    });

    it("unlink-color — 색과 선택을 함께 지운다", () => {
      const draft = { ...seedDraft(), colors: { [derivedColorSlot.id]: "#111111" }, candidateSelections: { ...seedDraft().candidateSelections, [derivedColorSlot.id]: "x" } };
      const result = run(draft, { type: "unlink-color", slotId: derivedColorSlot.id });
      let expected = mark(draft, derivedColorSlot.role);
      expected = r(expected, { type: "set-colors", updater: (current) => omit(current, derivedColorSlot.id) });
      expected = r(expected, { type: "set-candidate-selections", updater: (current) => omit(current, derivedColorSlot.id) });
      expect(result.draft).toStrictEqual(expected);
    });

    it("apply-auto-colors — 단일·일괄 모두 색과 자동 후보 선택을 한 번에 쓴다", () => {
      const second = slots.find((slot) => slot.kind === "color" && slot.autoColorRecipe && slot.id !== autoColorSlot.id) as ThemeAssetSlot;
      const draft: ThemeDraft = { ...seedDraft(), colors: { [derivedColorSlot.id]: "#111111" }, candidateSelections: { ...seedDraft().candidateSelections, [autoColorSlot.id]: "manual", [second.id]: "manual" } };

      const single = run(draft, { type: "apply-auto-colors", values: { [autoColorSlot.id]: "#010203" } });
      let expectedSingle = mark(draft, autoColorSlot.role);
      expectedSingle = r(expectedSingle, { type: "set-colors", updater: (current) => ({ ...current, [autoColorSlot.id]: "#010203" }) });
      expectedSingle = r(expectedSingle, { type: "set-candidate-selections", updater: (current) => ({ ...current, [autoColorSlot.id]: autoMainPaletteCandidateId }) });
      expect(single.draft).toStrictEqual(expectedSingle);

      const values = { [autoColorSlot.id]: "#010203", [second.id]: "#040506" };
      const bulk = run(draft, { type: "apply-auto-colors", values });
      let expectedBulk = draft;
      for (const slot of [autoColorSlot, second]) expectedBulk = mark(expectedBulk, slot.role);
      expectedBulk = r(expectedBulk, { type: "set-colors", updater: (current) => Object.fromEntries([...Object.entries(current), ...Object.entries(values)]) });
      expectedBulk = r(expectedBulk, { type: "set-candidate-selections", updater: (current) => Object.fromEntries([...Object.entries(current), ...Object.keys(values).map((id) => [id, autoMainPaletteCandidateId])]) });
      expect(bulk.draft).toStrictEqual(expectedBulk);
      expect(bulk.touchedRoles).toEqual([autoColorSlot.role, second.role]);
    });
  });

  describe("말풍선 편집", () => {
    it("geometry는 쓰고 같은 슬롯의 레거시 마커·인셋·스트레치를 같은 transition에서 지운다", () => {
      const draft = seedDraft();
      expect(draft.bubbleMarkers[bubbleMe1.id]).toBeDefined();
      const result = run(draft, { type: "set-bubble-edit", slotId: bubbleMe1.id, edit: { geometry: geometryA } });
      let expected = mark(draft, bubbleMe1.role);
      expected = r(expected, { type: "set-bubble-geometry", updater: (current) => ({ ...current, [bubbleMe1.id]: geometryA }) });
      expected = r(expected, { type: "set-bubble-markers", updater: (current) => omit(current, bubbleMe1.id) });
      expected = r(expected, { type: "set-bubble-insets", updater: (current) => omit(current, bubbleMe1.id) });
      expected = r(expected, { type: "set-bubble-stretch", updater: (current) => omit(current, bubbleMe1.id) });
      expect(result.draft).toStrictEqual(expected);
      expect(result.draft.bubbleGeometry[bubbleMe1.id]).toBe(geometryA);
      expect(result.draft.bubbleMarkers[bubbleMe1.id]).toBeUndefined();
      expect(result.draft.bubbleInsets[bubbleMe1.id]).toBeUndefined();
      expect(result.draft.bubbleStretch[bubbleMe1.id]).toBeUndefined();
      expect(result.effects).toEqual(["bubble-source-changed"]);
    });

    it("geometry 커밋은 다른 슬롯의 좌표와 반전을 건드리지 않는다", () => {
      const draft = {
        ...seedDraft(),
        bubbleMarkers: { [bubbleMe1.id]: markers, [bubbleMe2.id]: markers },
        bubbleInsets: { [bubbleMe2.id]: insets },
        bubbleStretch: { [bubbleMe2.id]: stretch },
      };
      const result = run(draft, { type: "set-bubble-edit", slotId: bubbleMe1.id, edit: { geometry: geometryA } });
      expect(result.draft.bubbleMarkers[bubbleMe2.id]).toBe(markers);
      expect(result.draft.bubbleInsets[bubbleMe2.id]).toBe(insets);
      expect(result.draft.bubbleStretch[bubbleMe2.id]).toBe(stretch);
      expect(result.draft.bubbleGeometry[bubbleMe2.id]).toBe(geometryA);
      expect(result.draft.bubbleFlipX).toBe(draft.bubbleFlipX);
    });

    it("geometry: null은 이 슬롯의 geometry와 레거시 좌표를 모두 비우고 반전은 둔다", () => {
      const draft = seedDraft();
      const result = run(draft, { type: "set-bubble-edit", slotId: bubbleMe1.id, edit: { geometry: null } });
      expect(result.draft.bubbleGeometry[bubbleMe1.id]).toBeUndefined();
      expect(result.draft.bubbleMarkers[bubbleMe1.id]).toBeUndefined();
      expect(result.draft.bubbleInsets[bubbleMe1.id]).toBeUndefined();
      expect(result.draft.bubbleStretch[bubbleMe1.id]).toBeUndefined();
      expect(result.draft.bubbleFlipX[bubbleMe1.id]).toBe(true);
      expect(result.draft.bubbleGeometry[bubbleMe2.id]).toBe(geometryA);
    });

    it("flipX는 켜면 true, 끄면 키를 지우고 좌표(레거시 포함)는 건드리지 않는다", () => {
      const draft = { ...seedDraft(), bubbleFlipX: {} };
      const on = run(draft, { type: "set-bubble-edit", slotId: bubbleMe1.id, edit: { flipX: true } });
      expect(on.draft).toStrictEqual(r(mark(draft, bubbleMe1.role), { type: "set-bubble-flip-x", updater: (current) => ({ ...current, [bubbleMe1.id]: true }) }));
      expect(on.draft.bubbleMarkers).toBe(draft.bubbleMarkers);
      expect(on.effects).toEqual([]);
      const off = run(on.draft, { type: "set-bubble-edit", slotId: bubbleMe1.id, edit: { flipX: false } });
      expect(off.draft.bubbleFlipX[bubbleMe1.id]).toBeUndefined();
    });

    it("geometry와 flipX를 한 patch로 같이 쓸 수 있다", () => {
      const draft = { ...seedDraft(), bubbleFlipX: {} };
      const result = run(draft, { type: "set-bubble-edit", slotId: bubbleMe1.id, edit: { geometry: geometryA, flipX: true } });
      expect(result.draft.bubbleGeometry[bubbleMe1.id]).toBe(geometryA);
      expect(result.draft.bubbleFlipX[bubbleMe1.id]).toBe(true);
      expect(result.draft.bubbleMarkers[bubbleMe1.id]).toBeUndefined();
    });

    it("clear-bubble-edits는 한 슬롯의 편집값 5종을 모두 비운다", () => {
      const draft = seedDraft();
      const result = run(draft, { type: "clear-bubble-edits", slotId: bubbleMe1.id });
      expect(result.draft).toStrictEqual(legacyClearBubbleEdits(draft, bubbleMe1.id));
      expect(result.draft.bubbleGeometry[bubbleMe2.id]).toBe(geometryA);
    });
  });

  describe("apply-bubble-design", () => {
    it("applyBubbleDesignToDraft 결과에 사용자 role 표시(본문 색 동기화 포함)를 더한다", () => {
      const spec = createBubbleFamilyDesignSpec("me");
      const result = {
        spec,
        asset: { platform, role: "bubble_me_1", variant: "first", file: file("designed"), markers, insets, stretch },
        warnings: [],
      } as unknown as GeneratedBubbleDesign;
      const draft = seedDraft();
      draft.bubbleBodyStyle = { me: { fill: "#123456" }, you: { fill: "#654321" } };
      const out = run(draft, { type: "apply-bubble-design", slotId: bubbleMe1.id, result, decorationFiles: {} });
      let expected = applyBubbleDesignToDraft(draft, bubbleMe1, slots, result, {}, ctx.now);
      expected.bubbleBodyStyle = { you: { fill: "#654321" } };
      expect(draft.bubbleBodyStyle.me).toEqual({ fill: "#123456" });
      expected = mark(mark(expected, bubbleMe1.role), "chat_bubble_me_color");
      expect(out.draft).toStrictEqual(expected);
      expect(out.touchedRoles).toEqual([bubbleMe1.role, "chat_bubble_me_color"]);
    });
  });
});

describe("applyDraftCommand — 계약", () => {
  it("입력 초안을 바꾸지 않는다", () => {
    const draft = seedDraft();
    const snapshot = { ...draft, uploads: { ...draft.uploads }, candidateSelections: { ...draft.candidateSelections }, bubbleGeometry: { ...draft.bubbleGeometry }, setBy: { ...draft.setBy } };
    run(draft, { type: "add-upload", slotId: bubbleMe1.id, entry: userEntry("zzz"), clearStaleBubbleEdits: true });
    run(draft, { type: "remove-upload", slotId: bubbleMe1.id, ownerSlotId: bubbleMe1.id, uploadId: "shared-a" });
    expect(draft).toStrictEqual(snapshot);
  });

  it("알 수 없는 슬롯 id는 초안을 그대로 돌려준다", () => {
    const draft = seedDraft();
    const result = run(draft, { type: "set-color", slotId: "no-such-slot", value: "#000000" });
    expect(result.draft).toBe(draft);
    expect(result.touchedRoles).toEqual([]);
  });

  it("touchedRoles는 결과 초안의 setBy에 이미 반영돼 있다", () => {
    const result = run(seedDraft(), { type: "set-color", slotId: derivedColorSlot.id, value: "#445566" });
    expect(result.touchedRoles).toEqual([derivedColorSlot.role]);
    expect(result.draft.setBy?.[derivedColorSlot.role as keyof NonNullable<ThemeDraft["setBy"]>]).toBe("operator");
  });
});

describe("reset-selections-for-template (P7)", () => {
  it("빈 초안에 적용하면 새 작업의 초기 초안(createInitialThemeDraft)과 같다 — 기본 선택 리셋 effect가 마운트 때 하던 일", () => {
    const result = run(createEmptyThemeDraft(), { type: "reset-selections-for-template" });
    expect(result.draft).toStrictEqual(createInitialThemeDraft(platform, templateId));
    expect(result.touchedRoles).toEqual([]);
  });

  it("선택만 기본값으로 되돌리고 업로드·색은 건드리지 않는다", () => {
    const draft = seedDraft();
    const result = run({ ...draft, candidateSelections: { [mainBackground.id]: "bg-old" } }, { type: "reset-selections-for-template" });
    expect(result.draft.candidateSelections).toStrictEqual(getInitialSlotCandidateSelections(slots, templateId, template));
    expect(result.draft.uploads).toBe(draft.uploads);
    expect(result.draft.colors).toBe(draft.colors);
  });
});

describe("legacy Android launcher selection", () => {
  const icon = slotByRole("theme_icon");
  const background = slotByRole("launcher_background");
  const foreground = slotByRole("launcher_foreground");
  const launchers = slots.filter(slot => slot.role.startsWith("launcher_"));
  const base = getInitialSlotCandidateSelections(slots, templateId, template);
  const old = userEntry("old");
  const replacement = userEntry("new");
  const legacy = {
    ...createEmptyThemeDraft(),
    candidateSelections: { ...base, [background.id]: old.id },
    uploads: { [background.id]: [old] },
  };
  const resolve = (draft: ThemeDraft, slot: ThemeAssetSlot) =>
    resolveProjectImageSource(slot, draft.uploads, draft.candidateSelections, templateId, template, slots);
  const replace = (draft: ThemeDraft) => applyDraftCommand(draft,
    { type: "add-upload", slotId: icon.id, entry: replacement, clearStaleBubbleEdits: false }, ctx).draft;
  const reset = (draft: ThemeDraft) => applyDraftCommand(draft,
    { type: "select-candidate", slotId: icon.id, candidateId: base[icon.id]! }, ctx).draft;

  it("uses the replacement for all launcher targets and restores defaults on reset", () => {
    expect(resolve(legacy, icon).upload).toBe(old.file);
    const next = replace(legacy);
    for (const slot of launchers) {
      expect(shouldUseDerivedAssetSource(slot, next.uploads, next.candidateSelections, templateId, template, slots)).toBe(true);
      expect(resolve(next, slot).upload).toBe(replacement.file);
    }
    for (const restored of [reset(legacy), reset(next)]) {
      for (const slot of [icon, ...launchers]) {
        expect(resolve(restored, slot).sourceUrl).toBe(slot.defaultAssetUrls?.basic);
      }
    }
  });

  it("keeps an explicit foreground and background pair independent", () => {
    const layer = userEntry("layer");
    const paired = {
      ...legacy,
      uploads: { ...legacy.uploads, [foreground.id]: [layer] },
      candidateSelections: { ...legacy.candidateSelections, [foreground.id]: layer.id },
    };
    for (const draft of [replace(paired), reset(paired)]) {
      expect(resolve(draft, background).upload).toBe(old.file);
      expect(resolve(draft, foreground).upload).toBe(layer.file);
    }
    expect(resolve(reset(paired), icon).sourceUrl).toBe(icon.defaultAssetUrls?.basic);
  });
});

describe("메인 배경 이미지를 바꾸면 AI 배색 재료를 비운다", () => {
  const colorSeeds = { accent: "#ff6f91", ink: "#5a1f38", lockSurface: "#ffeef2" };
  const chatBackground = slotByRole("chat_background");
  const aiUpload = userEntry(`${mainBackground.id}:upload:ai`);
  const aiDraft = (): ThemeDraft => {
    const base = createInitialThemeDraft(platform, templateId);
    return { ...base, uploads: { [mainBackground.id]: [aiUpload] }, candidateSelections: { ...base.candidateSelections, [mainBackground.id]: aiUpload.id }, colorSeeds };
  };
  const run = (draft: ThemeDraft, command: DraftCommand) => applyDraftCommand(draft, command, ctx).draft;
  const mine = userEntry(`${mainBackground.id}:upload:mine`);

  it.each<[string, DraftCommand]>([
    ["새로 올리기", { type: "add-upload", slotId: mainBackground.id, entry: mine, clearStaleBubbleEdits: false }],
    ["다른 후보 고르기", { type: "select-candidate", slotId: mainBackground.id, candidateId: `${mainBackground.id}:base` }],
    ["추천 이미지 쓰기", { type: "apply-admin-asset", slotId: mainBackground.id, entry: mine }],
    ["지우기", { type: "remove-upload", slotId: mainBackground.id, ownerSlotId: mainBackground.id, uploadId: aiUpload.id }],
  ])("%s", (_name, command) => {
    const before = aiDraft();
    expect(run(before, command).colorSeeds).toBeUndefined();
    expect(before.colorSeeds).toEqual(colorSeeds);
  });

  it.each<[string, DraftCommand]>([
    ["같은 배경 다시 고르기", { type: "select-candidate", slotId: mainBackground.id, candidateId: aiUpload.id }],
    ["채팅방 배경 올리기", { type: "add-upload", slotId: chatBackground.id, entry: userEntry("chat"), clearStaleBubbleEdits: false }],
    ["색 고르기", { type: "set-color", slotId: autoColorSlot.id, value: "#123456" }],
    ["쓰지 않는 업로드 지우기", { type: "remove-upload", slotId: mainBackground.id, ownerSlotId: mainBackground.id, uploadId: "other" }],
  ])("%s는 시드를 남긴다", (_name, command) => {
    expect(run(aiDraft(), command).colorSeeds).toEqual(colorSeeds);
  });

  it("시드가 없는 테마에는 새 키를 만들지 않는다", () => {
    const { colorSeeds: _seeds, ...manual } = aiDraft();
    void _seeds;
    expect(run(manual, { type: "add-upload", slotId: mainBackground.id, entry: mine, clearStaleBubbleEdits: false })).not.toHaveProperty("colorSeeds");
  });

  it("비운 시드가 정본이나 플랫폼 전환에서 되살아나지 않는다", () => {
    const seed = liftDraftFromPlatform(aiDraft(), platform).draft;
    expect(seed.colorSeeds).toEqual(colorSeeds);
    const view = projectDraftToPlatform(seed, platform).draft;
    const opened = liftDraftIncremental(undefined, view, platform, seed);
    const edited = run(view, { type: "add-upload", slotId: mainBackground.id, entry: mine, clearStaleBubbleEdits: false });
    expect(liftDraftIncremental(opened, edited, platform, seed).output).not.toHaveProperty("colorSeeds");
    const full = liftDraftFromPlatform(edited, platform, seed).draft;
    expect(full).not.toHaveProperty("colorSeeds");
    expect(projectDraftToPlatform(full, "ios").draft).not.toHaveProperty("colorSeeds");
    // 필드를 모르는 옛 저장본은 정본의 값을 지킨다.
    const { colorSeeds: _seeds, ...unaware } = view;
    void _seeds;
    expect(liftDraftFromPlatform(unaware, platform, seed).draft.colorSeeds).toEqual(colorSeeds);
  });

  it("새 배경에서 강조색·글자색·잠금 바탕을 다시 계산한다", () => {
    const image = { representative: "#202030", average: "#202030", top: "#202030", bottom: "#202030", accent: "#40c0a0" };
    const recommend = ({ colors, candidateSelections, colorSeeds: seeds }: ThemeDraft) => {
      const values = buildAutoColorRecommendations({ slots, template, templateId, colors, candidateSelections, colorSeeds: seeds }, { mainActive: true, main: image, chatActive: false, chat: null, passcodeActive: false, passcode: null, bubbleMe: null, bubbleYou: null });
      return (role: string) => values[slotByRole(role).id].toLowerCase();
    };
    const auto = { ...aiDraft(), candidateSelections: { ...aiDraft().candidateSelections, ...Object.fromEntries(slots.filter((slot) => slot.autoColorRecipe).map((slot) => [slot.id, autoMainPaletteCandidateId])) } };
    expect(recommend(auto)("passcode_background_color")).toBe("#ffeef2");
    const color = recommend(run(auto, { type: "add-upload", slotId: mainBackground.id, entry: mine, clearStaleBubbleEdits: false }));
    expect(color("passcode_background_color")).toBe("#202030");
    expect(color("feature_primary_color")).toBe("#40c0a0");
    expect(color("main_title_color")).toBe("#ffffff");
    expect(color("passcode_color")).toBe("#ffffff");
  });
});
