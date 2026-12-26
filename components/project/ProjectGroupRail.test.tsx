import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ProjectGroupRail } from "@/components/project/ProjectGroupRail";
import { getInitialSlotCandidateSelections } from "@/lib/theme/project/state";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";

/**
 * 레일은 **그릴 슬롯**과 **해석에 쓸 슬롯**을 따로 받는다.
 *
 * 원래는 하나만 받아 섹션·그룹으로 걸러진 배열을 그대로 해석에 넘겼다. 그래서 기준 슬롯이
 * 다른 그룹에 있으면 연동이 조용히 꺼졌다 — 읽지 않음 숫자(말풍선 그룹)는 채팅방
 * 배경색(배경 그룹)을 기준으로 삼는데, 말풍선 그룹을 보는 동안에는 배열에 배경색이 없었다.
 * 도메인 함수는 정상인데 화면만 기본값을 보여 주는 형태라 원인을 찾기 어려웠다.
 */
const slots = getThemeSlots("ios");
const template = getThemeTemplate("basic");
const selections = getInitialSlotCandidateSelections(slots, "basic", template);
const unread = slots.find((slot) => slot.role === "chat_unread_count_color")!;
const chatBackground = slots.find((slot) => slot.role === "chat_background_color")!;
const bubbleSlots = slots.filter((slot) => slot.section === "chatroom" && slot.group === "bubbles");

const compatibilitySlot = { ...bubbleSlots[0], id: "compatibility-slot", label: "호환 테스트 에셋" };

it("merges background color into one selected image row", () => {
  const image = slots.find((slot) => slot.role === "chat_background")!;
  const color = slots.find((slot) => slot.role === "chat_background_color")!;
  render(<ProjectGroupRail groups={[image.group]} activeGroup={image.group} onSelectGroup={vi.fn()} slots={[image, color]} allSlots={slots} selectedSlotId={color.id} uploads={{}} colors={{ [color.id]: "#123456" }} selections={{ ...selections, [image.id]: "__none__" }} templateId="basic" template={template} onSelectSlot={vi.fn()} />);
  expect(screen.queryByRole("button", { name: new RegExp(color.label) })).toBeNull();
  expect(screen.getByRole("button", { name: /채팅방 배경.*색상.*#123456/ })).toHaveAttribute("aria-pressed", "true");
});

it("hides each rail independently after its last scroll even while hovered", () => {
  vi.useFakeTimers();
  try {
    const { container } = renderRail(slots);
    const [groups, list] = container.querySelectorAll(".tt-rail-scroll");
    fireEvent.mouseEnter(list);
    expect(list).not.toHaveClass("tt-scrollbar-visible");
    fireEvent.scroll(groups);
    fireEvent.scroll(list);
    vi.advanceTimersByTime(500);
    fireEvent.scroll(list);
    vi.advanceTimersByTime(350);
    expect(groups).not.toHaveClass("tt-scrollbar-visible");
    expect(list).toHaveClass("tt-scrollbar-visible");
    vi.advanceTimersByTime(500);
    expect(list).not.toHaveClass("tt-scrollbar-visible");
  } finally {
    vi.useRealTimers();
  }
});

function renderRail(allSlots: typeof slots, compatibilitySlots = [] as typeof slots) {
  return render(
    <ProjectGroupRail
      groups={["bubbles"]}
      activeGroup="bubbles"
      onSelectGroup={vi.fn()}
      slots={bubbleSlots}
      compatibilitySlots={compatibilitySlots}
      allSlots={allSlots}
      uploads={{}}
      colors={{ [chatBackground.id]: "#111111" }}
      selections={selections}
      templateId="basic"
      template={template}
      onSelectSlot={vi.fn()}
    />,
  );
}

describe("ProjectGroupRail", () => {
  afterEach(cleanup);

  it("기준 슬롯이 다른 그룹에 있어도 연동 상태를 보여 준다", () => {
    // 읽지 않음 숫자는 고급 옵션이 아니라 기본 목록에 있다.
    expect(unread.optionLevel).not.toBe("advanced");
    renderRail(slots);
    expect(screen.getByText(/^연동 · /)).toBeTruthy();
    expect(within(screen.getByRole("button", { name: new RegExp(unread.label) })).getByText("자동")).toBeTruthy();
  });

  it("그릴 목록을 해석에 그대로 쓰면 연동이 꺼진다", () => {
    // 회귀했을 때 위 테스트가 왜 깨지는지 남겨 두는 대조군이다.
    renderRail(bubbleSlots);
    expect(screen.queryByText(/^연동 · /)).toBeNull();
    expect(within(screen.getByRole("button", { name: new RegExp(unread.label) })).queryByText("자동")).toBeNull();
  });

  it("호환 에셋은 기본 목록과 분리해 사용자가 열었을 때만 보인다", () => {
    renderRail(slots, [compatibilitySlot]);
    expect(screen.queryByText("호환 테스트 에셋")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /고급 호환 에셋/ }));
    expect(screen.getByText("호환 테스트 에셋")).toBeTruthy();
  });
});
