import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/preview/ChatroomPreview", () => ({ ChatroomPreview: () => <div data-testid="chatroom" /> }));
vi.mock("@/components/preview/CommonAssetsPreview", () => ({ CommonAssetsPreview: () => <div data-testid="common" /> }));
vi.mock("@/components/preview/PasscodePreview", () => ({ PasscodePreview: () => <div data-testid="passcode" /> }));
vi.mock("@/components/preview/ThemeScreensPreview", () => ({ ThemeScreensPreview: () => <div data-testid="screens" /> }));

import { ProjectPreviewPanel } from "@/components/project/ProjectPreviewPanel";
import type { ThemeSection } from "@/lib/theme/types";

afterEach(cleanup);

function renderPanel(activeSection: ThemeSection, deviceFrame?: boolean, platform: "android" | "ios" = "android") {
  const props = {
    analysis: { summary: { platform } },
    activeSection,
    template: {},
    templateId: "basic",
    slots: [],
    colors: {},
    selections: {},
    bubbleEdits: {},
    onSelectSlot: vi.fn(),
    ...(deviceFrame === undefined ? {} : { deviceFrame }),
  } as unknown as Parameters<typeof ProjectPreviewPanel>[0];
  return render(<ProjectPreviewPanel {...props} />);
}
const frames = (container: HTMLElement) => [...container.querySelectorAll("[data-preview-frame]")];

describe("ProjectPreviewPanel device frame", () => {
  it("is off by default: no frame and no container-type wrapper (existing markup)", () => {
    const { container } = renderPanel("main");
    expect(frames(container)).toHaveLength(0);
    expect(container.innerHTML).not.toContain("container-type");
  });

  it("keeps the unframed structure for every section", () => {
    for (const section of ["chatroom", "main", "tabs", "more", "passcode", "common"] as const) {
      const { container } = renderPanel(section);
      expect(frames(container)).toHaveLength(0);
      const id = section === "chatroom" || section === "passcode" || section === "common" ? section : "screens";
      expect(container.querySelector(`[data-testid=${id}]`)).not.toBeNull();
      cleanup();
    }
  });

  it("frames mobile preview sections and the main/tabs/more screens, labelled with the active platform", () => {
    const chat = renderPanel("chatroom", true, "ios");
    expect(frames(chat.container).map((node) => node.getAttribute("data-preview-frame"))).toEqual(["ios"]);
    expect(chat.container.querySelector("[data-preview-frame] [data-testid=chatroom]")).not.toBeNull();
    cleanup();
    for (const section of ["main", "tabs", "more"] as const) {
      const view = renderPanel(section, true, "android");
      // 채팅방은 항상 함께 렌더되는 숨김 레이어라 프레임이 2개(채팅방 + 해당 화면)다.
      expect(frames(view.container)).toHaveLength(2);
      expect(view.container.querySelector("[data-preview-frame] [data-testid=screens]")).not.toBeNull();
      cleanup();
    }
  });

  it("keeps the lock and common screens as they were", () => {
    for (const [section, id] of [["passcode", "passcode"], ["common", "common"]] as const) {
      const view = renderPanel(section, true);
      expect(view.container.querySelector(`[data-preview-frame] [data-testid=${id}]`)).toBeNull();
      expect(view.container.querySelector(`[data-testid=${id}]`)).not.toBeNull();
      // 채팅방 레이어만 프레임이다.
      expect(frames(view.container)).toHaveLength(1);
      // 크기 격리(container-type)도 숨겨진 채팅방 레이어에만 걸린다. 잠금·공통 래퍼의 레이아웃은 그대로다.
      expect(view.container.innerHTML.split("container-type").length - 1).toBe(1);
      cleanup();
    }
  });

  it("allows the framed lock shell and controls to extend beyond the preview box", () => {
    const { container } = renderPanel("passcode", true);
    expect(container.querySelector("aside")?.className).toContain("overflow-visible");
  });
});
