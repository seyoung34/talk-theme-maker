import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { aiPromptTemplates } from "@/lib/theme/aiPromptTemplates";
import AiTemplateModal from "./AiTemplateModal";

it("previews public copy and hands off only the image source", () => {
  const onUse = vi.fn();
  const onClose = vi.fn();
  const template = { ...aiPromptTemplates[1], planDirection: "private-direction" };
  render(<AiTemplateModal template={template} onUse={onUse} onClose={onClose} />);
  expect(screen.getByRole("dialog")).toHaveTextContent(template.promptKo);
  expect(screen.getByRole("dialog")).toHaveTextContent("작은 도트");
  expect(screen.getByRole("dialog")).not.toHaveTextContent("private-direction");
  expect(screen.queryByRole("textbox")).toBeNull();
  fireEvent.click(screen.getByText("이 스타일 사용하기"));
  expect(onUse).toHaveBeenCalledWith({ image: screen.getByRole("img"), rect: expect.anything() });
  fireEvent.keyDown(document, { key: "Escape" });
  expect(onClose).toHaveBeenCalled();
});
