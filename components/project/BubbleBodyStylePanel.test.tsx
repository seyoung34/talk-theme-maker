import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { BubbleBodyStylePanel } from "./BubbleBodyStylePanel";
import { createEmptyRoleDraft } from "@/lib/theme/role/projection";
import { createBubbleFamilyDesignSpec } from "@/lib/theme/bubbleBuilder/geometry";
afterEach(cleanup);
const source = () => {
 const draft = createEmptyRoleDraft();
 draft.bubble.designs.bubble_me_1 = createBubbleFamilyDesignSpec("me");
 draft.bubble.designs.bubble_me_2 = createBubbleFamilyDesignSpec("me");
 draft.bubble.designs.bubble_you_2 = createBubbleFamilyDesignSpec("you");
 draft.bubble.designs.bubble_you_1 = createBubbleFamilyDesignSpec("you");
 return draft;
};
it("edits hex and copies the visible tone to the other side", async () => {
 const onApply = vi.fn(async () => {}), onClose = vi.fn();
 render(<BubbleBodyStylePanel draft={source()} onApply={onApply} onClose={onClose} />);
 fireEvent.click(screen.getByRole("button", { name: "상대 첫 말풍선" }));
 fireEvent.blur(screen.getByLabelText("바탕색 HEX"), { target: { value: "#123" } });
 expect(screen.queryByText("양쪽 같은 톤으로")).toBeNull();
 fireEvent.click(screen.getByRole("button", { name: "적용" }));
 await waitFor(() => expect(onApply).toHaveBeenCalledWith(expect.objectContaining({ bubble_me_1: { fill: "#112233" }, bubble_you_1: expect.objectContaining({ fill: "#112233" }) })));
 expect(onClose).toHaveBeenCalled();
});
it("resets overrides and keeps failed applies open", async () => {
 const draft = source(); draft.bubble.bodyStyle = { me: { fill: "#000000" } };
 const onApply = vi.fn(async () => { throw new Error("failed"); }), onClose = vi.fn();
 render(<BubbleBodyStylePanel draft={draft} onApply={onApply} onClose={onClose} />);
 fireEvent.click(screen.getByRole("button", { name: "AI 원본으로 되돌리기" }));
 await screen.findByRole("alert");
 expect(onApply).toHaveBeenCalledWith(undefined);
 expect(onClose).not.toHaveBeenCalled();
});
