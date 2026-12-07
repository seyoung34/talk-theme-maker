import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AiBillingPopover } from "./AiBillingPopover";

describe("AiBillingPopover", () => {
  it("shows revision pricing and closes on Escape", async () => {
    render(<AiBillingPopover revision billing={{ credits: 3, generateCost: 2, revisionCost: 1, freeRevisionsPerJob: 2, freeRevisionsRemaining: 1 }} />);
    fireEvent.click(screen.getByRole("button", { name: "크레딧 및 사용 안내" }));
    expect(await screen.findByText("무료 수정 1회 남음")).toBeTruthy();
    expect(screen.getByText("보유 3크레딧")).toBeTruthy();
    expect(screen.getByText(/매일 1회 무료/)).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText("무료 수정 1회 남음")).toBeNull();
  });
});
