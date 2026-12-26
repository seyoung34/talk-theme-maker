import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { aiPromptTemplates } from "@/lib/theme/aiPromptTemplates";
import AiTemplateModal from "./AiTemplateModal";

it("previews public copy and hands off only the image source", () => {
  const onUse = vi.fn();
  const onClose = vi.fn();
  const template = { ...aiPromptTemplates[1], planDirection: "private-direction" };
  render(<AiTemplateModal template={template} trigger={document.createElement("button")} onUse={onUse} onClose={onClose} />);
  expect(screen.getByRole("dialog", { name: template.title })).not.toHaveTextContent("예시 테마");
  expect(screen.getByRole("dialog")).not.toHaveTextContent(template.promptKo);
  expect(screen.getByRole("img")).toHaveAttribute("src", template.thumbnail);
  expect(screen.getByRole("dialog")).not.toHaveTextContent("private-direction");
  expect(screen.queryByRole("textbox")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "이 스타일 사용하기" }));
  expect(onUse).toHaveBeenCalledWith({ image: screen.getByRole("img"), rect: expect.anything() });
  fireEvent.keyDown(document, { key: "Escape" });
  expect(onClose).toHaveBeenCalled();
});

it.each([
  ["handdrawn", "wobbly-handdrawn", /따뜻한 종이 질감.*포근한 분위기/],
  ["paper", "soft-paper-cut", /무광 색종이.*파스텔 톤/],
  ["pixel", "pixel-art", /네모난 색 조각.*말풍선도 각진 모양/],
  ["3d", "glossy-3d", /은은한 명암과 광택.*3D 오브젝트/],
  ["doodle", "silly-doodle", /어긋난 선.*재치 있는 분위기/],
] as const)("describes both %s and %s", (id, styleTemplateId, description) => {
  const props = { trigger: document.createElement("button"), onUse: vi.fn(), onClose: vi.fn() };
  const template = { ...aiPromptTemplates[0], id: "custom", styleTemplateId };
  const view = render(<AiTemplateModal {...props} template={template} />);
  expect(screen.getByRole("dialog")).toHaveAccessibleDescription(description);
  view.rerender(<AiTemplateModal {...props} template={{ ...template, id, styleTemplateId: undefined }} />);
  expect(screen.getByRole("dialog")).toHaveAccessibleDescription(description);
});

it("uses general guidance for an unknown style even on a built-in card", () => {
  const template = { ...aiPromptTemplates[0], id: "paper", styleTemplateId: "new-style" };
  render(<AiTemplateModal template={template} trigger={document.createElement("button")} onUse={vi.fn()} onClose={vi.fn()} />);
  expect(screen.getByRole("dialog")).toHaveAccessibleDescription(
    "미리보기의 선과 색감, 질감을 살려 그려요. 원하는 분위기에 맞춰 주제나 사진을 자유롭게 바꿔 보세요.",
  );
});

it.each(["Escape", "닫기"])("restores focus to the opening card on %s", async (action) => {
  render(<button>스타일 카드</button>);
  const trigger = screen.getByText<HTMLButtonElement>("스타일 카드");
  const modal = render(<AiTemplateModal template={aiPromptTemplates[0]} trigger={trigger} onUse={vi.fn()} onClose={() => modal.unmount()} />);
  if (action === "Escape") fireEvent.keyDown(document, { key: "Escape" });
  else fireEvent.click(screen.getByLabelText("닫기"));
  await waitFor(() => expect(trigger).toHaveFocus());
});
