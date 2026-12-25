import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MobileGroupSlotList } from "@/components/project/MobileGroupSlotList";
import { getInitialSlotCandidateSelections } from "@/lib/theme/project/state";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";

const slots = getThemeSlots("ios");
const template = getThemeTemplate("basic");
const selections = getInitialSlotCandidateSelections(slots, "basic", template);
const bubbleSlots = slots.filter((slot) => slot.section === "chatroom" && slot.group === "bubbles");
const compatibilitySlot = { ...bubbleSlots[0], id: "mobile-compatibility-slot", label: "모바일 호환 테스트 에셋" };

function renderList(selectedSlotId = bubbleSlots[0].id) {
  return render(
    <MobileGroupSlotList
      groups={["bubbles"]}
      activeGroup="bubbles"
      onSelectGroup={vi.fn()}
      slots={bubbleSlots}
      compatibilitySlots={[compatibilitySlot]}
      allSlots={slots}
      selectedSlotId={selectedSlotId}
      uploads={{}}
      colors={{}}
      selections={selections}
      templateId="basic"
      template={template}
      onSelectSlot={vi.fn()}
    />,
  );
}

describe("MobileGroupSlotList", () => {
  afterEach(cleanup);

  it("호환 에셋을 기본 슬롯 선택 목록과 분리한다", () => {
    renderList();
    fireEvent.click(screen.getByRole("button", { name: `${bubbleSlots[0].label} ${bubbleSlots.length + 1}개` }));

    expect(screen.queryByText("모바일 호환 테스트 에셋")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /고급 호환 에셋/ }));
    expect(screen.getByText("모바일 호환 테스트 에셋")).toBeTruthy();
  });

  it("선택 중인 호환 에셋을 다시 열면 해당 고급 영역을 펼친다", () => {
    renderList(compatibilitySlot.id);
    fireEvent.click(screen.getByRole("button", { name: /모바일 호환 테스트 에셋.*개/ }));

    expect(screen.getAllByText("모바일 호환 테스트 에셋")).toHaveLength(2);
  });

  it("선택한 요소는 체크 아이콘 없이 배경색으로만 표시한다", () => {
    renderList();
    fireEvent.click(screen.getByRole("button", { name: /개$/ }));
    const selected = screen.getAllByRole("button", { pressed: true }).find((button) => button.textContent?.includes(bubbleSlots[0].label))!;
    expect(selected.className).toContain("bg-[var(--tt-choice-slot-selected)]");
    expect(selected.querySelector(".lucide-check")).toBeNull();
    const other = screen.getAllByRole("button", { pressed: false })[0];
    expect(other.className).not.toContain("bg-[var(--tt-choice-slot-selected)]");
  });

  it("접히는 목록은 바로 조작할 수 없게 하고 전환이 끝나면 없앤다", async () => {
    renderList();
    const trigger = screen.getByRole("button", { name: /개$/ });
    fireEvent.click(trigger);
    const panel = screen.getByRole("button", { name: /고급 호환 에셋/ }).closest<HTMLElement>("[style]")!;
    expect(panel.hasAttribute("inert")).toBe(false);
    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(panel.hasAttribute("inert")).toBe(true);
    await waitFor(() => expect(panel.isConnected).toBe(false));
  });

  it("그룹 탭은 이동 표시기 하나로 선택을 나타낸다", () => {
    renderList();
    const active = screen.getByRole("button", { name: "말풍선" });
    expect(active.hasAttribute("data-indicator-active")).toBe(true);
    expect(active.parentElement!.querySelectorAll(".tt-group-indicator")).toHaveLength(1);
  });
});

describe("MobileGroupSlotList 슬롯 규칙(레일과 공유)", () => {
  afterEach(cleanup);
  const androidSlots = getThemeSlots("android");
  const androidSelections = getInitialSlotCandidateSelections(androidSlots, "basic", template);
  const renderAndroid = (groupSlots: typeof androidSlots, selectedSlotId?: string) => render(
    <MobileGroupSlotList
      groups={["background"]}
      activeGroup="background"
      onSelectGroup={vi.fn()}
      slots={groupSlots}
      allSlots={androidSlots}
      selectedSlotId={selectedSlotId}
      uploads={{}}
      colors={{}}
      selections={androidSelections}
      templateId="basic"
      template={template}
      onSelectSlot={vi.fn()}
    />,
  );

  it("탭 아이콘은 펼친 목록에서도 일반/선택됨 배지를 보여 준다", () => {
    const icons = androidSlots.filter((slot) => slot.role.startsWith("tab_icon_")).slice(0, 4);
    renderAndroid(icons, icons[0].id);
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`${icons[0].label}.*${icons.length}개`) }));
    const focused = icons.find((slot) => slot.role.endsWith("_focused"));
    expect(screen.getAllByText("일반").length).toBeGreaterThan(1);
    if (focused) expect(screen.getAllByText("선택됨").length).toBeGreaterThan(0);
  });

  it("배경 짝은 라벨의 이미지 접미사를 떼고 색상 슬롯 행과 선택기를 숨긴다", () => {
    const image = androidSlots.find((slot) => slot.role === "chat_background")!;
    const color = androidSlots.find((slot) => slot.role === "chat_background_color")!;
    renderAndroid([image, color], image.id);
    expect(screen.queryByRole("button", { name: /개$/ })).toBeNull();
    expect(screen.queryByText(color.label)).toBeNull();
  });

  it("배경 짝 색상 슬롯은 선택기가 열려도 목록과 개수에 들어가지 않는다", () => {
    const image = androidSlots.find((slot) => slot.role === "chat_background")!;
    const color = androidSlots.find((slot) => slot.role === "chat_background_color")!;
    const other = androidSlots.find((slot) => slot.role === "main_title_color")!;
    renderAndroid([image, color, other], other.id);
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`${other.label}.*2개`) }));
    expect(screen.queryByRole("button", { name: new RegExp(`^${color.label}`) })).toBeNull();
    expect(screen.getByText(image.label.replace(/ 이미지$/, ""))).toBeTruthy();
  });
});
