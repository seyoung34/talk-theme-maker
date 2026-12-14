import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useSlotEditorController } from "@/components/project/slot-editor/useSlotEditorController";
import { disabledImageCandidateId, getInitialSlotCandidateSelections } from "@/lib/theme/project/state";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";

const slots = getThemeSlots("android");
const template = getThemeTemplate("basic");
const selections = getInitialSlotCandidateSelections(slots, "basic", template);

function setup(role: string) {
  const slot = slots.find((item) => item.role === role)!;
  const calls: string[] = [];
  const handlers = {
    onColorChange: vi.fn(),
    onSelectCandidate: vi.fn(),
    onSelectAdminAsset: vi.fn(),
    onEditedUpload: vi.fn(() => { calls.push("upload"); }),
    onMarkersChange: vi.fn(() => { calls.push("markers"); }),
    onInsetsChange: vi.fn(() => { calls.push("insets"); }),
    onStretchChange: vi.fn(() => { calls.push("stretch"); }),
    onGeometryChange: vi.fn(() => { calls.push("geometry"); }),
  };
  const view = renderHook(() => useSlotEditorController(slot, { slots, uploads: {}, colors: {}, selections, adminAssets: [], templateId: "basic", template, ...handlers }));
  return { slot, calls, handlers, ...view };
}

describe("useSlotEditorController", () => {
  it.each(["android", "ios"] as const)("uses the selected catalog artwork for every bubble on %s", (platform) => {
    const platformSlots = getThemeSlots(platform);
    for (const role of ["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"]) {
      const slot = platformSlots.find((item) => item.role === role)!;
      const entry = { id: "catalog-choice", source: "template" as const, catalog: { previewUrl: "https://example.test/pudding.png" } as never };
      const handlers = { onColorChange: vi.fn(), onSelectCandidate: vi.fn(), onSelectAdminAsset: vi.fn(), onEditedUpload: vi.fn(), onMarkersChange: vi.fn(), onInsetsChange: vi.fn(), onStretchChange: vi.fn(), onGeometryChange: vi.fn() };
      const { result, unmount } = renderHook(() => useSlotEditorController(slot, { slots: platformSlots, uploads: { [slot.id]: [entry] }, colors: {}, selections: { [slot.id]: entry.id }, adminAssets: [], templateId: "basic", template, ...handlers }));
      expect(result.current.directEditableSourceFile).toBeNull();
      expect(result.current.editableSourceUrl).toBe("https://example.test/pudding.png");
      unmount();
    }
  });

  it("switches between uploaded artwork and the default source", () => {
    const slot = slots.find((item) => item.role === "bubble_me_1")!;
    const file = new File(["image"], "custom.png", { type: "image/png" });
    const entry = { id: "custom", source: "user" as const, file };
    const handlers = { onColorChange: vi.fn(), onSelectCandidate: vi.fn(), onSelectAdminAsset: vi.fn(), onEditedUpload: vi.fn(), onMarkersChange: vi.fn(), onInsetsChange: vi.fn(), onStretchChange: vi.fn(), onGeometryChange: vi.fn() };
    const { result, rerender } = renderHook(({ selected }) => useSlotEditorController(slot, { slots, uploads: { [slot.id]: [entry] }, colors: {}, selections: { ...selections, [slot.id]: selected }, adminAssets: [], templateId: "basic", template, ...handlers }), { initialProps: { selected: entry.id } });
    expect(result.current.directEditableSourceFile).toBe(file);
    rerender({ selected: selections[slot.id]! });
    expect(result.current.directEditableSourceFile).toBeNull();
    expect(result.current.editableSourceUrl).toBeTruthy();
  });
  describe.each(["android", "ios"] as const)("활성 에셋 1개를 편집창 소스로 읽는다 (%s)", (platform) => {
    const platformSlots = getThemeSlots(platform);
    const platformSelections = getInitialSlotCandidateSelections(platformSlots, "basic", template);
    const handlers = { onColorChange: vi.fn(), onSelectCandidate: vi.fn(), onSelectAdminAsset: vi.fn(), onEditedUpload: vi.fn(), onMarkersChange: vi.fn(), onInsetsChange: vi.fn(), onStretchChange: vi.fn(), onGeometryChange: vi.fn() };
    const slot = platformSlots.find((item) => item.role === "bubble_me_1")!;
    const peer = platformSlots.find((item) => item.role === "bubble_you_2")!;
    const defaultId = platformSelections[slot.id]!;
    const catalog = (url: string) => ({ previewUrl: url, selection: { kind: "catalog", assetId: url } }) as never;
    const recommended = { id: "admin:rec", source: "admin" as const, catalog: catalog("https://example.test/recommended.png") };
    const templateAsset = { id: "tpl:android-bubble-a", source: "template" as const, catalog: catalog("https://example.test/template.png") };
    const file = new File(["mine"], "mine.png", { type: "image/png" });
    const mine = { id: "mine", source: "user" as const, file };
    const uploads = { [slot.id]: [recommended, mine], [peer.id]: [templateAsset] };

    function render(selected: string, nextUploads: typeof uploads | Record<string, never[]> = uploads) {
      return renderHook(({ id }) => useSlotEditorController(slot, { slots: platformSlots, uploads: nextUploads as never, colors: {}, selections: { ...platformSelections, [slot.id]: id }, adminAssets: [], templateId: "basic", template, ...handlers }), { initialProps: { id: selected } });
    }

    it("추천·다른 슬롯의 템플릿 에셋·내 업로드·기본값 사이를 오가도 클릭한 것만 소스가 된다", () => {
      const { result, rerender } = render(recommended.id);
      expect(result.current.directEditableSourceFile).toBeNull();
      expect(result.current.editableSourceUrl).toBe("https://example.test/recommended.png");

      rerender({ id: templateAsset.id });
      expect(result.current.selectedUploadEntry).toBe(templateAsset);
      expect(result.current.directEditableSourceFile).toBeNull();
      expect(result.current.editableSourceUrl).toBe("https://example.test/template.png");

      rerender({ id: mine.id });
      expect(result.current.directEditableSourceFile).toBe(file);
      expect(result.current.editableSourceUrl).toBeUndefined();

      rerender({ id: defaultId });
      expect(result.current.selectedUploadEntry).toBeUndefined();
      expect(result.current.directEditableSourceFile).toBeNull();
      const defaultUrl = result.current.editableSourceUrl;
      expect(defaultUrl).toBeTruthy();
      expect(defaultUrl).not.toMatch(/recommended|template\.png/);

      rerender({ id: templateAsset.id });
      expect(result.current.editableSourceUrl).toBe("https://example.test/template.png");
    });

    it("활성 업로드에 아직 URL이 없어도 기본 후보 URL을 섞지 않는다", () => {
      const pending = { id: "tpl:pending", source: "template" as const, catalog: { selection: { kind: "catalog", assetId: "tpl:pending" } } as never };
      const { result } = render(pending.id, { [peer.id]: [pending] } as never);
      expect(result.current.selectedUploadEntry).toBe(pending);
      expect(result.current.directEditableSourceFile).toBeNull();
      expect(result.current.editableSourceUrl).toBeUndefined();
    });

    it("편집을 거친 업로드는 편집 전 원본을 소스로 쓴다", () => {
      const original = new File(["orig"], "orig.png", { type: "image/png" });
      const edited = { ...mine, imageEdit: { originalFile: original } as never };
      const { result } = render(mine.id, { [slot.id]: [edited] } as never);
      expect(result.current.directEditableSourceFile).toBe(original);
    });
  });

  it("말풍선 편집 적용은 geometry를 마지막에 써서 레거시 좌표 핸들러가 지우지 못하게 한다", () => {
    const { result, calls, handlers, slot } = setup("bubble_me_1");
    const file = new File(["x"], "a.png");
    result.current.applyBubbleEdit({
      editedFile: file,
      sourceFile: file,
      imageState: {} as never,
      geometry: {} as never,
      markers: {} as never,
      insets: {} as never,
      stretch: {} as never,
    });
    expect(calls).toEqual(["upload", "markers", "insets", "stretch", "geometry"]);
    expect(handlers.onEditedUpload).toHaveBeenCalledWith(slot, file, {}, file, undefined);
  });

  it("편집된 파일이 없으면 업로드 없이 좌표만 반영한다", () => {
    const { result, calls } = setup("bubble_me_1");
    result.current.applyBubbleEdit({ sourceFile: new File(["x"], "a.png"), imageState: {} as never, geometry: {} as never, markers: {} as never, insets: {} as never, stretch: {} as never });
    expect(calls).toEqual(["markers", "insets", "stretch", "geometry"]);
  });

  it("배경 짝 이미지 슬롯은 비활성 후보 카드를 만들지 않고, 다른 슬롯은 그대로 둔다", () => {
    const pair = setup("chat_background");
    expect(pair.result.current.candidates.some((candidate) => candidate.id === disabledImageCandidateId)).toBe(false);
    const splash = setup("splash");
    expect(splash.result.current.capabilities?.backgroundPair).toBeNull();
  });

  it("후보를 적용하면 일반 후보는 선택 핸들러로, 적용 알림을 한 번 보낸다", () => {
    const slot = slots.find((item) => item.role === "tab_icon_friends")!;
    const onSelectCandidate = vi.fn();
    const onCandidateApplied = vi.fn();
    const { result } = renderHook(() => useSlotEditorController(slot, { slots, uploads: {}, colors: {}, selections, adminAssets: [], templateId: "basic", template, onColorChange: vi.fn(), onSelectCandidate, onSelectAdminAsset: vi.fn(), onEditedUpload: vi.fn(), onMarkersChange: vi.fn(), onInsetsChange: vi.fn(), onStretchChange: vi.fn(), onGeometryChange: vi.fn() }, { onCandidateApplied }));
    const candidate = result.current.candidates[0];
    result.current.applyCandidate(candidate);
    expect(onSelectCandidate).toHaveBeenCalledWith(slot, candidate.id);
    expect(onCandidateApplied).toHaveBeenCalledTimes(1);
  });
});
