import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SaveTemplateDialog } from "./SaveTemplateDialog";

afterEach(cleanup);
const props = () => ({ activeUserTemplate: null, isSaving: false, mode: "saveAs" as const, name: "테마", onClose: vi.fn(), onModeChange: vi.fn(), onNameChange: vi.fn(), onSubmit: vi.fn() });

it("provides an accessible dialog, mobile input and Escape dismissal", async () => {
  const callbacks = props();
  render(<SaveTemplateDialog {...callbacks} />);
  expect(screen.getByRole("dialog", { name: "내 템플릿 저장" })).toBeInTheDocument();
  expect(screen.getByPlaceholderText("템플릿 이름")).toHaveClass("text-base", "sm:text-sm");
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  await waitFor(() => expect(callbacks.onClose).toHaveBeenCalledOnce());
});

it("keeps the dialog open while saving and prevents duplicate submission", async () => {
  const callbacks = props();
  render(<SaveTemplateDialog {...callbacks} isSaving />);
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  expect(callbacks.onClose).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "저장 중.." })).toBeDisabled();
});
