import { act, waitFor, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AiIntentCard } from "./AiIntentCard";
import { AiThread } from "./AiThread";
afterEach(cleanup);
it("shows change, preservation, reason and free credits with scoped actions", () => {
  const onConfirm = vi.fn(), onEdit = vi.fn(), onCancel = vi.fn();
  render(<AiIntentCard response={{ status: "confirm", options: ["character", "background"], suggested: ["character"], preserved: ["partner"], reason: "대상을 확인해 주세요", unsupported: [], wording: { character: "눈 색 바꾸기" } }} freeRemaining={1} onConfirm={onConfirm} onEdit={onEdit} onCancel={onCancel} />);
  expect(screen.getByText(/그대로 둘 항목: 상대/)).toBeTruthy();
  expect(screen.getByText(/무료 수정 1회/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "바꾸기" }));
  expect(onConfirm).toHaveBeenCalledWith(["character"]);
  fireEvent.click(screen.getByRole("button", { name: "요청 고치기" })); expect(onEdit).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "취소" })); expect(onCancel).toHaveBeenCalledOnce();
});
it("routes unsupported bubbles to the editor without paid confirmation", () => {
  const edit = vi.fn();
  render(<AiIntentCard response={{ status: "unsupported", unsupported: ["bubble"] }} onConfirm={vi.fn()} onEdit={vi.fn()} onCancel={vi.fn()} onBubbleEdit={edit} />);
  expect(screen.queryByRole("button", { name: "바꾸기" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "말풍선 슬롯 편집" }));
  expect(edit).toHaveBeenCalledOnce();
  expect(edit).toHaveBeenCalledWith();
  expect(screen.getByText(/크레딧은 차감되지/)).toBeTruthy();
});
it("keeps the initial request above later revisions", () => {
  render(<AiThread entries={[{ id: "1", at: "2026-12-18", kind: "user", text: "처음 요청" }, { id: "2", at: "2026-12-18", kind: "user", text: "수정 요청" }]} />);
  expect(screen.getByRole("log").textContent).toContain("처음 요청수정 요청");
});


it("prevents rapid confirmation and shows progress", () => {
 const confirm = vi.fn();
 render(<AiIntentCard response={{ status: "ready", targets: ["character"], preserved: [], wording: {} }} onConfirm={confirm} onEdit={vi.fn()} onCancel={vi.fn()} />);
 const button = screen.getByRole("button", { name: "바꾸기" });
 fireEvent.click(button); fireEvent.click(button);
 expect(confirm).toHaveBeenCalledOnce(); expect(button).toBeDisabled();
 expect(screen.getByText("요청 중…")).toBeTruthy();
});
it("offers recharge before a paid confirmation with insufficient balance", () => {
 render(<AiIntentCard response={{ status: "ready", targets: ["character"], preserved: [], wording: {} }} freeRemaining={0} cost={2} credits={1} onConfirm={vi.fn()} onEdit={vi.fn()} onCancel={vi.fn()} />);
 expect(screen.queryByRole("button", { name: "바꾸기" })).toBeNull();
 expect(screen.getByRole("link", { name: /크레딧 충전/ })).toHaveAttribute("href", "/credits");
});
it.each(["ambiguous", "multiple", "conflict", "partly-unsupported"])("translates internal reason %s", reason => {
 render(<AiIntentCard response={{ status: "confirm", reason, options: ["character"], suggested: [], preserved: [], unsupported: [], wording: {} }} onConfirm={vi.fn()} onEdit={vi.fn()} onCancel={vi.fn()} />);
 expect(screen.queryByText(reason)).toBeNull();
});


it("unlocks the same card when the confirmation returns false", async () => {
 const confirm = vi.fn().mockResolvedValue(false);
 render(<AiIntentCard response={{ status: "ready", targets: ["character"], preserved: [], wording: {} }} onConfirm={confirm} onEdit={vi.fn()} onCancel={vi.fn()} />);
 await act(async () => { fireEvent.click(screen.getByRole("button", { name: "바꾸기" })); });
 expect(screen.getByRole("button", { name: "바꾸기" })).toBeEnabled();
 fireEvent.click(screen.getByRole("button", { name: "바꾸기" }));
 await waitFor(() => expect(confirm).toHaveBeenCalledTimes(2));
});
it.each(["confirm", "ready"] as const)("unlocks a reused card when a new %s response arrives", status => {
 const response = { status: "ready" as const, targets: ["character" as const], preserved: [], wording: {} };
 const actions = { onConfirm: vi.fn(), onEdit: vi.fn(), onCancel: vi.fn() };
 const view = render(<AiIntentCard response={response} {...actions} />);
 fireEvent.click(screen.getByRole("button", { name: "바꾸기" }));
 expect(screen.getByRole("button", { name: "요청 중…" })).toBeDisabled();
 const next = status === "ready" ? { ...response } : { status: "confirm" as const, options: response.targets, suggested: response.targets, preserved: [], unsupported: [], wording: {}, reason: "multiple" };
 view.rerender(<AiIntentCard response={next} {...actions} />);
 fireEvent.click(screen.getByRole("button", { name: "바꾸기" }));
 expect(actions.onConfirm).toHaveBeenCalledTimes(2);
});
