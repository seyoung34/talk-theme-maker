import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ProjectPreviewPanel } from "./ProjectPreviewPanel";

vi.mock("@/components/preview/ChatroomPreview", () => ({ ChatroomPreview: ({ onBack }: { onBack?: () => void }) => <button onClick={onBack}>back</button> }));
vi.mock("@/components/preview/CommonAssetsPreview", () => ({ CommonAssetsPreview: () => null }));
vi.mock("@/components/preview/PasscodePreview", () => ({ PasscodePreview: () => null }));
vi.mock("@/components/preview/ThemeScreensPreview", () => ({ ThemeScreensPreview: () => null }));

describe("preview navigation", () => {
  it("returns to tabs without selecting an editing slot", () => {
    const onNavigate = vi.fn();
    const onSelectSlot = vi.fn();
    render(<ProjectPreviewPanel analysis={{ summary: { platform: "android" } } as never} activeSection="chatroom" template={{} as never} templateId={"basic" as never} slots={[]} colors={{}} selections={{}} bubbleEdits={{}} selectedSlotId="selected" onSelectSlot={onSelectSlot} onNavigate={onNavigate} />);
    fireEvent.click(screen.getByText("back"));
    expect(onNavigate).toHaveBeenCalledWith("tabs");
    expect(onSelectSlot).not.toHaveBeenCalled();
  });
});
