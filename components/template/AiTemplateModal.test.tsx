import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AiTemplateModal from "@/components/template/AiTemplateModal";
import { aiPromptTemplates } from "@/lib/theme/aiPromptTemplates";
import { fetchAiEngineConfig } from "@/lib/theme/engineResult/client";

vi.mock("@/lib/theme/engineResult/client", () => ({
  fetchAiEngineConfig: vi.fn(),
}));

const mockedFetchConfig = vi.mocked(fetchAiEngineConfig);

describe("AiTemplateModal", () => {
  beforeEach(() => {
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: vi.fn(() => "blob:mock-ref-url"),
      revokeObjectURL: vi.fn(),
    });
    mockedFetchConfig.mockResolvedValue({
      engineConfigured: true,
      engineHost: "https://engine.example.com",
      billing: {
        generateCost: 1,
        revisionCost: 1,
        freeRevisionsPerJob: 1,
        freeRevisionsRemaining: 1,
        credits: 5,
      },
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("renders preview image, title, prefilled prompt, billing info, and action buttons", async () => {
    const template = aiPromptTemplates[0];
    render(
      <AiTemplateModal
        template={template}
        busy={false}
        error={null}
        onClose={vi.fn()}
        onGenerate={vi.fn(async () => true)}
        onEditPrompt={vi.fn()}
      />,
    );

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: template.title })).toBeInTheDocument();
    expect(screen.getByAltText(`${template.title} 스타일 미리보기`)).toHaveAttribute("src", template.thumbnail);
    expect(screen.getByLabelText("프롬프트")).toHaveValue(template.promptKo);
    expect(screen.getByRole("button", { name: "참고 사진 첨부 (0/4)" })).toBeEnabled();
    expect(screen.queryByText(/자동 환불/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "생성" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "입력창에서 편집" })).toBeEnabled();
    expect(await screen.findByText("생성 예상 1크레딧 · 보유 5크레딧")).toBeInTheDocument();
    expect(screen.queryByText(/자동 환불/)).not.toBeInTheDocument();
  });

  it("calls onGenerate with edited prompt and attached files", async () => {
    const template = aiPromptTemplates[0];
    const onGenerate = vi.fn(async () => true);
    const { container } = render(
      <AiTemplateModal
        template={template}
        busy={false}
        error={null}
        onClose={vi.fn()}
        onGenerate={onGenerate}
        onEditPrompt={vi.fn()}
      />,
    );

    const textarea = screen.getByLabelText("프롬프트");
    fireEvent.change(textarea, { target: { value: "삐뚤빼뚤한 손그림 고양이 테마" } });

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["img"], "cat.png", { type: "image/png" });
    fireEvent.change(fileInput, { target: { files: [file] } });

    expect(screen.getByAltText("cat.png")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "참고 사진 첨부 (1/4)" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "생성" }));
    await waitFor(() => {
      expect(onGenerate).toHaveBeenCalledWith({
        concept: "삐뚤빼뚤한 손그림 고양이 테마",
        files: [file],
        quality: 4,
        styleTemplateId: template.styleTemplateId,
      });
    });
  });

  it("hands edited prompt, files, and preview image source to onEditPrompt", () => {
    const template = aiPromptTemplates[1];
    const onEditPrompt = vi.fn();
    const { container } = render(
      <AiTemplateModal
        template={template}
        busy={false}
        error={null}
        onClose={vi.fn()}
        onGenerate={vi.fn(async () => true)}
        onEditPrompt={onEditPrompt}
      />,
    );

    const textarea = screen.getByLabelText("프롬프트");
    fireEvent.change(textarea, { target: { value: "픽셀 아트 토끼 테마" } });

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["img"], "rabbit.webp", { type: "image/webp" });
    fireEvent.change(fileInput, { target: { files: [file] } });

    fireEvent.click(screen.getByRole("button", { name: "입력창에서 편집" }));
    expect(onEditPrompt).toHaveBeenCalledTimes(1);
    const call = onEditPrompt.mock.calls[0][0];
    expect(call.template).toBe(template);
    expect(call.prompt).toBe("픽셀 아트 토끼 테마");
    expect(call.files).toEqual([file]);
    expect(call.source.image).toBe(screen.getByAltText(`${template.title} 스타일 미리보기`));
  });

  it("validates invalid file types and supports removing attachments", () => {
    const { container } = render(
      <AiTemplateModal
        template={aiPromptTemplates[0]}
        busy={false}
        error={null}
        onClose={vi.fn()}
        onGenerate={vi.fn(async () => true)}
        onEditPrompt={vi.fn()}
      />,
    );

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [new File(["x"], "bad.gif", { type: "image/gif" })] },
    });
    expect(screen.getByRole("alert")).toHaveTextContent("PNG, JPEG, WebP");

    const goodFile = new File(["x"], "ok.jpg", { type: "image/jpeg" });
    fireEvent.change(fileInput, { target: { files: [goodFile] } });
    expect(screen.getByAltText("ok.jpg")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "ok.jpg 제거" }));
    expect(screen.queryByAltText("ok.jpg")).not.toBeInTheDocument();
  });

  it("closes on Escape and shows credit recharge link when credits are insufficient", async () => {
    mockedFetchConfig.mockResolvedValue({
      engineConfigured: true,
      engineHost: "https://engine.example.com",
      billing: {
        generateCost: 2,
        revisionCost: 1,
        freeRevisionsPerJob: 1,
        freeRevisionsRemaining: 1,
        credits: 0,
      },
    });
    const onClose = vi.fn();
    render(
      <AiTemplateModal
        template={aiPromptTemplates[0]}
        busy={false}
        error={null}
        onClose={onClose}
        onGenerate={vi.fn(async () => true)}
        onEditPrompt={vi.fn()}
      />,
    );

    expect(await screen.findByText("생성 예상 2크레딧 · 보유 0크레딧")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "크레딧 충전" })).toHaveAttribute("href", "/credits?entry=ai_template_modal");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("locks body scroll, moves initial focus to textarea, and restores both on unmount", () => {
    const trigger = document.createElement("button");
    trigger.textContent = "열기";
    document.body.appendChild(trigger);
    trigger.focus();
    document.body.style.overflow = "auto";

    const view = render(
      <AiTemplateModal
        template={aiPromptTemplates[0]}
        busy={false}
        error={null}
        onClose={vi.fn()}
        onGenerate={vi.fn(async () => true)}
        onEditPrompt={vi.fn()}
      />,
    );

    expect(document.body.style.overflow).toBe("hidden");
    expect(screen.getByLabelText("프롬프트")).toHaveFocus();

    view.unmount();
    expect(document.body.style.overflow).toBe("auto");
    expect(trigger).toHaveFocus();
    trigger.remove();
  });

  it("does not open the keyboard by focusing the textarea on touch layouts", () => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true })));
    render(<AiTemplateModal template={aiPromptTemplates[0]} busy={false} error={null} onClose={vi.fn()} onGenerate={vi.fn(async () => true)} onEditPrompt={vi.fn()} />);
    expect(screen.getByLabelText("프롬프트")).not.toHaveFocus();
    expect(screen.getByRole("dialog")).toContainElement(document.activeElement as HTMLElement);
  });

  it("does not close on Escape when suppressDismiss, busy, or defaultPrevented", () => {
    const onClose = vi.fn();
    const view = render(
      <AiTemplateModal
        template={aiPromptTemplates[0]}
        busy={false}
        suppressDismiss
        error={null}
        onClose={onClose}
        onGenerate={vi.fn(async () => true)}
        onEditPrompt={vi.fn()}
      />,
    );

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();

    view.rerender(
      <AiTemplateModal
        template={aiPromptTemplates[0]}
        busy
        suppressDismiss={false}
        error={null}
        onClose={onClose}
        onGenerate={vi.fn(async () => true)}
        onEditPrompt={vi.fn()}
      />,
    );
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();

    view.rerender(
      <AiTemplateModal
        template={aiPromptTemplates[0]}
        busy={false}
        suppressDismiss={false}
        error={null}
        onClose={onClose}
        onGenerate={vi.fn(async () => true)}
        onEditPrompt={vi.fn()}
      />,
    );
    const prevented = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    prevented.preventDefault();
    window.dispatchEvent(prevented);
    expect(onClose).not.toHaveBeenCalled();
  });
});
