import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlatformSwitchBlock } from "@/lib/theme/role/editorState";
import { PlatformToggle } from "./PlatformToggle";

afterEach(cleanup);

describe("PlatformToggle", () => {
  it("requests the other platform without changing its controlled selection", () => {
    const onChange = vi.fn();
    render(<PlatformToggle platform="ios" onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "iOS" }));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Android" }));
    expect(onChange).toHaveBeenCalledWith("android");
    expect(screen.getByRole("button", { name: "iOS" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("shows no hint and stays enabled when nothing blocks the switch", () => {
    render(<PlatformToggle platform="android" onChange={vi.fn()} />);
    expect((screen.getByRole("button", { name: "iOS" }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByRole("status")).toBeNull();
  });

  // 막힌 이유별 동작. 안내가 있는 이유와 비활성만 하는 이유를 구분한다.
  const cases: Array<[PlatformSwitchBlock, string | null]> = [
    ["system-template", "내 템플릿 저장 후 전환"],
    ["materialization-pending", "이미지 준비 중"],
    ["busy", null],
    ["not-ready", null],
    ["disabled", null],
  ];
  it.each(cases)("%s: 반대 플랫폼 버튼을 비활성으로 하고 클릭해도 전환을 요청하지 않는다", (reason, hint) => {
    const onChange = vi.fn();
    render(<PlatformToggle platform="android" blockReason={reason} onChange={onChange} />);
    const target = screen.getByRole("button", { name: "iOS" }) as HTMLButtonElement;
    expect(target.disabled).toBe(true);
    fireEvent.click(target);
    expect(onChange).not.toHaveBeenCalled();
    // 현재 선택은 흐려지지 않는다.
    expect((screen.getByRole("button", { name: "Android" }) as HTMLButtonElement).disabled).toBe(false);
    if (hint) expect(screen.getByRole("status").textContent).toBe(hint);
    else expect(screen.queryByRole("status")).toBeNull();
  });

  it("안내는 그룹에 aria-describedby로 연결된다", () => {
    render(<PlatformToggle platform="android" blockReason="system-template" onChange={vi.fn()} />);
    const group = screen.getByRole("group", { name: "편집 플랫폼" });
    expect(group.getAttribute("aria-describedby")).toBe(screen.getByRole("status").id);
  });
  it("한 화면에 토글이 둘 렌더돼도 id가 겹치지 않고 각 그룹이 자기 안내를 가리킨다", () => {
    const { container } = render(
      <>
        <PlatformToggle platform="android" blockReason="system-template" onChange={vi.fn()} />
        <PlatformToggle platform="android" blockReason="materialization-pending" size="touch" onChange={vi.fn()} />
      </>,
    );
    const ids = [...container.querySelectorAll("[id]")].map((node) => node.id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    const groups = screen.getAllByRole("group", { name: "편집 플랫폼" });
    const hints = screen.getAllByRole("status");
    expect(groups).toHaveLength(2);
    groups.forEach((group, index) => {
      const target = document.getElementById(group.getAttribute("aria-describedby")!);
      expect(target).toBe(hints[index]);
    });
    expect(hints.map((node) => node.textContent)).toEqual(["내 템플릿 저장 후 전환", "이미지 준비 중"]);
  });
});
