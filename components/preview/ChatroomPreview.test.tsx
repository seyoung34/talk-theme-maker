import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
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
  afterEach(cleanup);
  it.each(["ios", "android"])("preserves navigation, input selection and profile art on %s", platform => {
    const onBack = vi.fn();
    const onSelectSlot = vi.fn();
    const props = {
      analysis: { resources: [{ role: "profile_image_1" }, { role: "chat_background" }] },
      slots: [{ role: "chat_input_background_color", id: "input" }],
      platform, colors: {}, selections: {}, templateId: "basic",
      template: { defaults: { chatInputBackground: "#ffffff" } }, bubbleEdits: {}, onBack, onSelectSlot,
    } as unknown as ComponentProps<typeof ChatroomPreview>;
    render(<ChatroomPreview {...props} />);
    expect(factory.mock.lastCall?.[0].analysis.resources).toEqual(props.analysis.resources);
    expect(factory.mock.lastCall?.[0].iosInputBarAppearance).toBe(true);
    expect(screen.getByTestId("pill").parentElement?.style.getPropertyValue("--chat-input-color")).toBe(platform === "ios" ? "rgba(255, 255, 255, 0.16)" : "rgba(255, 255, 255, 0.78)");
    fireEvent.click(screen.getByLabelText("이전 화면"));
    expect(onBack).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByTestId("pill"));
    expect(onSelectSlot).toHaveBeenCalledWith("input");
  });
});
