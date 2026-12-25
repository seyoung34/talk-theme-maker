// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { themeDraftReducer, useThemeDraft } from "@/components/project/hooks/useThemeDraft";
import type { BubbleFamilyDesignSpec } from "@/lib/theme/bubbleBuilder";
import { createEmptyThemeDraft } from "@/lib/theme/project/draft";

const { hydrateUploads, prewarmUploads } = vi.hoisted(() => ({ hydrateUploads: vi.fn(), prewarmUploads: vi.fn(async () => {}) }));
vi.mock("@/lib/theme/systemTemplates", () => ({ systemTemplateRepository: { hydrateUploads, prewarmUploads } }));

describe("themeDraftReducer", () => {
  it("restores geometry per uploaded artwork and role after switching and serialization", () => {
    const a = { stretch: { x: 10, y: 20 }, contentInsets: { top: 1, right: 2, bottom: 3, left: 4 } };
    const b = { stretch: { x: 30, y: 40 }, contentInsets: { top: 5, right: 6, bottom: 7, left: 8 } };
    let state = { ...createEmptyThemeDraft(), uploads: { owner: [{ id: "ai", source: "user" as const }, { id: "mine", source: undefined }] }, candidateSelections: { slot: "ai" }, bubbleGeometry: { slot: a } };
    state = themeDraftReducer(state, { type: "select-bubble-candidate", slotId: "slot", role: "bubble_me_1", candidateId: "mine" }) as typeof state;
    expect(state.bubbleGeometry.slot).toBeUndefined();
    state = themeDraftReducer(state, { type: "set-bubble-geometry", updater: { slot: b } }) as typeof state;
    state = themeDraftReducer(state, { type: "select-bubble-candidate", slotId: "slot", role: "bubble_me_1", candidateId: "default" }) as typeof state;
    state = JSON.parse(JSON.stringify(state));
    state = themeDraftReducer(state, { type: "select-bubble-candidate", slotId: "slot", role: "bubble_me_1", candidateId: "ai" }) as typeof state;
    expect(state.bubbleGeometry.slot).toEqual(a);
    state = themeDraftReducer(state, { type: "select-bubble-candidate", slotId: "slot", role: "bubble_me_1", candidateId: "mine" }) as typeof state;
    expect(state.bubbleGeometry.slot).toEqual(b);
    state = themeDraftReducer(state, { type: "set-bubble-geometry", updater: {} }) as typeof state;
    state = themeDraftReducer(state, { type: "select-bubble-candidate", slotId: "slot", role: "bubble_me_1", candidateId: "ai" }) as typeof state;
    state = themeDraftReducer(state, { type: "select-bubble-candidate", slotId: "slot", role: "bubble_me_1", candidateId: "mine" }) as typeof state;
    expect(state.bubbleGeometry.slot).toBeUndefined();
    state = themeDraftReducer(state, { type: "select-bubble-candidate", slotId: "slot", role: "bubble_you_1", candidateId: "ai" }) as typeof state;
    expect(state.bubbleGeometry.slot).toBeUndefined();
  });
  it("keeps the uploads reference when switching between template/admin assets changes no entry", () => {
    const initial = {
      ...createEmptyThemeDraft(),
      uploads: {
        owner: [
          { id: "tpl:android-bubble-a", source: "template" as const },
          { id: "admin:b", source: "admin" as const },
          { id: "mine", source: "user" as const },
        ],
        other: [{ id: "tpl:android-bubble-c", source: "template" as const }],
      },
      candidateSelections: { slot: "tpl:android-bubble-a" },
    };
    const toAdmin = themeDraftReducer(initial, { type: "select-bubble-candidate", slotId: "slot", role: "bubble_me_1", candidateId: "admin:b" });
    expect(toAdmin.candidateSelections.slot).toBe("admin:b");
    expect(toAdmin.uploads).toBe(initial.uploads);
    const toTemplate = themeDraftReducer(toAdmin, { type: "select-bubble-candidate", slotId: "slot", role: "bubble_me_1", candidateId: "tpl:android-bubble-c" });
    expect(toTemplate.candidateSelections.slot).toBe("tpl:android-bubble-c");
    expect(toTemplate.uploads).toBe(initial.uploads);
    // 사용자 업로드에서 템플릿 에셋으로 옮기면 기록할 geometry가 없고 이전 값도 없어 역시 그대로다.
    const fromUser = themeDraftReducer({ ...initial, candidateSelections: { slot: "mine" } }, { type: "select-bubble-candidate", slotId: "slot", role: "bubble_me_1", candidateId: "tpl:android-bubble-a" });
    expect(fromUser.uploads).toBe(initial.uploads);
  });

  it("still writes geometry back to the previously selected user upload only", () => {
    const geometry = { stretch: { x: 1, y: 2 }, contentInsets: { top: 1, right: 1, bottom: 1, left: 1 } };
    const initial = {
      ...createEmptyThemeDraft(),
      uploads: { owner: [{ id: "mine", source: "user" as const }], other: [{ id: "tpl:x", source: "template" as const }] },
      candidateSelections: { slot: "mine" },
      bubbleGeometry: { slot: geometry },
    };
    const next = themeDraftReducer(initial, { type: "select-bubble-candidate", slotId: "slot", role: "bubble_me_1", candidateId: "tpl:x" });
    expect(next.uploads).not.toBe(initial.uploads);
    expect(next.uploads.other).toBe(initial.uploads.other);
    expect(next.uploads.owner?.[0]).toMatchObject({ bubbleGeometryByRole: { bubble_me_1: geometry } });
  });
  it("updates one draft field without changing the remaining fields", () => {
    const initial = {
      ...createEmptyThemeDraft(),
      colors: { color: "#ffffff" },
      candidateSelections: { candidate: "default" },
    };

    const result = themeDraftReducer(initial, { type: "set-colors", updater: (colors) => ({ ...colors, color: "#000000" }) });

    expect(result.colors).toEqual({ color: "#000000" });
    expect(result.candidateSelections).toBe(initial.candidateSelections);
    expect(result.uploads).toBe(initial.uploads);
  });

  it("supports functional updates for uploads and remote references", () => {
    const upload = { id: "upload", file: new File(["image"], "image.png"), source: "user" as const };
    const initial = createEmptyThemeDraft();
    const withUpload = themeDraftReducer(initial, { type: "set-uploads", updater: { slot: [upload] } });
    const withRemoteRefs = themeDraftReducer(withUpload, { type: "set-remote-upload-refs", updater: (refs) => ({ ...refs, slot: [] }) });

    expect(withRemoteRefs.uploads.slot).toEqual([upload]);
    expect(withRemoteRefs.remoteUploadRefs).toEqual({ slot: [] });
  });

  it("stores shared bubble geometry without changing legacy edit maps", () => {
    const initial = createEmptyThemeDraft();
    const geometry = {
      stretch: { x: 20, y: 12 },
      contentInsets: { top: 5, right: 6, bottom: 7, left: 8 },
    };

    const result = themeDraftReducer(initial, { type: "set-bubble-geometry", updater: { bubble: geometry } });

    expect(result.bubbleGeometry).toEqual({ bubble: geometry });
    expect(result.bubbleMarkers).toBe(initial.bubbleMarkers);
    expect(result.bubbleInsets).toBe(initial.bubbleInsets);
    expect(result.bubbleStretch).toBe(initial.bubbleStretch);
  });

  it("replaces the complete draft atomically for bootstrap and reset flows", () => {
    const initial = createEmptyThemeDraft();
    const range = { start: 1, end: 2 };
    const replacement = { ...createEmptyThemeDraft(), candidateSelections: { slot: "candidate" }, bubbleMarkers: { slot: { top: range, left: range, right: range, bottom: range } } };

    expect(themeDraftReducer(initial, { type: "replace", draft: replacement })).toBe(replacement);
  });

  it("선택된 upload 삭제와 fallback 전환에서 source 종속 bubble edits를 원자적으로 비운다", () => {
    const range = { start: 1, end: 2 };
    const markers = { top: range, left: range, right: range, bottom: range };
    const geometry = { stretch: { x: 4, y: 5 }, contentInsets: { top: 1, right: 2, bottom: 3, left: 4 } };
    const selected = { id: "selected", file: new File(["selected"], "selected.png"), source: "user" as const };
    const other = { id: "other", file: new File(["other"], "other.png"), source: "user" as const };
    const design = { version: 1, familyId: "family", presetVersion: "bubble-builder-v1", side: "me", design: { side: "me", preset: "rounded", radius: 8, fill: "#fff", borderColor: "#000", borderWidth: 1, textColor: "#000", syncTextColorOnApply: false, decorations: [] }, createdAt: 1, updatedAt: 1 } satisfies BubbleFamilyDesignSpec;
    const initial = {
      ...createEmptyThemeDraft(),
      uploads: { slot: [selected, other] },
      candidateSelections: { slot: "selected" },
      bubbleGeometry: { slot: geometry, untouched: geometry },
      bubbleMarkers: { slot: markers, untouched: markers },
      bubbleInsets: { slot: geometry.contentInsets, untouched: geometry.contentInsets },
      bubbleStretch: { slot: geometry.stretch, untouched: geometry.stretch },
      bubbleFlipX: { slot: true, untouched: true },
      bubbleDesigns: { bubble_me_1: design },
      bubbleDecorationSources: { decoration: new File(["decoration"], "decoration.png") },
    };

    const result = themeDraftReducer(initial, {
      type: "remove-upload-candidate",
      slotId: "slot",
      ownerSlotId: "slot",
      uploadId: "selected",
      fallbackCandidateId: "default",
    });

    expect(result.uploads.slot).toEqual([other]);
    expect(result.candidateSelections.slot).toBe("default");
    expect(result.bubbleGeometry.slot).toBeUndefined();
    expect(result.bubbleMarkers.slot).toBeUndefined();
    expect(result.bubbleInsets.slot).toBeUndefined();
    expect(result.bubbleStretch.slot).toBeUndefined();
    // 반전은 "지금 선택한 그림을 뒤집는다"는 뜻이다. 그림이 바뀌면 남겨 둘 근거가 없다.
    expect(result.bubbleFlipX.slot).toBeUndefined();
    expect(result.bubbleFlipX.untouched).toBe(true);
    expect(result.bubbleGeometry.untouched).toBe(geometry);
    // recipe는 다시 생성·편집할 수 있는 독립 source이므로 후보 전환과 함께 지우지 않는다.
    expect(result.bubbleDesigns).toBe(initial.bubbleDesigns);
    expect(result.bubbleDecorationSources).toBe(initial.bubbleDecorationSources);
  });

  it("선택되지 않은 upload 삭제는 현재 선택과 bubble edits를 보존한다", () => {
    const range = { start: 1, end: 2 };
    const markers = { top: range, left: range, right: range, bottom: range };
    const selected = { id: "selected", file: new File(["selected"], "selected.png"), source: "user" as const };
    const removed = { id: "removed", file: new File(["removed"], "removed.png"), source: "user" as const };
    const initial = {
      ...createEmptyThemeDraft(),
      uploads: { slot: [selected, removed] },
      candidateSelections: { slot: "selected" },
      bubbleMarkers: { slot: markers },
    };

    const result = themeDraftReducer(initial, {
      type: "remove-upload-candidate",
      slotId: "slot",
      ownerSlotId: "slot",
      uploadId: "removed",
      fallbackCandidateId: "default",
    });

    expect(result.uploads.slot).toEqual([selected]);
    expect(result.candidateSelections).toBe(initial.candidateSelections);
    expect(result.bubbleMarkers).toBe(initial.bubbleMarkers);
  });

  describe("원격 ref 정리", () => {
    const remoteRef = (id: string) => ({ id, fileName: id + ".png", mimeType: "image/png", size: 128, storagePath: "themes/variant/" + id + ".png" });
    const kept = remoteRef("kept");
    const removed = remoteRef("removed");

    function seeded() {
      return {
        ...createEmptyThemeDraft(),
        uploads: { slot: [
          { id: "kept", file: new File(["kept"], "kept.png"), source: "template" as const },
          { id: "removed", file: new File(["removed"], "removed.png"), source: "template" as const },
        ] },
        remoteUploadRefs: { slot: [kept, removed], other: [kept] },
        candidateSelections: { slot: "removed" },
      };
    }

    it("업로드를 지우면 같은 transition에서 원격 ref도 끊는다", () => {
      // ref가 남으면 다음 hydration이 파일을 다시 채워 넣어 삭제가 되돌아간다.
      // 저장 직전에도 hydration이 돌기 때문에 화면에서 지운 에셋이 그대로 저장된다.
      const result = themeDraftReducer(seeded(), {
        type: "remove-upload-candidate",
        slotId: "slot",
        ownerSlotId: "slot",
        uploadId: "removed",
        fallbackCandidateId: "default",
      });

      expect(result.remoteUploadRefs.slot).toEqual([kept]);
      expect(result.uploads.slot?.map((entry) => entry.id)).toEqual(["kept"]);
    });

    it("선택 중이 아닌 업로드를 지울 때도 ref를 끊는다", () => {
      const result = themeDraftReducer(seeded(), {
        type: "remove-upload-candidate",
        slotId: "slot",
        ownerSlotId: "slot",
        uploadId: "kept",
        fallbackCandidateId: "default",
      });

      expect(result.remoteUploadRefs.slot).toEqual([removed]);
      // 선택 중이 아니었으므로 현재 선택은 그대로 유지된다.
      expect(result.candidateSelections.slot).toBe("removed");
    });

    it("다른 슬롯의 ref와 owner가 아닌 bucket은 건드리지 않는다", () => {
      const result = themeDraftReducer(seeded(), {
        type: "remove-upload-candidate",
        slotId: "slot",
        ownerSlotId: "slot",
        uploadId: "removed",
        fallbackCandidateId: "default",
      });

      expect(result.remoteUploadRefs.other).toEqual([kept]);
    });

    it("마지막 ref를 지우면 슬롯 키 자체를 없앤다", () => {
      const initial = {
        ...createEmptyThemeDraft(),
        uploads: { slot: [{ id: "only", file: new File(["only"], "only.png"), source: "template" as const }] },
        remoteUploadRefs: { slot: [remoteRef("only")] },
        candidateSelections: { slot: "only" },
      };

      const result = themeDraftReducer(initial, {
        type: "remove-upload-candidate",
        slotId: "slot",
        ownerSlotId: "slot",
        uploadId: "only",
        fallbackCandidateId: "default",
      });

      expect("slot" in result.remoteUploadRefs).toBe(false);
      expect("slot" in result.uploads).toBe(false);
    });

    it("공유 풀에서는 owner bucket의 ref를 끊는다", () => {
      // 지금 보고 있는 슬롯이 아니라 업로드가 실제로 들어 있는 bucket이 기준이다.
      const initial = {
        ...createEmptyThemeDraft(),
        uploads: { owner: [{ id: "shared", file: new File(["s"], "s.png"), source: "template" as const }] },
        remoteUploadRefs: { owner: [remoteRef("shared")] },
        candidateSelections: { viewer: "shared" },
      };

      const result = themeDraftReducer(initial, {
        type: "remove-upload-candidate",
        slotId: "viewer",
        ownerSlotId: "owner",
        uploadId: "shared",
        fallbackCandidateId: "default",
      });

      expect("owner" in result.remoteUploadRefs).toBe(false);
      expect(result.candidateSelections.viewer).toBe("default");
    });

    it("ref가 없는 로컬 업로드 삭제는 ref 객체를 새로 만들지 않는다", () => {
      const initial = {
        ...createEmptyThemeDraft(),
        uploads: { slot: [{ id: "local", file: new File(["l"], "l.png"), source: "user" as const }] },
        remoteUploadRefs: { other: [kept] },
        candidateSelections: {},
      };

      const result = themeDraftReducer(initial, {
        type: "remove-upload-candidate",
        slotId: "slot",
        ownerSlotId: "slot",
        uploadId: "local",
        fallbackCandidateId: "default",
      });

      expect(result.remoteUploadRefs).toBe(initial.remoteUploadRefs);
    });
  });
});

describe("useThemeDraft.clearBubbleEdits", () => {
  const range = { start: 1, end: 2 };
  const markers = { top: range, left: range, right: range, bottom: range };
  const insets = { top: 5, right: 6, bottom: 7, left: 8 };
  const stretch = { x: 20, y: 12 };
  const geometry = { stretch, contentInsets: insets };

  function seededDraft() {
    return {
      ...createEmptyThemeDraft(),
      bubbleGeometry: { "slot-a": geometry, "slot-b": geometry },
      bubbleMarkers: { "slot-a": markers, "slot-b": markers },
      bubbleInsets: { "slot-a": insets, "slot-b": insets },
      bubbleStretch: { "slot-a": stretch, "slot-b": stretch },
      bubbleFlipX: { "slot-a": true, "slot-b": true },
    };
  }

  it("드롭한 슬롯의 편집값을 모두 비운다", () => {
    const { result } = renderHook(() => useThemeDraft());
    act(() => result.current.replaceDraft(seededDraft()));

    act(() => result.current.clearBubbleEdits("slot-a"));

    expect(result.current.draft.bubbleGeometry["slot-a"]).toBeUndefined();
    expect(result.current.draft.bubbleMarkers["slot-a"]).toBeUndefined();
    expect(result.current.draft.bubbleInsets["slot-a"]).toBeUndefined();
    expect(result.current.draft.bubbleStretch["slot-a"]).toBeUndefined();
    // 반전을 남기면 새로 올린 이미지가 이유 없이 뒤집혀 보인다.
    expect(result.current.draft.bubbleFlipX["slot-a"]).toBeUndefined();
  });

  it("다른 슬롯의 편집값은 건드리지 않는다", () => {
    const { result } = renderHook(() => useThemeDraft());
    act(() => result.current.replaceDraft(seededDraft()));

    act(() => result.current.clearBubbleEdits("slot-a"));

    expect(result.current.draft.bubbleGeometry["slot-b"]).toEqual(geometry);
    expect(result.current.draft.bubbleMarkers["slot-b"]).toEqual(markers);
    expect(result.current.draft.bubbleInsets["slot-b"]).toEqual(insets);
    expect(result.current.draft.bubbleStretch["slot-b"]).toEqual(stretch);
    expect(result.current.draft.bubbleFlipX["slot-b"]).toBe(true);
  });

  it("반전은 좌표 편집과 독립적으로 켜고 끌 수 있다", () => {
    const { result } = renderHook(() => useThemeDraft());

    act(() => result.current.setBubbleFlipX((current) => ({ ...current, "slot-a": true })));
    expect(result.current.draft.bubbleFlipX["slot-a"]).toBe(true);
    // 좌표 편집이 하나도 없어도 반전만으로 편집 상태가 될 수 있다.
    expect(result.current.draft.bubbleGeometry["slot-a"]).toBeUndefined();

    act(() => result.current.setBubbleFlipX(() => ({})));
    expect(result.current.draft.bubbleFlipX["slot-a"]).toBeUndefined();
  });

  it("편집값이 없는 슬롯에는 아무 일도 하지 않는다", () => {
    const { result } = renderHook(() => useThemeDraft());
    act(() => result.current.replaceDraft(seededDraft()));
    const before = result.current.draft;

    act(() => result.current.clearBubbleEdits("slot-c"));

    expect(result.current.draft.bubbleGeometry).toBe(before.bubbleGeometry);
    expect(result.current.draft.bubbleMarkers).toBe(before.bubbleMarkers);
  });
});

/**
 * 첫 화면 에셋 수화.
 *
 * 이 단계는 편집기가 열리기 전을 막는다. 슬롯마다 서명 URL 왕복과 다운로드가 붙으므로 순차로
 * 돌리면 대기 시간이 슬롯 수에 그대로 비례한다. 탭 아이콘 10개를 우선순위에 넣은 뒤로는 특히
 * 겹쳐 받는 것이 전제라, 그 성질을 고정한다.
 */
describe("useThemeDraft.hydratePreviewUploads", () => {
  const slotIds = ["alpha", "beta", "gamma", "delta"];
  const uploadRefs = Object.fromEntries(
    slotIds.map((slotId) => [slotId, [{ id: slotId, fileName: `${slotId}.png`, mimeType: "image/png", size: 1, storagePath: `${slotId}.png` }]]),
  );
  const slotResult = (slotId: string) => ({ [slotId]: [{ id: slotId, file: new File([slotId], `${slotId}.png`), source: "template" as const }] });

  beforeEach(() => {
    hydrateUploads.mockReset();
    prewarmUploads.mockClear();
  });

  /**
   * 슬롯을 하나씩 넘기는 호출부라, 저장소 쪽 예열만으로는 슬롯 수만큼 서명 요청이 남는다.
   * 루프 앞에서 대상 전체를 한 번 예열해야 요청이 1건으로 줄어든다.
   */
  it("슬롯 루프 전에 대상 전체를 한 번 예열한다", async () => {
    const order: string[] = [];
    prewarmUploads.mockImplementation(async () => void order.push("prewarm"));
    hydrateUploads.mockImplementation(async (_refs: unknown, ids: string[]) => {
      order.push("hydrate");
      return slotResult(ids[0]);
    });

    const { result } = renderHook(() => useThemeDraft());
    await result.current.hydratePreviewUploads(uploadRefs, slotIds, () => {});

    expect(prewarmUploads).toHaveBeenCalledTimes(1);
    expect(prewarmUploads).toHaveBeenCalledWith(uploadRefs, slotIds);
    expect(order[0]).toBe("prewarm");
    expect(order.filter((step) => step === "prewarm")).toHaveLength(1);
  });

  it("슬롯을 순차가 아니라 겹쳐서 받는다", async () => {
    let inFlight = 0;
    let peakInFlight = 0;
    hydrateUploads.mockImplementation(async (_refs: unknown, ids: string[]) => {
      inFlight += 1;
      peakInFlight = Math.max(peakInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight -= 1;
      return slotResult(ids[0]);
    });

    const { result } = renderHook(() => useThemeDraft());
    await result.current.hydratePreviewUploads(uploadRefs, slotIds, () => {});

    expect(hydrateUploads).toHaveBeenCalledTimes(slotIds.length);
    expect(peakInFlight).toBeGreaterThan(1);
  });

  it("완료 순서가 뒤집혀도 요청 순서대로 병합한다", async () => {
    // 첫 슬롯을 가장 늦게 끝내, 완료 순서를 그대로 쓰면 순서가 뒤집히게 만든다.
    hydrateUploads.mockImplementation(async (_refs: unknown, ids: string[]) => {
      await new Promise((resolve) => setTimeout(resolve, ids[0] === "alpha" ? 20 : 1));
      return slotResult(ids[0]);
    });

    const { result } = renderHook(() => useThemeDraft());
    const uploads = await result.current.hydratePreviewUploads(uploadRefs, slotIds, () => {});

    expect(Object.keys(uploads)).toEqual(slotIds);
  });

  it("완료할 때마다 진행률을 알리고 마지막에 전체를 채운다", async () => {
    hydrateUploads.mockImplementation(async (_refs: unknown, ids: string[]) => slotResult(ids[0]));
    const progress: Array<[number, number]> = [];

    const { result } = renderHook(() => useThemeDraft());
    await result.current.hydratePreviewUploads(uploadRefs, slotIds, (completed, total) => progress.push([completed, total]));

    expect(progress[0]).toEqual([0, slotIds.length]);
    expect(progress.at(-1)).toEqual([slotIds.length, slotIds.length]);
    expect(progress.map(([completed]) => completed)).toEqual([0, 1, 2, 3, 4]);
  });

  it("받을 슬롯이 없으면 요청하지 않는다", async () => {
    const { result } = renderHook(() => useThemeDraft());
    const uploads = await result.current.hydratePreviewUploads(uploadRefs, [], () => {});

    expect(uploads).toEqual({});
    expect(hydrateUploads).not.toHaveBeenCalled();
    expect(prewarmUploads).not.toHaveBeenCalled();
  });
});

it("records operator intent even when the current value does not change", () => {
  const { result } = renderHook(() => useThemeDraft());
  act(() => result.current.markUserRole("chat_background_color"));
  expect(result.current.getDraft().setBy).toEqual({ chat_background_color: "operator" });
  act(() => result.current.markUserRole("not-a-role"));
  expect(result.current.getDraft().setBy).toEqual({ chat_background_color: "operator" });
});
