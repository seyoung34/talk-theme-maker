import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MobileScaledPreview } from "./MobileScaledPreview";

beforeEach(() => {
  // 컨테이너 크기를 알 수 없는 테스트 환경이라 scale은 1에 머문다. 그래서 기준 크기가 그대로 style에 나온다.
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} unobserve() {} });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** 기준 크기 박스(바깥 `relative` 안의 유일한 `absolute` 요소)의 style 폭·높이. */
function referenceSize(section: string, framed?: boolean) {
  const { container } = render(
    <MobileScaledPreview section={section} framed={framed}>
      <div />
    </MobileScaledPreview>,
  );
  const box = container.querySelector<HTMLElement>(".absolute")!;
  return { width: box.style.width, height: box.style.height };
}

describe("MobileScaledPreview framed", () => {
  const chatroom = { width: "310px", height: `${Math.round((310 * 2123) / 1080)}px` };
  const device = { width: "310px", height: `${Math.round((310 * 2340) / 1080)}px` };

  it("defaults to device framing and allows explicit unframed sizing", () => {
    expect(referenceSize("chatroom")).toEqual(device);
    expect(referenceSize("chatroom", false)).toEqual(chatroom);
    expect(referenceSize("main")).toEqual(device);
  });

  it("uses the device-frame ratio (1080x2340) for framed chatroom/main/tabs/more", () => {
    for (const section of ["chatroom", "main", "tabs", "more"]) {
      cleanup();
      expect(referenceSize(section, true)).toEqual(device);
    }
  });

  it("leaves lock and common screens at their existing sizes even when framed", () => {
    for (const section of ["passcode", "common"]) {
      cleanup();
      expect(referenceSize(section, true)).toEqual(referenceSize(section, false));
    }
    cleanup();
    expect(referenceSize("common", true)).not.toEqual(device);
  });
});
