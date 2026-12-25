// @vitest-environment happy-dom
import { act, renderHook } from "@testing-library/react";
import { useLayoutEffect } from "react";
import { describe, expect, it, vi } from "vitest";
import { useEditorNavigation } from "@/components/project/hooks/useEditorNavigation";
import { getSectionGroups, isSlotVisibleInGroup, isSlotVisibleInSection } from "@/components/project/projectModel";
import { getAuthoringSlots } from "@/lib/theme/project/authoringPolicy";
import { getThemeSlots } from "@/lib/theme/templates";

const slots = getThemeSlots("android");
const authoringSlots = getAuthoringSlots(slots, "android");

function setup(overrides: { viewportMode?: "desktop" | "mobile" | "pending"; memoryResetKey?: string } = {}) {
  const setMobileSheetSnap = vi.fn();
  const view = renderHook(
    (props: { memoryResetKey: string }) =>
      useEditorNavigation({
        slots,
        authoringSlots,
        adminCompatibilitySlots: [],
        viewportMode: overrides.viewportMode ?? "desktop",
        setMobileSheetSnap,
        memoryResetKey: props.memoryResetKey,
      }),
    { initialProps: { memoryResetKey: overrides.memoryResetKey ?? "a" } },
  );
  return { view, setMobileSheetSnap };
}

function firstSlotIn(section: Parameters<typeof isSlotVisibleInSection>[1], group: Parameters<typeof isSlotVisibleInGroup>[1]) {
  return authoringSlots.find((slot) => isSlotVisibleInSection(slot, section) && isSlotVisibleInGroup(slot, group));
}

describe("useEditorNavigation", () => {
  it("탐색 상태를 되돌리면 첫 커밋부터 편집 섹션과 프리뷰 섹션이 같다", () => {
    const committed: string[] = [];
    const { result } = renderHook(() => {
      const nav = useEditorNavigation({ slots, authoringSlots, adminCompatibilitySlots: [], viewportMode: "desktop", setMobileSheetSnap: vi.fn(), memoryResetKey: "a" });
      useLayoutEffect(() => { committed.push(`${nav.activeSection}/${nav.previewSection}`); });
      return nav;
    });
    act(() => result.current.restoreNavigation({ activeSection: "chatroom" }));
    expect(new Set(committed)).toEqual(new Set(["main/main", "chatroom/chatroom"]));
  });

  it("섹션을 바꾸면 그 섹션의 첫 그룹·첫 슬롯을 고르고 프리뷰 섹션도 따라간다", () => {
    const { view } = setup();
    act(() => view.result.current.selectSection("chatroom"));

    const nextGroups = getSectionGroups("chatroom", authoringSlots);
    expect(view.result.current.activeSection).toBe("chatroom");
    expect(view.result.current.previewSection).toBe("chatroom");
    expect(view.result.current.activeGroup).toBe(nextGroups[0]);
    const first = firstSlotIn("chatroom", nextGroups[0]);
    expect(view.result.current.selectedSlotId).toBe(first?.id);
    expect(view.result.current.selectionPulseKey).toBeGreaterThan(0);
  });

  it("떠났던 섹션으로 돌아오면 마지막으로 보던 그룹과 슬롯을 복원한다", () => {
    const { view } = setup();
    const chatGroups = getSectionGroups("chatroom", authoringSlots);
    expect(chatGroups.length).toBeGreaterThan(1);
    const secondGroup = chatGroups[1];

    act(() => view.result.current.selectSection("chatroom"));
    act(() => view.result.current.selectGroup(secondGroup));
    const rememberedSlotId = view.result.current.selectedSlotId;
    act(() => view.result.current.selectSection("main"));
    act(() => view.result.current.selectSection("chatroom"));

    expect(view.result.current.activeGroup).toBe(secondGroup);
    expect(view.result.current.selectedSlotId).toBe(rememberedSlotId);
  });

  it("memoryResetKey가 바뀌면 섹션·슬롯 기억을 비운다", () => {
    const { view } = setup();
    const chatGroups = getSectionGroups("chatroom", authoringSlots);
    act(() => view.result.current.selectSection("chatroom"));
    act(() => view.result.current.selectGroup(chatGroups[1]));
    act(() => view.result.current.selectSection("main"));
    view.rerender({ memoryResetKey: "b" });
    act(() => view.result.current.selectSection("chatroom"));

    expect(view.result.current.activeGroup).toBe(chatGroups[0]);
  });

  it("선택한 그룹이 현재 섹션에 없으면 첫 그룹으로 보정한다", () => {
    const { view } = setup();
    const mainGroups = getSectionGroups("main", authoringSlots);
    const foreign = getSectionGroups("chatroom", authoringSlots).find((group) => !mainGroups.includes(group))!;
    expect(foreign).toBeDefined();
    act(() => view.result.current.restoreNavigation({ activeGroup: foreign }));
    expect(view.result.current.activeGroup).toBe(mainGroups[0]);
  });

  it("그룹을 고르면 모바일에서만 시트를 half로 올린다", () => {
    const desktop = setup({ viewportMode: "desktop" });
    act(() => desktop.view.result.current.selectGroup(getSectionGroups("main", authoringSlots)[0]));
    expect(desktop.setMobileSheetSnap).not.toHaveBeenCalled();

    const mobile = setup({ viewportMode: "mobile" });
    act(() => mobile.view.result.current.selectGroup(getSectionGroups("main", authoringSlots)[0]));
    expect(mobile.setMobileSheetSnap).toHaveBeenCalledWith("half");
  });

  it("프리뷰에서 다른 섹션의 슬롯을 고르면 섹션·그룹을 그 슬롯이 보이는 곳으로 옮긴다", () => {
    const { view } = setup();
    const target = authoringSlots.find((slot) => slot.section !== "main" && slot.kind !== "color")!;
    act(() => view.result.current.selectPreviewSlot(target.id));

    expect(view.result.current.selectedSlotId).toBe(target.id);
    expect(view.result.current.previewSection).toBe(target.section);
    expect(view.result.current.activeSection).toBe(target.section);
    expect(view.result.current.activeGroup).toBe(target.group);
  });

  it("focusSlot은 로컬 리뷰를 닫고 선택을 바꾸며 pulse를 올린다", () => {
    const { view } = setup();
    act(() => view.result.current.setLocalReviewOpen(true));
    const before = view.result.current.selectionPulseKey;
    act(() => view.result.current.focusSlot(authoringSlots[1].id));

    expect(view.result.current.localReviewOpen).toBe(false);
    expect(view.result.current.selectedSlotId).toBe(authoringSlots[1].id);
    expect(view.result.current.selectionPulseKey).toBe(before + 1);

    act(() => view.result.current.focusSlot(undefined));
    expect(view.result.current.selectionPulseKey).toBe(before + 1);
  });

  it("모바일 슬롯 변경은 접힌 시트만 half로 올리고 이미 열린 시트는 그대로 둔다", () => {
    const { view, setMobileSheetSnap } = setup({ viewportMode: "mobile" });
    act(() => view.result.current.requestMobileSlotChange(authoringSlots[2]));
    const updater = setMobileSheetSnap.mock.calls.at(-1)![0] as (current: string) => string;
    expect(updater("collapsed")).toBe("half");
    expect(updater("full")).toBe("full");
  });

  it("restoreNavigation은 넘긴 필드만 되돌리고 선택은 항상 덮는다", () => {
    const { view } = setup();
    act(() => view.result.current.restoreNavigation({ activeSection: "chatroom", activeGroup: getSectionGroups("chatroom", authoringSlots)[0], selectedSlotId: authoringSlots[3].id }));
    expect(view.result.current.activeSection).toBe("chatroom");
    expect(view.result.current.selectedSlotId).toBe(authoringSlots[3].id);
    act(() => view.result.current.restoreNavigation({}));
    expect(view.result.current.activeSection).toBe("chatroom");
    expect(view.result.current.selectedSlotId === authoringSlots[3].id).toBe(false);
  });
});
