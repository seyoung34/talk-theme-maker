import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { AiConsentDialog } from "./AiConsentDialog";

it("requires only transfer and retention consent and blocks repeat submission while saving", () => {
  const props = { error: null, onAccept: vi.fn(), onCancel: vi.fn() };
  const { rerender } = render(<AiConsentDialog {...props} saving={false} />);
  const submit = screen.getByRole("button", { name: "동의하고 계속" });
  expect(submit).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox"));
  expect(screen.getByLabelText(/외부 AI 모델 제공자.*보관되는 것에 동의합니다/)).toBeChecked();
  fireEvent.click(submit);
  expect(props.onAccept).toHaveBeenCalledOnce();
  rerender(<AiConsentDialog {...props} saving />);
  expect(submit).toBeDisabled();
});
