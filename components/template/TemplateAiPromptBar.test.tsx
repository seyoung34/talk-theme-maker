import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TemplateAiPromptBar from "@/components/template/TemplateAiPromptBar";
import { aiPromptTemplates } from "@/lib/theme/aiPromptTemplates";
import type { TemplatePreviewVisual } from "@/lib/theme/systemTemplates/preview";

const motionPreference = vi.hoisted(() => ({ reduced: false }));
vi.mock("motion/react", async (original) => ({
  ...await original<typeof import("motion/react")>(),
  useReducedMotion: () => motionPreference.reduced,
}));

const dummyVisual: TemplatePreviewVisual = {
  platform: "ios",
  mainBackgroundColor: "#ffffff",
  mainHeaderColor: "#ffffff",
  mainHeaderForegroundColor: "#1a1a1a",
  bodyCellColor: "#ffffff",
  sectionTitleColor: "#666666",
  bodyCellBorderColor: "#e5e5e5",
  chatBackgroundColor: "#f5f5f5",
  tabBackgroundColor: "#ffffff",
  myBubbleFillColor: "#fee500",
  myBubbleTextColor: "#191600",
  friendBubbleFillColor: "#ffffff",
  friendBubbleTextColor: "#191600",
  titleColor: "#1a1a1a",
  descriptionColor: "#666666",
  unreadColor: "#ff7246",
};

describe("TemplateAiPromptBar", () => {
  it("shows the subject hint once and dismisses it on typing", () => {
    localStorage.removeItem("tt:subject-hint:v1");
    const props = { platform: "ios" as const, busy: false, error: null, suggestions: [], onConceptChange: vi.fn(), onSubmit: vi.fn(), onOpenSuggestion: vi.fn() };
    const view = render(<TemplateAiPromptBar {...props} templateSelection={{ template: aiPromptTemplates[0], revision: 1 }} />);
    expect(screen.getByText("주제만 바꿔 보세요")).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "a" });
    expect(screen.queryByText("주제만 바꿔 보세요")).toBeNull();
    view.unmount();
    render(<TemplateAiPromptBar {...props} templateSelection={{ template: aiPromptTemplates[1], revision: 2 }} />);
    expect(screen.queryByText("주제만 바꿔 보세요")).toBeNull();
  });
  it("fills a selected card, selects its subject and only submits plain input explicitly", async () => {
    const onSubmit = vi.fn(async () => false);
    const onConceptChange = vi.fn();
    const props = { platform: "ios" as const, busy: false, error: null, suggestions: [], onConceptChange, onSubmit, onOpenSuggestion: vi.fn() };
    const view = render(<TemplateAiPromptBar {...props} />);
    const template = aiPromptTemplates[0];
    view.rerender(<TemplateAiPromptBar {...props} templateSelection={{ template, revision: 1 }} />);
    const input = screen.getByRole("textbox") as HTMLTextAreaElement;
    await waitFor(() => expect(input).toHaveFocus());
    expect(input.value).toBe(template.promptKo);
    expect(input.value.slice(input.selectionStart, input.selectionEnd)).toBe(template.subjectHighlight);
    const mirror = view.container.querySelector(".tt-subject-mirror") as HTMLDivElement;
    expect(mirror.querySelector("mark")).toHaveTextContent(template.subjectHighlight);
    input.scrollTop = 24;
    input.scrollLeft = 8;
    fireEvent.scroll(input);
    expect(mirror.scrollTop).toBe(24);
    expect(mirror.scrollLeft).toBe(8);
    expect(screen.queryByText("프롬프트를 바꿨어요")).not.toBeInTheDocument();
    view.rerender(<TemplateAiPromptBar {...props} templateSelection={{ template, revision: 2 }} />);
    expect(screen.queryByText("프롬프트를 바꿨어요")).not.toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "AI로 테마 만들기" }));
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({ concept: template.promptKo, files: [], quality: 4, styleTemplateId: template.styleTemplateId });
  });

  it("preserves the original input when the same card is selected repeatedly", async () => {
    const props = { platform: "ios" as const, busy: false, error: null, suggestions: [], onConceptChange: vi.fn(), onSubmit: vi.fn(async () => false), onOpenSuggestion: vi.fn() };
    const view = render(<TemplateAiPromptBar {...props} initialConcept="내가 쓰던 문장" />);
    view.rerender(<TemplateAiPromptBar {...props} templateSelection={{ template: aiPromptTemplates[1], revision: 1 }} />);
    expect(screen.getByText("프롬프트를 바꿨어요")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "되돌리기" }));
    expect(screen.getByRole("textbox")).toHaveValue("내가 쓰던 문장");
    expect(props.onConceptChange).toHaveBeenLastCalledWith("내가 쓰던 문장");
    view.rerender(<TemplateAiPromptBar {...props} templateSelection={{ template: aiPromptTemplates[1], revision: 2 }} />);
    view.rerender(<TemplateAiPromptBar {...props} templateSelection={{ template: aiPromptTemplates[1], revision: 3 }} />);
    fireEvent.click(screen.getByRole("button", { name: "되돌리기" }));
    expect(screen.getByRole("textbox")).toHaveValue("내가 쓰던 문장");
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveFocus());
  });
  it("shows the same error again after a dismissed error is retried", async () => {
    const submit = vi.fn(async () => false);
    render(<TemplateAiPromptBar platform="ios" initialConcept="고양이" busy={false} error="생성 실패" suggestions={[]} onConceptChange={vi.fn()} onSubmit={submit} onOpenSuggestion={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "오류 알림 닫기" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "AI로 테마 만들기" }));
    await waitFor(() => expect(submit).toHaveBeenCalledOnce());
    expect(screen.getByRole("alert")).toHaveTextContent("생성 실패");
  });
  it("initializes the input and suggestions callback from the concept handoff once", () => {
    const onConceptChange = vi.fn();
    const props = { platform: "ios" as const, busy: false, error: null, suggestions: [], onConceptChange, onSubmit: vi.fn(async () => true), onOpenSuggestion: vi.fn() };
    const view = render(<TemplateAiPromptBar {...props} initialConcept="봄 고양이" />);
    expect(screen.getByRole("textbox", { name: "테마 컨셉" })).toHaveValue("봄 고양이");
    expect(screen.getByRole("region", { name: "한 줄로 테마 만들기" })).toBeInTheDocument();
    expect(screen.queryByText("한 줄로 만들기")).not.toBeInTheDocument();
    expect(screen.queryByText(/약 2분 걸리고/)).not.toBeInTheDocument();
    view.rerender(<TemplateAiPromptBar {...props} initialConcept="봄 고양이" />);
    expect(onConceptChange).toHaveBeenCalledExactlyOnceWith("봄 고양이");
  });
  beforeEach(() => {
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: vi.fn(() => "blob:mock-url"),
      revokeObjectURL: vi.fn(),
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("disables submit when empty and submits concept and files", async () => {
    const onSubmit = vi.fn(async () => true);
    const onConceptChange = vi.fn();

    render(
      <TemplateAiPromptBar
        platform="ios"
        busy={false}
        error={null}
        suggestions={[]}
        onConceptChange={onConceptChange}
        onSubmit={onSubmit}
        onOpenSuggestion={vi.fn()}
      />,
    );

    const submitBtn = screen.getByRole("button", { name: "AI로 테마 만들기" });
    expect(submitBtn).toBeDisabled();

    const textarea = screen.getByRole("textbox", { name: "테마 컨셉" });
    fireEvent.change(textarea, { target: { value: "치즈 고양이" } });
    expect(onConceptChange).toHaveBeenCalledWith("치즈 고양이");
    expect(submitBtn).not.toBeDisabled();

    expect(screen.queryByLabelText("생성 품질")).toBeNull();
    fireEvent.click(submitBtn);
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({ concept: "치즈 고양이", files: [], quality: 4 });
    });
    expect(textarea).toHaveValue("");
  });

  it("ignores Enter while IME is composing", () => {
    const onSubmit = vi.fn(async () => true);
    render(
      <TemplateAiPromptBar
        platform="android"
        busy={false}
        error={null}
        suggestions={[]}
        onConceptChange={vi.fn()}
        onSubmit={onSubmit}
        onOpenSuggestion={vi.fn()}
      />,
    );

    const textarea = screen.getByRole("textbox", { name: "테마 컨셉" });
    fireEvent.change(textarea, { target: { value: "고양이" } });
    fireEvent.keyDown(textarea, { key: "Enter", isComposing: true });
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.keyDown(textarea, { key: "Enter", isComposing: false });
    expect(onSubmit).toHaveBeenCalledWith({ concept: "고양이", files: [], quality: 4 });
  });

  it("rejects 5th file, >10MB file, and invalid file types with alert", () => {
    const { container } = render(
      <TemplateAiPromptBar
        platform="ios"
        busy={false}
        error={null}
        suggestions={[]}
        onConceptChange={vi.fn()}
        onSubmit={vi.fn(async () => true)}
        onOpenSuggestion={vi.fn()}
      />,
    );

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const validFiles = [1, 2, 3, 4].map(
      (n) => new File(["x"], `img${n}.png`, { type: "image/png" }),
    );
    fireEvent.change(fileInput, { target: { files: validFiles } });
    expect(screen.queryByRole("alert")).toBeNull();
    const removeButton = screen.getByRole("button", { name: "img1.png 제거" });
    expect(removeButton).toHaveClass("size-5", "bg-[#ef4444]");
    expect(removeButton).not.toHaveClass("size-11", "sm:size-5");

    const fifthFile = new File(["x"], "img5.png", { type: "image/png" });
    fireEvent.change(fileInput, { target: { files: [fifthFile] } });
    expect(screen.getByRole("alert")).toHaveTextContent("최대 4장");

    fireEvent.click(screen.getByRole("button", { name: "img1.png 제거" }));

    const hugeFile = new File(["x"], "huge.png", { type: "image/png" });
    Object.defineProperty(hugeFile, "size", { value: 11 * 1024 * 1024 });
    fireEvent.change(fileInput, { target: { files: [hugeFile] } });
    expect(screen.getByRole("alert")).toHaveTextContent("10MB");

    const badTypeFile = new File(["x"], "doc.txt", { type: "text/plain" });
    fireEvent.change(fileInput, { target: { files: [badTypeFile] } });
    expect(screen.getByRole("alert")).toHaveTextContent("PNG, JPEG, WebP");
  });

  it("renders suggestion chips and calls onOpenSuggestion on click", () => {
    const onOpenSuggestion = vi.fn();
    render(
      <TemplateAiPromptBar
        platform="ios"
        busy={false}
        error={null}
        suggestions={[{ id: "tpl-1", title: "멜론소다", visual: dummyVisual }]}
        onConceptChange={vi.fn()}
        onSubmit={vi.fn(async () => true)}
        onOpenSuggestion={onOpenSuggestion}
      />,
    );

    const chip = screen.getByRole("button", { name: /멜론소다/ });
    fireEvent.click(chip);
    expect(onOpenSuggestion).toHaveBeenCalledWith("tpl-1");
  });
});

it("keeps mobile Enter for a newline and submits with the button", () => {
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true })));
  const onSubmit = vi.fn(async () => true);
  render(<TemplateAiPromptBar platform="ios" busy={false} error={null} suggestions={[]} onConceptChange={vi.fn()} onSubmit={onSubmit} onOpenSuggestion={vi.fn()} />);
  const input = screen.getByRole("textbox", { name: "테마 컨셉" });
  fireEvent.change(input, { target: { value: "봄" } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(onSubmit).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "AI로 테마 만들기" }));
  expect(onSubmit).toHaveBeenCalledOnce();
  cleanup();
  vi.unstubAllGlobals();
});


describe("prompt arrival cancellation", () => {
  const props = { platform: "ios" as const, busy: false, error: null, suggestions: [], onConceptChange: vi.fn(), onSubmit: vi.fn(), onOpenSuggestion: vi.fn() };
  beforeEach(() => { motionPreference.reduced = false; vi.useFakeTimers(); });
  afterEach(() => { cleanup(); motionPreference.reduced = false; vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  const advance = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

  it("removes an in-flight particle overlay and keeps direct input after all old frames expire", async () => {
    const view = render(<TemplateAiPromptBar {...props} initialConcept="원문" />);
    view.rerender(<TemplateAiPromptBar {...props} templateSelection={{ template: aiPromptTemplates[0], revision: 1, origin: { x: 300, y: 500 } }} />);
    await advance(150);
    expect(document.querySelector(".tt-prompt-particles")).not.toBeNull();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "직접 입력" } });
    await advance(1000);
    expect(screen.getByRole("textbox")).toHaveValue("직접 입력");
    expect(document.querySelector(".tt-prompt-particles")).toBeNull();
  });

  it("retargets rapidly, preserves the original undo value, and cancels on undo", async () => {
    const view = render(<TemplateAiPromptBar {...props} initialConcept="원문" />);
    view.rerender(<TemplateAiPromptBar {...props} templateSelection={{ template: aiPromptTemplates[0], revision: 1 }} />);
    await advance(140);
    view.rerender(<TemplateAiPromptBar {...props} templateSelection={{ template: aiPromptTemplates[1], revision: 2 }} />);
    await advance(140);
    fireEvent.click(screen.getByRole("button", { name: "되돌리기" }));
    await advance(1000);
    expect(screen.getByRole("textbox")).toHaveValue("원문");
    expect(props.onConceptChange).toHaveBeenLastCalledWith("원문");
  });

  it("fills immediately without flight or streaming and selects after commit for reduced motion", async () => {
    motionPreference.reduced = true;
    const scrollIntoView = vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(() => {});
    render(<TemplateAiPromptBar {...props} templateSelection={{ template: aiPromptTemplates[1], revision: 1, origin: { x: 50, y: 50 } }} />);
    const input = screen.getByRole("textbox") as HTMLTextAreaElement;
    expect(input.value).toBe(aiPromptTemplates[1].promptKo);
    expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({ behavior: "instant", block: "center" });
    await advance(32);
    expect(input.value.slice(input.selectionStart, input.selectionEnd)).toBe(aiPromptTemplates[1].subjectHighlight);
    expect(document.querySelector(".tt-prompt-particles")).toBeNull();
    expect(document.querySelector(".tt-prompt-catch")).toBeNull();
  });

  it("keeps direct input when the OS motion preference changes after selection", async () => {
    const selection = { template: aiPromptTemplates[0], revision: 1 };
    const view = render(<TemplateAiPromptBar {...props} templateSelection={selection} />);
    await advance(1000);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "사용자 수정" } });
    motionPreference.reduced = true;
    view.rerender(<TemplateAiPromptBar {...props} templateSelection={selection} />);
    await advance(1000);
    expect(screen.getByRole("textbox")).toHaveValue("사용자 수정");
    expect(props.onConceptChange).toHaveBeenLastCalledWith("사용자 수정");
    motionPreference.reduced = false;
    view.rerender(<TemplateAiPromptBar {...props} templateSelection={selection} />);
    await advance(1000);
    expect(screen.getByRole("textbox")).toHaveValue("사용자 수정");
  });

  it.each([
    { key: "c", ctrlKey: true },
    { key: "a", ctrlKey: true },
    { key: "c", metaKey: true },
    { key: "a", altKey: true },
  ])("keeps arrival running for modifier shortcut $key ($ctrlKey/$metaKey/$altKey)", async (shortcut) => {
    render(<TemplateAiPromptBar {...props} templateSelection={{ template: aiPromptTemplates[0], revision: 1, origin: { x: 50, y: 50 } }} />);
    await advance(150);
    fireEvent.keyDown(screen.getByRole("textbox"), shortcut);
    expect(document.querySelector(".tt-prompt-particles")).not.toBeNull();
    await advance(1000);
    expect(screen.getByRole("textbox")).toHaveValue(aiPromptTemplates[0].promptKo);
  });

  it("cleans an particle overlay and pending frames when unmounted", async () => {
    const view = render(<TemplateAiPromptBar {...props} templateSelection={{ template: aiPromptTemplates[0], revision: 1, origin: { x: 50, y: 50 } }} />);
    await advance(150);
    expect(document.querySelector(".tt-prompt-particles")).not.toBeNull();
    view.unmount();
    await advance(1000);
    expect(document.querySelector(".tt-prompt-particles")).toBeNull();
  });
});

it("clears style selection on undo and after emptying the input", async () => {
  const onSubmit = vi.fn(async (input: { styleTemplateId?: string }) => { void input; return false; });
  const props = { platform: "ios" as const, busy: false, error: null, suggestions: [], onConceptChange: vi.fn(), onSubmit, onOpenSuggestion: vi.fn() };
  const view = render(<TemplateAiPromptBar {...props} initialConcept="original" />);
  view.rerender(<TemplateAiPromptBar {...props} initialConcept="original" templateSelection={{ template: aiPromptTemplates[0], revision: 1 }} />);
  fireEvent.click(screen.getByRole("button", { name: "되돌리기" }));
  fireEvent.click(screen.getByRole("button", { name: "AI로 테마 만들기" }));
  expect(onSubmit.mock.calls[0][0]).not.toHaveProperty("styleTemplateId");
  view.rerender(<TemplateAiPromptBar {...props} templateSelection={{ template: aiPromptTemplates[1], revision: 2 }} />);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "" } });
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "new concept" } });
  fireEvent.click(screen.getByRole("button", { name: "AI로 테마 만들기" }));
  expect(onSubmit.mock.calls[1][0]).not.toHaveProperty("styleTemplateId");
  cleanup();
});

it("applies promptOverride and files from templateSelection handoff", async () => {
  vi.stubGlobal("URL", {
    ...URL,
    createObjectURL: vi.fn(() => "blob:handoff-url"),
    revokeObjectURL: vi.fn(),
  });
  const onSubmit = vi.fn(async () => false);
  const props = { platform: "ios" as const, busy: false, error: null, suggestions: [], onConceptChange: vi.fn(), onSubmit, onOpenSuggestion: vi.fn() };
  const file = new File(["img"], "my-cat.png", { type: "image/png" });
  render(
    <TemplateAiPromptBar
      {...props}
      templateSelection={{
        template: aiPromptTemplates[0],
        revision: 1,
        promptOverride: "내 고양이 손그림 테마",
        files: [file],
      }}
    />,
  );
  await waitFor(() => expect(screen.getByRole("textbox")).toHaveValue("내 고양이 손그림 테마"));
  expect(screen.getByAltText("my-cat.png")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "AI로 테마 만들기" }));
  await waitFor(() => {
    expect(onSubmit).toHaveBeenCalledWith({
      concept: "내 고양이 손그림 테마",
      files: [file],
      quality: 4,
      styleTemplateId: aiPromptTemplates[0].styleTemplateId,
    });
  });
  cleanup();
  vi.unstubAllGlobals();
});
