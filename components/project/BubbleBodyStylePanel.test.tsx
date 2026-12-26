import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { BubbleBodyStylePanel } from "./BubbleBodyStylePanel";
import { recommendBubbleFills } from "@/lib/theme/paletteRecommendation";
import { createEmptyRoleDraft } from "@/lib/theme/role/projection";
import { createBubbleDecorationLayer, createBubbleFamilyDesignSpec, getBubbleTextColorForFill } from "@/lib/theme/bubbleBuilder/geometry";
afterEach(() => { cleanup(); window.localStorage.clear(); });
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
 fireEvent.click(screen.getByRole("button", { name: "AI 원본 복원" }));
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

/** happy-dom에는 canvas가 없어, 어느 canvas에 무엇을 그렸는지만 기록한다. */
function installCanvas() {
 const fills = new Map<string, string[]>();
 const contexts = new WeakMap<HTMLCanvasElement, unknown>();
 vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
  let context = contexts.get(this);
  if (!context) {
   const state: Record<string, unknown> = {};
   context = new Proxy(state, {
    get: (target, name: string) => name in target ? target[name] : () => {
     const role = this.dataset.role!;
     if (name === "fill") fills.set(role, [...(fills.get(role) ?? []), String(target.fillStyle)]);
    },
   });
   contexts.set(this, context);
  }
  return context as CanvasRenderingContext2D;
 } as unknown as typeof HTMLCanvasElement.prototype.getContext);
 return fills;
}

it("redraws only the selected role without encoding PNGs or re-decoding decorations, then frees bitmaps", async () => {
 const fills = installCanvas();
 const toBlob = vi.spyOn(HTMLCanvasElement.prototype, "toBlob");
 const toDataURL = vi.spyOn(HTMLCanvasElement.prototype, "toDataURL");
 const close = vi.fn();
 const decode = vi.fn(async () => ({ width: 50, height: 50, close }));
 vi.stubGlobal("createImageBitmap", decode);
 const draft = source();
 for (const role of ["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"] as const) draft.bubble.designs[role]!.design.decorations = [createBubbleDecorationLayer("a", "a.png")];
 draft.bubble.decorationSources.a = new File(["x"], "a.png");
 const onApply = vi.fn(async () => {});
 const view = render(<BubbleBodyStylePanel draft={draft} onApply={onApply} onClose={vi.fn()} />);
 // 썸네일 4개 + 큰 미리보기 1개
 await waitFor(() => expect([...fills.values()].flat()).toHaveLength(5));
 expect(decode).toHaveBeenCalledTimes(1);
 fills.clear();
 fireEvent.click(screen.getByRole("button", { name: "바탕색 선택" }));
 // 피커를 여는 것만으로는 아무 값도 바뀌지 않는다.
 const brightness = screen.getByRole("slider", { name: /밝기/ });
 for (const value of ["70", "50", "30"]) fireEvent.change(brightness, { target: { value } });
 const hex = () => (screen.getByLabelText("바탕색 HEX") as HTMLInputElement).value;
 const dragged = hex();
 // 같은 프레임의 연속 변경은 마지막 값만, 선택 role의 썸네일과 큰 미리보기에만 그린다.
 await waitFor(() => expect(fills.get("bubble_me_1")).toEqual([dragged, dragged]));
 expect([...fills.keys()]).toEqual(["bubble_me_1"]);
 expect(window.localStorage.getItem("talktheme:recent-colors")).toBeNull();
 fills.clear();
 fireEvent.change(screen.getByLabelText("외곽선 두께"), { target: { value: "3" } });
 await waitFor(() => expect(fills.get("bubble_me_1")).toEqual([dragged, dragged]));
 expect([...fills.keys()]).toEqual(["bubble_me_1"]);
 expect(decode).toHaveBeenCalledTimes(1);
 expect(toBlob).not.toHaveBeenCalled();
 expect(toDataURL).not.toHaveBeenCalled();
 expect(close).not.toHaveBeenCalled();
 const mint = recommendBubbleFills(draft.bubble.designs.bubble_me_1!.design.textColor).find((item) => item.label === "민트")!.color;
 // rAF를 기다리지 않고 바로 적용해도 마지막 값이 넘어간다.
 fireEvent.click(screen.getByRole("option", { name: "민트" }));
 fireEvent.click(screen.getByRole("button", { name: "적용" }));
 await waitFor(() => expect(onApply).toHaveBeenCalledWith({ bubble_me_1: { fill: mint, borderWidth: 3 } }));
 await waitFor(() => expect(window.localStorage.getItem("talktheme:recent-colors")).toBe(JSON.stringify([mint])));
 view.unmount();
 await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
 vi.restoreAllMocks();
 vi.unstubAllGlobals();
});

it("leaves mixed values untouched until the picker is actually manipulated", async () => {
 const draft = source();
 draft.bubble.bodyStyle = {
  bubble_me_1: { fill: "#FFFFFF", borderColor: "#111111", borderWidth: 2 },
  bubble_you_2: { fill: "#000000", borderColor: "#111111", borderWidth: 2 },
 };
 const onApply = vi.fn(async () => {});
 render(<BubbleBodyStylePanel draft={draft} initialRole="bubble_you_2" onApply={onApply} onClose={vi.fn()} />);
 fireEvent.click(screen.getByRole("button", { name: "나의 첫 말풍선" }));
 fireEvent.click(screen.getByRole("button", { name: "바탕색 선택" }));
 fireEvent.click(screen.getByRole("button", { name: "적용" }));
 await waitFor(() => expect(onApply).toHaveBeenLastCalledWith(draft.bubble.bodyStyle));
 // 대표 말풍선(검정)의 글자색이 읽히는 어두운 색을 추천한다.
 const mint = recommendBubbleFills(getBubbleTextColorForFill("#000000")).find((item) => item.label === "민트")!.color;
 // 추천 견본을 누르면 선택한 말풍선 전체에 적용된다.
 await waitFor(() => expect(screen.getByRole("button", { name: "바탕색 선택" })).toBeTruthy());
 fireEvent.click(screen.getByRole("option", { name: "민트" }));
 fireEvent.click(screen.getByRole("button", { name: "적용" }));
 await waitFor(() => expect(onApply).toHaveBeenLastCalledWith(expect.objectContaining({
  bubble_me_1: expect.objectContaining({ fill: mint }),
  bubble_you_2: expect.objectContaining({ fill: mint }),
 })));
});
it("keeps an invalid HEX value and explains it", () => {
 render(<BubbleBodyStylePanel draft={source()} onApply={vi.fn()} onClose={vi.fn()} />);
 const input = screen.getByLabelText("바탕색 HEX") as HTMLInputElement;
 fireEvent.change(input, { target: { value: "#12zz" } });
 fireEvent.blur(input);
 expect(input.value).toBe("#12zz");
 expect(screen.getByRole("alert").textContent).toContain("#RRGGBB");
});

it("steps the border width by 0.5 and locks the buttons at the limits", () => {
 const draft = source();
 draft.bubble.bodyStyle = { bubble_me_1: { borderWidth: 5.5 }, bubble_you_2: { borderWidth: 0 } };
 render(<BubbleBodyStylePanel draft={draft} onApply={vi.fn()} onClose={vi.fn()} />);
 const value = () => (screen.getByLabelText("외곽선 두께") as HTMLInputElement).value;
 const down = screen.getByRole("button", { name: "외곽선 두께 줄이기" }) as HTMLButtonElement;
 const up = screen.getByRole("button", { name: "외곽선 두께 늘리기" }) as HTMLButtonElement;
 fireEvent.click(up);
 expect(value()).toBe("6");
 expect(up.disabled).toBe(true);
 fireEvent.click(down);
 expect(value()).toBe("5.5");
 // 혼합 상태에서는 첫 선택 값을 기준으로 맞추고 양쪽 버튼을 모두 열어 둔다.
 cleanup();
 render(<BubbleBodyStylePanel draft={draft} onApply={vi.fn()} onClose={vi.fn()} />);
 fireEvent.click(screen.getByRole("button", { name: "상대 이어진 말풍선" }));
 expect(value()).toBe("");
 const mixedDown = screen.getByRole("button", { name: "외곽선 두께 줄이기" }) as HTMLButtonElement;
 expect(mixedDown.disabled).toBe(false);
 fireEvent.click(mixedDown);
 expect(value()).toBe("5");
});
