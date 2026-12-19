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
it("keeps initialRole selected on entry and preserves untouched mixed fill values when only borderWidth changes", async () => {
 const draft = source();
 draft.bubble.bodyStyle = {
  bubble_me_1: { fill: "#FFF5C0", borderColor: "#111111", borderWidth: 2 },
  bubble_you_2: { fill: "#FFFFFF", borderColor: "#111111", borderWidth: 2 },
 };
 const onApply = vi.fn(async () => {}), onClose = vi.fn();
 render(<BubbleBodyStylePanel draft={draft} initialRole="bubble_you_2" onApply={onApply} onClose={onClose} />);
 expect(screen.getByRole("button", { name: "상대 이어진 말풍선" }).getAttribute("aria-pressed")).toBe("true");
 expect(screen.getByRole("button", { name: "나의 첫 말풍선" }).getAttribute("aria-pressed")).toBe("false");
 fireEvent.click(screen.getByRole("button", { name: "나의 첫 말풍선" }));
 const fillInput = screen.getByLabelText("바탕색 HEX") as HTMLInputElement;
 expect(fillInput.placeholder).toBe("혼합");
 expect(fillInput.value).toBe("");
 expect((screen.getByLabelText("외곽선 HEX") as HTMLInputElement).value).toBe("#111111");
 fireEvent.change(screen.getByLabelText("외곽선 두께"), { target: { value: "4" } });
 fireEvent.click(screen.getByRole("button", { name: "적용" }));
 await waitFor(() => expect(onApply).toHaveBeenCalledWith(expect.objectContaining({
  bubble_me_1: { fill: "#FFF5C0", borderColor: "#111111", borderWidth: 4 },
  bubble_you_2: { fill: "#FFFFFF", borderColor: "#111111", borderWidth: 4 },
 })));
 expect(onClose).toHaveBeenCalled();
});
it("does not pollute touched fields when blurring an unchanged non-mixed HEX input", async () => {
 const draft = source();
 draft.bubble.bodyStyle = {
  bubble_me_1: { fill: "#FFF5C0", borderColor: "#111111", borderWidth: 2 },
  bubble_you_2: { fill: "#FFFFFF", borderColor: "#111111", borderWidth: 2 },
 };
 const onApply = vi.fn(async () => {}), onClose = vi.fn();
 render(<BubbleBodyStylePanel draft={draft} initialRole="bubble_you_2" onApply={onApply} onClose={onClose} />);
 const fillInput = screen.getByLabelText("바탕색 HEX") as HTMLInputElement;
 fireEvent.blur(fillInput, { target: { value: "#ffffff" } });
 fireEvent.click(screen.getByRole("button", { name: "나의 첫 말풍선" }));
 fireEvent.click(screen.getByRole("button", { name: "적용" }));
 await waitFor(() => expect(onApply).toHaveBeenCalledWith({
  bubble_me_1: { fill: "#FFF5C0", borderColor: "#111111", borderWidth: 2 },
  bubble_you_2: { fill: "#FFFFFF", borderColor: "#111111", borderWidth: 2 },
 }));
});
