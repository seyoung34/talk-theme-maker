import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import { ChatroomPreview } from "./ChatroomPreview";

const factory = vi.hoisted(() => vi.fn());
vi.mock("@/components/preview/factory/ChatroomPreview", () => ({
  ChatroomPreview: (props: unknown) => {
    factory(props);
    return <><button aria-label="이전 화면" /><div className="chatroom-inputbar__pill" data-testid="pill" /></>;
  },
}));
vi.mock("@/components/project/projectModel", () => ({ getResolvedColor: () => "#ffffff" }));

describe("ChatroomPreview adapter", () => {
  it("preserves navigation, input selection and current profile interpretation", () => {
    const onBack = vi.fn();
    const onSelectSlot = vi.fn();
    const props = {
      analysis: { resources: [{ role: "profile_image_1" }, { role: "chat_background" }] },
      slots: [{ role: "chat_input_background_color", id: "input" }],
      platform: "android", colors: {}, selections: {}, templateId: "basic",
      template: { defaults: { chatInputBackground: "#ffffff" } }, bubbleEdits: {}, onBack, onSelectSlot,
    } as unknown as ComponentProps<typeof ChatroomPreview>;
    render(<ChatroomPreview {...props} />);
    expect(factory.mock.lastCall?.[0].analysis.resources).toEqual([{ role: "chat_background" }]);
    expect(factory.mock.lastCall?.[0].iosInputBarAppearance).toBe(true);
    expect(screen.getByTestId("pill").parentElement?.style.getPropertyValue("--chat-input-color")).toBe("rgba(255, 255, 255, 0.78)");
    fireEvent.click(screen.getByLabelText("이전 화면"));
    expect(onBack).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByTestId("pill"));
    expect(onSelectSlot).toHaveBeenCalledWith("input");
  });
});
