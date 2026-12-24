import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MobileEditSheet, type MobileSheetSnap } from "@/components/project/MobileEditSheet";
import { mobileSheetLiveVar } from "@/components/project/mobileSheetLiveVar";

afterEach(cleanup);

function StatefulSheet({ onSnapChange = vi.fn() }: { onSnapChange?: (snap: MobileSheetSnap) => void }) {
  const [snap, setSnap] = useState<MobileSheetSnap>("collapsed");
  return (
    <MobileEditSheet
      snap={snap}
      onSnapChange={(nextSnap) => {
        setSnap(nextSnap);
        onSnapChange(nextSnap);
      }}
    >
      <div>편집 내용</div>
    </MobileEditSheet>
  );
}

describe("MobileEditSheet", () => {
  it("toggles from click and exposes its expanded state", async () => {
    const user = userEvent.setup();
    render(<StatefulSheet />);

    const handle = screen.getByRole("button", { name: "편집 패널 펼치기" });
    expect(handle).toHaveAttribute("aria-expanded", "false");
    expect(handle).toHaveAttribute("aria-controls");
    expect(document.getElementById(handle.getAttribute("aria-controls") ?? "")).toHaveClass("w-full", "min-w-0");

    await user.click(handle);

    expect(screen.getByRole("button", { name: "편집 패널 접기" })).toHaveAttribute("aria-expanded", "true");
  });

  it.each(["{Enter}", " "])("toggles from keyboard input %s", async (key) => {
    const onSnapChange = vi.fn();
    const user = userEvent.setup();
    render(<StatefulSheet onSnapChange={onSnapChange} />);

    const handle = screen.getByRole("button", { name: "편집 패널 펼치기" });
    handle.focus();
    await user.keyboard(key);

    expect(onSnapChange).toHaveBeenCalledWith("half");
  });

  it("settles a drag on the nearest snap instead of treating it as a tap", () => {
    const onSnapChange = vi.fn();
    render(<StatefulSheet onSnapChange={onSnapChange} />);

    // 접힌 상태에서의 탭은 "half"다. 드래그는 놓은 높이에서 가장 가까운 스냅으로 가야 한다.
    const handle = screen.getByRole("button", { name: "편집 패널 펼치기" });
    fireEvent.pointerDown(handle, { pointerId: 1, clientY: 600 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 400 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientY: 400 });

    expect(onSnapChange).toHaveBeenCalledTimes(1);
    expect(onSnapChange).not.toHaveBeenCalledWith("half");
  });

  it("steps down when Escape is pressed", async () => {
    const user = userEvent.setup();
    render(<StatefulSheet />);

    await user.click(screen.getByRole("button", { name: "편집 패널 펼치기" }));
    await user.keyboard("{Escape}");

    expect(screen.getByRole("button", { name: "편집 패널 펼치기" })).toHaveAttribute("aria-expanded", "false");
  });
});

it.each([true, false])("uses the visual viewport and cleans up listeners (AI: %s)", (aiMode) => {
  const viewport = new EventTarget() as EventTarget & { height: number; offsetTop: number };
  viewport.height = 500; viewport.offsetTop = 10;
  vi.stubGlobal("visualViewport", viewport);
  const remove = vi.spyOn(viewport, "removeEventListener");
  const { unmount } = render(<MobileEditSheet snap="half" aiMode={aiMode} onSnapChange={vi.fn()}><div /></MobileEditSheet>);
  expect(screen.getByRole("region")).toHaveStyle({ maxHeight: "440px" });
  unmount();
  expect(remove).toHaveBeenCalledTimes(2);
  vi.unstubAllGlobals();
});

describe("MobileEditSheet live drag isolation", () => {
  it("writes the live height to the target ref and reports dragging only at start and end", () => {
    const target = document.createElement("div");
    const onDraggingChange = vi.fn();
    const onSnapChange = vi.fn();
    render(
      <MobileEditSheet snap="collapsed" onSnapChange={onSnapChange} liveHeightTargetRef={{ current: target }} onDraggingChange={onDraggingChange}>
        <div />
      </MobileEditSheet>,
    );
    const handle = screen.getByRole("button", { name: "편집 패널 펼치기" });
    fireEvent.pointerDown(handle, { pointerId: 1, clientY: 600 });
    expect(onDraggingChange).not.toHaveBeenCalled();
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 500 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 400 });
    expect(target.style.getPropertyValue(mobileSheetLiveVar)).toMatch(/^min\(\d+px, calc\(var\(--tt-dvh\) \* 0\.5\)\)$/);
    expect(onDraggingChange).toHaveBeenCalledTimes(1);
    expect(onDraggingChange).toHaveBeenLastCalledWith(true);

    fireEvent.pointerUp(handle, { pointerId: 1, clientY: 400 });
    expect(target.style.getPropertyValue(mobileSheetLiveVar)).toBe("");
    expect(onDraggingChange).toHaveBeenCalledTimes(2);
    expect(onDraggingChange).toHaveBeenLastCalledWith(false);
    expect(onSnapChange).toHaveBeenCalledTimes(1);
  });

  it("does not report dragging for a plain tap", () => {
    const onDraggingChange = vi.fn();
    render(<MobileEditSheet snap="collapsed" onSnapChange={vi.fn()} liveHeightTargetRef={{ current: document.createElement("div") }} onDraggingChange={onDraggingChange}><div /></MobileEditSheet>);
    const handle = screen.getByRole("button", { name: "편집 패널 펼치기" });
    fireEvent.pointerDown(handle, { pointerId: 1, clientY: 600 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientY: 600 });
    expect(onDraggingChange).not.toHaveBeenCalled();
  });
});
