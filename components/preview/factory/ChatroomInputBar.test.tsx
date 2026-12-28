import { fireEvent, render, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import { ChatroomInputBarV2 } from "./ChatroomPreview";

describe.each(["ios", "android"] as const)("input bar on %s", (platform) => {
  it("uses iOS artwork while retaining menu and send slot selection", () => {
    const onSelectSlot = vi.fn();
    const props = {
      platform, iosAppearance: true, inputBackground: "#88aacc", inputTextColor: "#111111",
      sendButtonColor: "#ffffff", sendIconColor: "#111111", menuButtonColor: "#ffffff", menuIconColor: "#111111",
      menuIconSlot: { id: "menu" }, sendSlot: { id: "send" }, sendIconSlot: { id: "send-icon" }, onSelectSlot,
    } as unknown as ComponentProps<typeof ChatroomInputBarV2>;
    const { container } = render(<ChatroomInputBarV2 {...props} />);
    const { getByLabelText } = within(container);
    expect(container.querySelector(".chatroom-inputbar__pill")).toHaveStyle({ backgroundColor: platform === "ios" ? "rgba(255, 255, 255, 0.16)" : "rgba(136, 170, 204, 0.78)" });
    expect(container.querySelector(".lucide-plus")).toHaveAttribute("stroke-width", "2.2");
    expect(container.querySelector(".lucide-smile")).toHaveAttribute("stroke-width", "2.1");
    const hash = container.querySelector(".lucide-hash")!;
    expect(hash).toHaveAttribute("stroke-width", "2.2");
    fireEvent.click(getByLabelText("이모지"));
    expect(onSelectSlot).toHaveBeenLastCalledWith("menu");
    fireEvent.click(hash);
    expect(onSelectSlot).toHaveBeenLastCalledWith("send-icon");
    fireEvent.click(getByLabelText(platform === "ios" ? "해시태그" : "보내기"));
    expect(onSelectSlot).toHaveBeenLastCalledWith("send");
  });
});
