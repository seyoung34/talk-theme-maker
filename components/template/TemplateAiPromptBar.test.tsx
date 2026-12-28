import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import TemplateAiPromptBar from "@/components/template/TemplateAiPromptBar";
import { aiPromptTemplates } from "@/lib/theme/aiPromptTemplates";
import { createAiJob } from "@/lib/theme/engineResult/client";
import { parseAiTemplateCards } from "./useAiTemplates";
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
  paragraphColor: "#1a1a1a",
  descriptionColor: "#666666",
  unreadColor: "#ff7246",
  chatInput: { inputBackground: "#ffffff", inputTextColor: "#000000", menuIconColor: "#000000", menuButtonColor: "#ffffff", sendButtonColor: "#ffffff", sendIconColor: "#000000" },
};

describe("TemplateAiPromptBar", () => {
  it.each([
    ["silly-doodle", "silly-doodle"], ["glossy-3d", "glossy-3d"], ["pixel", "pixel-art"],
    ["handdrawn", "wobbly-handdrawn"], ["paper", "soft-paper-cut"],
  ])("submits the latest %s selection with its reference to the jobs API", async (slug, styleTemplateId) => {
    const fetcher = vi.fn().mockResolvedValue(Response.json({ jobId: "job" }));
    vi.stubGlobal("fetch", fetcher);
    const [template] = parseAiTemplateCards({ templates: [{
      slug, styleTemplateId, title: slug, promptKo: "cat", subjectHighlight: "cat", thumbnailUrl: "/images/ai-templates/cat.webp",
    }] });
    const bar = (card: typeof template, revision: number) => (
      <TemplateAiPromptBar platform="ios" initialConcept="cat" busy={false} error={null} suggestions={[]}
        onConceptChange={vi.fn()} onOpenSuggestion={vi.fn()} templateSelection={{ template: card, revision }}
        onSubmit={async ({ files, ...input }) => {
          await createAiJob({ ...input, references: files });
          return false;
        }} />
    );
    const view = render(bar(aiPromptTemplates[1], 1));
    const file = new File(["cat"], "cat.png", { type: "image/png" });
    fireEvent.change(view.container.querySelector("input")!, { target: { files: [file] } });
    view.rerender(bar(template, 2));
    await waitFor(() => expect(screen.getByAltText(slug)).toBeVisible());
    fireEvent.click(screen.getByRole("button", { name: "AI로 테마 만들기" }));
    const [url, { body }] = fetcher.mock.calls[0];
    expect(url).toBe("/api/ai/jobs");
    expect(body.getAll("styleTemplateId")).toEqual([styleTemplateId]);
    expect(body.get("references").name).toBe(file.name);
  });

  it("uses one fixed placeholder and keeps errors in the page flow", () => {
    render(<TemplateAiPromptBar platform="ios" busy={false} error="생성 실패" suggestions={[]} onConceptChange={vi.fn()} onSubmit={vi.fn()} onOpenSuggestion={vi.fn()} />);
    expect(screen.getByRole("textbox")).toHaveAttribute("placeholder", "분위기나 스타일을 적거나 사진 1장을 넣어 보세요");
    // 떠 있는 알림은 좁은 화면에서 입력창을 가린다.
    expect(screen.getByRole("alert").className).not.toContain("fixed");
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
    view.rerender(<TemplateAiPromptBar {...props} initialConcept="봄 고양이" />);
    expect(onConceptChange).toHaveBeenCalledExactlyOnceWith("봄 고양이");
  });

  it("keeps text and photos through style changes and supplies a photo-only concept", async () => {
    const onSubmit = vi.fn(() => false);
    const bar = (revision: number) => <TemplateAiPromptBar platform="ios" busy={false} error={null} suggestions={[]} onConceptChange={vi.fn()} onSubmit={onSubmit} onOpenSuggestion={vi.fn()} templateSelection={{ template: aiPromptTemplates[revision], revision }} />;
    const { rerender, container } = render(bar(0));
    const input = screen.getByRole("textbox");
    expect(input).toHaveFocus();
    expect(input).toHaveValue("");
    expect(input).toHaveAttribute("placeholder", "원하는 테마 설명이나 사진을 추가하세요");
    const submit = screen.getByRole("button", { name: "AI로 테마 만들기" });
    expect(submit).toBeDisabled();
    fireEvent.change(input, { target: { value: "토끼" } });
    const file = new File(["test"], "rabbit.png", { type: "image/png" });
    expect(screen.queryByText("첨부한 사진도 이 스타일로 새로 그려요")).not.toBeInTheDocument();
    fireEvent.change(container.querySelector("input")!, { target: { files: [file] } });
    expect(screen.getByText("첨부한 사진도 이 스타일로 새로 그려요")).toBeVisible();
    rerender(bar(1));
    expect(input).toHaveValue("토끼");
    expect(screen.getByAltText(file.name)).toBeVisible();
    fireEvent.change(input, { target: { value: " " } });
    fireEvent.click(submit);
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ files: [file], card: expect.objectContaining({ styleTemplateId: "pixel-art" }), styleTemplateId: "pixel-art", concept: "첨부한 사진의 캐릭터로 테마 만들어줘" }));
    fireEvent.click(screen.getByLabelText("스타일 제거"));
    expect(screen.queryByText("첨부한 사진도 이 스타일로 새로 그려요")).not.toBeInTheDocument();
    expect(screen.getByAltText(file.name)).toBeVisible();
    expect(submit).toBeEnabled();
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
    motionPreference.reduced = false;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([false, true])("flies the actual thumbnail unless reduced motion is enabled (%s)", (reduced) => {
    motionPreference.reduced = reduced;
    const flight = { cancel: vi.fn(), onfinish: null as (() => void) | null };
    const animate = vi.fn(() => flight);
    const original = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "animate");
    Object.defineProperty(HTMLImageElement.prototype, "animate", { configurable: true, value: animate });
    onTestFinished(() => {
      if (original) Object.defineProperty(HTMLImageElement.prototype, "animate", original);
      else Reflect.deleteProperty(HTMLImageElement.prototype, "animate");
    });
    vi.spyOn(HTMLImageElement.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(20, 500, 64, 64));
    const { container, unmount } = render(
      <TemplateAiPromptBar platform="ios" busy={false} error={null} suggestions={[]}
        onConceptChange={vi.fn()} onSubmit={vi.fn()} onOpenSuggestion={vi.fn()}
        templateSelection={{ template: aiPromptTemplates[0], revision: 1, source: new DOMRect(40, 100, 256, 256) }} />,
    );
    const card = screen.getByLabelText("스타일 제거").parentElement!;
    expect(card).toHaveClass("size-16", "sm:size-[72px]", "shrink-0");
    expect(card).not.toHaveClass("overflow-hidden");
    expect(card.parentElement).not.toHaveClass("overflow-hidden");
    expect(screen.getByAltText(aiPromptTemplates[0].title)).toBeInTheDocument();
    // 칩은 썸네일만 보여 주고 스타일 이름은 alt로만 남긴다.
    expect(screen.queryByText(aiPromptTemplates[0].title)).not.toBeInTheDocument();
    expect(animate).toHaveBeenCalledTimes(reduced ? 0 : 1);
    if (!reduced) {
      expect(animate).toHaveBeenCalledWith([
        { transform: "translate(20px, -400px) scale(4, 4)" }, { transform: "none" },
      ], expect.objectContaining({ duration: 380 }));
      expect(container.querySelector("[data-style-flight] img")).toBeTruthy();
      flight.onfinish?.();
    }
    expect(container.querySelector("[data-style-flight]")).toBeNull();
    unmount();
    expect(flight.cancel).toHaveBeenCalledTimes(reduced ? 0 : 1);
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
    expect(removeButton).toHaveClass("size-6", "after:size-11", "bg-black/70");
    expect(removeButton.parentElement).toHaveClass("size-16", "sm:size-[72px]");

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
