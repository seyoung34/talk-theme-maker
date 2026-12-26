import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { aiPromptTemplates } from "@/lib/theme/aiPromptTemplates";
import AiTemplateModal from "./AiTemplateModal";

it("previews public copy and hands off only the image source", () => {
  const onUse = vi.fn();
  const onClose = vi.fn();
  const template = { ...aiPromptTemplates[1], planDirection: "private-direction" };
  render(<AiTemplateModal template={template} trigger={document.createElement("button")} onUse={onUse} onClose={onClose} />);
  expect(screen.getByRole("dialog")).toHaveTextContent(template.promptKo);
  expect(screen.getByRole("dialog")).toHaveTextContent("작은 도트");
  expect(screen.getByRole("dialog")).not.toHaveTextContent("private-direction");
  expect(screen.queryByRole("textbox")).toBeNull();
  fireEvent.click(screen.getByText("이 스타일 사용하기"));
  expect(onUse).toHaveBeenCalledWith({ image: screen.getByRole("img"), rect: expect.anything() });
  fireEvent.keyDown(document, { key: "Escape" });
  expect(onClose).toHaveBeenCalled();
});

it.each(["Escape", "닫기"])("restores focus to the opening card on %s", async (action) => {
  render(<button>스타일 카드</button>);
  const trigger = screen.getByText<HTMLButtonElement>("스타일 카드");
  const modal = render(<AiTemplateModal template={aiPromptTemplates[0]} trigger={trigger} onUse={vi.fn()} onClose={() => modal.unmount()} />);
  if (action === "Escape") fireEvent.keyDown(document, { key: "Escape" });
  else fireEvent.click(screen.getByLabelText("닫기"));
  await waitFor(() => expect(trigger).toHaveFocus());
});
