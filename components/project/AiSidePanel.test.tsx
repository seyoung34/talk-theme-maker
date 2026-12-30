import { aiPromptTemplates } from "@/lib/theme/aiPromptTemplates";
import { saveRequestPreview } from "./aiRequestPreview";
import { createBubbleFamilyDesignSpec } from "@/lib/theme/bubbleBuilder/geometry";
import { loadFixtureEngineResult } from "@/lib/theme/engineResult/client";
import { createEmptyRoleDraft } from "@/lib/theme/role/projection";
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiSidePanel, type AiSidePanelProps } from "./AiSidePanel";
import { useAiJob } from "@/components/project/hooks/useAiJob";
import type { EngineApplySummary } from "@/lib/theme/engineResult/applyToEditor";
import * as analytics from "@/lib/analytics/ga4";

afterEach(() => { vi.unstubAllEnvs(); });

it("shows the live template photo request before revision access is known", async () => {
  const { result } = renderHook(() => useAiJob({ enabled: false }));
  const close = vi.fn();
  vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 720, height: 360, close })));
  const drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/webp;base64,YQ==");
  try {
    await saveRequestPreview("live", [new File(["photo"], "cat.png")], aiPromptTemplates[0]);
    const concept = "첨부한 사진의 캐릭터로 테마 만들어줘";
    render(<AiSidePanel {...createProps()} aiJob={{ ...result.current, threadJobId: "live",
      submittedRequest: { concept, createdAt: "", mode: "create" },
      thread: [{ id: "first", kind: "user", text: concept, at: "" }],
    }} />);
    expect(screen.getByText(aiPromptTemplates[0].title)).toBeTruthy();
    expect(screen.getByAltText("참고 이미지 1").getAttribute("src")).toBe("data:image/webp;base64,YQ==");
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 144, 72);
    expect(close).toHaveBeenCalledOnce();
  } finally {
    sessionStorage.removeItem("talktheme:ai-request-previews:v1");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    cleanup();
  }
});

it.each(["desktop", "mobile"] as const)("restores the original request above revisions on %s", presentation => {
  const { result } = renderHook(() => useAiJob({ enabled: false }));
  const key = "talktheme:ai-request-previews:v1";
  sessionStorage.setItem(key, JSON.stringify([["restored", {
    card: { title: "픽셀", thumbnail: "/images/ai-templates/pixel.webp" },
    photos: ["data:image/webp;base64,YQ=="],
  }]]));
  try {
    render(<AiSidePanel {...createProps({ aiProject: {
      schema: 1, jobId: "restored", prompt: "고양이", baseline: {}, appliedRevision: 1, appliedAt: "",
      thread: [{ id: "rev", kind: "user", text: "배경 수정", at: "" }, { id: "old", kind: "result", text: "테마를 적용했어요.", at: "" }],
    } })} presentation={presentation} aiJob={{ ...result.current, config: { canRevise: true, engineConfigured: true, engineHost: null } }} />);
    const bubbles = document.querySelectorAll(".tt-ai-request-bubble");
    expect(bubbles[0].textContent).toBe("픽셀고양이");
    expect(bubbles[0].querySelectorAll("img")).toHaveLength(2);
    expect(bubbles[1].querySelector("img")).toBeNull();
    expect(screen.queryByText("테마를 적용했어요.")).toBeNull();
    expect(screen.queryByRole("button", { name: "되돌리기" })).toBeNull();
  } finally { sessionStorage.removeItem(key); cleanup(); }
});

it("looks up a public style from a restored job without a tab preview", async () => {
  const { result } = renderHook(() => useAiJob({ enabled: false }));
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ brief: { styleTemplateId: "pixel-art" } }))
    .mockResolvedValueOnce(Response.json({ templates: [{ slug: "pixel", title: "픽셀 그림", promptKo: "고양이", subjectHighlight: "고양이", thumbnailUrl: "/images/ai-templates/cat.webp", styleTemplateId: "pixel-art" }] }));
  vi.stubGlobal("fetch", fetcher);
  try {
    render(<AiSidePanel {...createProps({ aiProject: {
      schema: 1, jobId: "uncached", prompt: "고양이", baseline: {}, appliedRevision: 1, appliedAt: "",
    } })} aiJob={result.current} />);
    expect(await screen.findByText("픽셀 그림")).toBeTruthy();
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual(["/api/ai/jobs/uncached", "/api/ai-templates"]);
    expect(screen.queryByAltText(/참고 이미지/)).toBeNull();
  } finally { vi.unstubAllGlobals(); cleanup(); }
});

function emptyReport(): EngineApplySummary["report"] {
  const emptyImport = {
    uploads: 0,
    colors: 0,
    appDefault: 0,
    bubbleMaterial: 0,
    missing: [],
    lowContrastOverrides: [],
  };
  return {
    byPlatform: { ios: emptyImport, android: emptyImport },
    shared: [],
    needsResize: [],
    conflicts: [],
    missing: [],
    mergeConflicts: [],
    shadowedColors: 0, colorNotes: [],
  };
}

function createProps(overrides: Partial<Omit<AiSidePanelProps, "aiJob">> = {}): Omit<AiSidePanelProps, "aiJob"> {
  return {
    applying: false,
    bubbleFallback: null,
    lastSummary: null,
    onApplyEngineResult: vi.fn(async () => ({
      ok: true as const,
      summary: {
        name: "테스트 테마",
        bubbleFallback: null,
        unmapped: [],
        report: emptyReport(),
      },
    })),
    onRetryBubbleCompose: vi.fn(async () => ({ ok: true as const })),
    ...overrides,
  };
}

function AiSidePanelHarness(props: Omit<AiSidePanelProps, "aiJob">) {
  const aiJob = useAiJob({ panelOpen: true });
  return <AiSidePanel {...props} aiJob={{ ...aiJob, config: aiJob.config ?? { canRevise: true, engineConfigured: true, engineHost: null } }} />;
}

describe("AiSidePanel", () => {
  it.each(["light", "dark"] as const)("shows selectable background candidates in %s mode", async mode => {
    const { result } = renderHook(() => useAiJob({ enabled: false }));
    const fixture = loadFixtureEngineResult();
    const path = fixture.manifest.assets.find(asset => asset.kind === "background")!.path;
    const manifest = { ...fixture.manifest, plan: { ...fixture.manifest.plan, mode, backgroundDefault: "background-1" }, backgroundCandidates: [
      { id: "background-1", source: "code" as const, status: "ready" as const, assetPath: path },
      { id: "background-2", source: "ai" as const, status: "ready" as const, assetPath: path },
    ] };
    const select = vi.fn(async () => ({ ok: true as const }));
    const props = createProps({ aiProject: { schema: 1, jobId: manifest.jobId, appliedRevision: 1, baseline: {}, appliedAt: "", applied: { background: "background-1" } }, onSelectBackground: select });
    render(<AiSidePanel {...props} presentation="mobile" aiJob={{ ...result.current, staged: { source: "engine", jobId: manifest.jobId, title: "test", manifest, files: fixture.files } }} />);
    expect(screen.getByRole("button", { name: "코드 배경" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "AI 배경" }));
    await waitFor(() => expect(select).toHaveBeenCalledWith("background-2"));
  });

  it("shows a loading skeleton and blocks sending and applying while restoring", () => {
    const { result } = renderHook(() => useAiJob({ enabled: false }));
    const restore = { jobId: "job", status: "loading" as const, retry: vi.fn() };
    render(<AiSidePanel {...createProps()} aiJob={{ ...result.current, restore, restoring: true }} />);
    expect(screen.getByText("저장한 AI 에셋을 불러오는 중…")).toBeTruthy();
    expect(screen.queryByText("이미지 생성이 완료되면 바로 보여드릴게요.")).toBeNull();
    expect(document.querySelectorAll(".tt-ai-gallery-skeleton")).toHaveLength(3);
    fireEvent.change(screen.getByRole("textbox", { name: "테마 컨셉" }), { target: { value: "고양이" } });
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "생성 요청" }).disabled).toBe(true);
    const submit = vi.spyOn(result.current, "submit");
    fireEvent.keyDown(screen.getByRole("textbox", { name: "테마 컨셉" }), { key: "Enter" });
    expect(submit).not.toHaveBeenCalled();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "테마에 적용" }).disabled).toBe(true);
  });

  it("shows arrived assets and keeps skeletons for the rest", () => {
    const { result } = renderHook(() => useAiJob({ enabled: false }));
    const fixture = loadFixtureEngineResult();
    const slot = fixture.manifest.slots.ios.find(item => item.role === "tab_icon_friends" && "assetPath" in item) as { assetPath: string };
    vi.stubGlobal("URL", Object.assign(class extends URL {}, { createObjectURL: () => "blob:arrived", revokeObjectURL: () => {} }));
    const restore = { jobId: "job", status: "loading" as const, retry: vi.fn(), preview: { manifest: fixture.manifest, files: new Map([[slot.assetPath, new Blob(["x"])]]) } };
    render(<AiSidePanel {...createProps()} platform="ios" aiJob={{ ...result.current, restore, restoring: true }} />);
    expect(screen.getAllByRole("button", { name: /크게 보기/ }).length).toBeGreaterThan(0);
    expect(document.querySelectorAll(".tt-ai-gallery-skeleton").length).toBeGreaterThan(0);
    vi.unstubAllGlobals();
  });

  it("offers a retry when restoring failed", () => {
    const { result } = renderHook(() => useAiJob({ enabled: false }));
    const retry = vi.fn();
    render(<AiSidePanel {...createProps()} aiJob={{ ...result.current, restore: { jobId: "job", status: "error", retry } }} />);
    expect(screen.queryByText("이미지 생성이 완료되면 바로 보여드릴게요.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "다시 불러오기" }));
    expect(retry).toHaveBeenCalled();
  });

  it("shows AI background pending and failed states without failing the job", () => {
    const { result } = renderHook(() => useAiJob({ enabled: false }));
    const partial = { ready: [], files: new Map(), aiBackground: "pending" as const };
    const view = render(<AiSidePanel {...createProps()} aiJob={{ ...result.current, partial }} />);
    expect(screen.getByText("AI 배경 만드는 중")).toBeTruthy();
    view.rerender(<AiSidePanel {...createProps()} aiJob={{ ...result.current, partial: { ...partial, aiBackground: "failed" } }} />);
    expect(screen.getByText("AI 배경을 만들지 못했어요")).toBeTruthy();
  });
  it("shows the composed separated bubble in the gallery", async () => {
    const composer = await import("@/lib/theme/engineResult/compose/dom/composeEngineBubbles");
    const compose = vi.spyOn(composer, "composeEngineBubbles").mockResolvedValue({ ok: true, planned: { preset: "rounded" }, platforms: { ios: { bubbles: [{ role: "bubble_me_1", file: new File(["bubble"], "bubble.png") }] } }, diagnostics: [] } as never);
    const { result } = renderHook(() => useAiJob({ enabled: false }));
    const fixture = loadFixtureEngineResult();
    const staged = { source: "fixture" as const, jobId: fixture.manifest.jobId, title: "test", ...fixture, manifest: { ...fixture.manifest, bubbles: { ...fixture.manifest.bubbles, mode: "separated" as const } } };
    render(<AiSidePanel {...createProps()} aiJob={{ ...result.current, staged }} platform="ios" />);
    await waitFor(() => expect(screen.getByText("나의 첫 말풍선")).toBeTruthy());
    expect(compose).toHaveBeenCalled();
    compose.mockRestore();
  });
  it("does not report hidden mobile target selection and deduplicates visible selections", () => {
    vi.stubEnv("NEXT_PUBLIC_AI_FOLLOWUP_ENABLED", "true");
    const track = vi.spyOn(analytics, "trackAnalyticsEvent").mockImplementation(() => {});
    const { result } = renderHook(() => useAiJob({ enabled: false }));
    const props = createProps({ aiProject: { schema: 1, jobId: "j", appliedRevision: 1, baseline: {}, appliedAt: "" }, selectedSlot: { id: "background", role: "chat_background", kind: "image" } });
    const view = render(<AiSidePanel {...props} aiJob={{ ...result.current, config: { canRevise: true, engineConfigured: true, engineHost: null } }} analyticsVisible={false} />);
    expect(track).not.toHaveBeenCalled();
    view.rerender(<AiSidePanel {...props} aiJob={{ ...result.current, config: { canRevise: true, engineConfigured: true, engineHost: null } }} analyticsVisible />);
    view.rerender(<AiSidePanel {...props} aiJob={{ ...result.current, config: { canRevise: true, engineConfigured: true, engineHost: null } }} analyticsVisible />);
    expect(track).toHaveBeenCalledExactlyOnceWith("ai_edit_target_selected", { target: "background", source: "slot_click", supported: true });
    track.mockRestore();
  });
  it.each([true, false])("reports the first successful engine application with bubble fallback %s", async fallback => {
    const track = vi.spyOn(analytics, "trackAnalyticsEvent").mockImplementation(() => {});
    const { result } = renderHook(() => useAiJob({ enabled: false }));
    const fixture = loadFixtureEngineResult();
    const aiJob = { ...result.current, staged: { source: "engine" as const, jobId: `apply-${fallback}`, title: "test", ...fixture } };
    const props = createProps({ lastSummary: null });
    vi.mocked(props.onApplyEngineResult).mockResolvedValue({ ok: true, summary: { name: "test", report: emptyReport(), unmapped: [], bubbleFallback: fallback ? { issues: ["stub"], canRetry: true } : null } });
    render(<AiSidePanel {...props} aiJob={aiJob} platform="ios" />);
    fireEvent.click(screen.getByRole("button", { name: "테마에 적용" }));
    await waitFor(() => expect(track).toHaveBeenCalledWith("ai_result_applied", { platform: "ios", applied_revision: fixture.manifest.revision, has_bubble_fallback: fallback }));
    fireEvent.click(screen.getByRole("button", { name: "테마에 적용" }));
    await waitFor(() => expect(props.onApplyEngineResult).toHaveBeenCalledTimes(2));
    expect(result.current.thread.some(entry => entry.text === "테마를 적용했어요.")).toBe(false);
    expect(result.current.notice).toBeNull();
    expect(track.mock.calls.filter(([name]) => name === "ai_result_applied")).toHaveLength(1);
    track.mockRestore();
  });
  it.each(["safety", "engine", "network", null] as const)("shows a concept-safe fallback only for generation failure %s", async kind => {
    const { result } = renderHook(() => useAiJob({ enabled: false }));
    const aiJob = { ...result.current, error: "failed", generationFailure: kind ? { kind } : null, submittedRequest: { concept: "봄 고양이", createdAt: new Date().toISOString(), mode: "create" as const } };
    const view = render(<AiSidePanel {...createProps()} aiJob={{ ...aiJob, canRetry: true }} />);
    const link = screen.queryByRole("link", { name: "템플릿 둘러보기" });
    const retry = screen.queryByRole("button", { name: "재시도" });
    if (kind === "safety") {
      expect(screen.getByText(/저작권이나 안전 정책.*템플릿을 직접 편집/)).toBeTruthy();
      expect(retry).toBeNull();
    } else if (kind) expect(retry).toBeTruthy();
    if (kind === null) expect(link).toBeNull();
    else {
      expect(link?.getAttribute("href")).toBe(kind === "safety" ? "/template" : "/template?tab=ai&concept=%EB%B4%84+%EA%B3%A0%EC%96%91%EC%9D%B4&from=ai_failure");
      view.rerender(<AiSidePanel {...createProps()} aiJob={{ ...aiJob, isGenerating: true }} />);
      expect(screen.queryByRole("link", { name: "템플릿 둘러보기" })).toBeNull();
    }
  });
  it("uses maximum quality for a new request even after restoring lower quality", async () => {
    const { result } = renderHook(() => useAiJob({ enabled: false }));
    const submit = vi.fn(async () => true);
    const onPromptSubmit = vi.fn();
    render(<AiSidePanel {...createProps()} presentation="mobile" onPromptSubmit={onPromptSubmit} initialQuality={1} aiJob={{ ...result.current, submit, notice: "결과를 불러왔습니다. 확인해 주세요." }} />);
    expect(screen.queryByText(/결과를 불러왔습니다/)).toBeNull();
    const textarea = screen.getByRole("textbox", { name: "테마 컨셉" });
    expect(textarea.parentElement).toHaveClass("tt-ai-composer-bar");
    expect(screen.getByLabelText("참고 사진 첨부").parentElement?.parentElement).toBe(textarea.parentElement);
    fireEvent.change(textarea, { target: { value: "따뜻하게" } });
    fireEvent.click(screen.getByRole("button", { name: "생성 요청" }));
    await waitFor(() => expect(submit).toHaveBeenCalledWith(expect.objectContaining({ concept: "따뜻하게", quality: 4, mode: "create" })));
    expect(onPromptSubmit).toHaveBeenCalledOnce();
  });

  it("uses the compact red remove badge for reference photos", () => {
    const { result } = renderHook(() => useAiJob({ enabled: false }));
    const createObjectURL = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:photo");
    render(<AiSidePanel {...createProps()} presentation="mobile" aiJob={{ ...result.current, config: { canRevise: true, engineConfigured: true, engineHost: null } }} />);
    fireEvent.change(screen.getByLabelText("참고 사진 첨부"), {
      target: { files: [new File(["x"], "photo.png", { type: "image/png" })] },
    });

    try {
      const removeButton = screen.getByRole("button", { name: "photo.png 삭제" });
      expect(removeButton).toHaveClass("size-5", "bg-[#ef4444]");
      expect(removeButton).not.toHaveClass("size-11");
    } finally {
      createObjectURL.mockRestore();
    }
  });

  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/ai/config") {
          return new Response(JSON.stringify({ canRevise: true, engineConfigured: false, engineHost: null }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ error: "not mocked" }), { status: 500 });
      }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("hides the local fixture action in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    try {
      render(<AiSidePanelHarness {...createProps()} />);
      await waitFor(() => expect(fetch).toHaveBeenCalled());
      expect(screen.queryByRole("button", { name: "테스트 픽스처 불러오기" })).toBeNull();
    } finally { vi.unstubAllEnvs(); }
  });

  it("clears concept on submit, hides 4-phase pills, and auto-expands steps while running", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/ai/config") {
          return new Response(JSON.stringify({ canRevise: true, engineConfigured: true, engineHost: "engine.local" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === "/api/ai/jobs") {
          return new Response(JSON.stringify({ jobId: "job-1", created: true }), {
            status: 201,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.split("?")[0] === "/api/ai/jobs/job-1") {
          return new Response(
            JSON.stringify({
              id: "job-1",
              status: "running",
              done: false,
              steps: [
                { name: "planning", status: "skipped" },
                { name: "mascot-1", status: "running" },
                { name: "kit-1", status: "interrupted" },
              ],
              issues: [],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ error: "not mocked" }), { status: 500 });
      }),
    );

    const props = createProps();
    render(<AiSidePanelHarness {...props} />);

    const textarea = screen.getByLabelText("테마 컨셉") as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: "포근한 치즈 고양이" } });
    fireEvent.click(screen.getByRole("button", { name: "생성 요청" }));

    await waitFor(() => {
      expect(document.querySelector(".tt-ai-request-bubble")?.textContent).toBe("포근한 치즈 고양이");
    });
    await waitFor(() => {
      expect(textarea.value).toBe("");
    });

    const createCall = vi.mocked(fetch).mock.calls.find(([url]) => String(url) === "/api/ai/jobs");
    const body = createCall?.[1]?.body as FormData;
    expect(body.get("quality")).toBe("4");
    expect(await screen.findByText("캐릭터 v1 진행 중")).toBeTruthy();
    expect(screen.getByText("캐릭터 v1")).toBeTruthy();
    expect(screen.getByText("건너뜀")).toBeTruthy();
    expect(screen.getByText("중단")).toBeTruthy();

    // 4-phase pills (계획 / 캐릭터 / 키트 / 합성) are removed.
    expect(screen.queryByText("키트")).toBeNull();
    expect(screen.queryByText("합성")).toBeNull();

    // Steps list is expanded while generating.
    const headingButton = screen.getByRole("button", { name: /캐릭터 v1 진행 중/ });
    expect(headingButton.getAttribute("aria-expanded")).toBe("true");
  });

  it("keeps concept when submit fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/ai/config") {
          return new Response(JSON.stringify({ canRevise: true, engineConfigured: true, engineHost: "engine.local" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === "/api/ai/jobs") {
          return new Response(JSON.stringify({ error: "서버 오류" }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ error: "not mocked" }), { status: 500 });
      }),
    );

    const props = createProps();
    render(<AiSidePanelHarness {...props} />);

    const textarea = screen.getByLabelText("테마 컨셉") as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: "지워지면 안 됨" } });
    fireEvent.click(screen.getByRole("button", { name: "생성 요청" }));

    expect(await screen.findByText(/요청을 완료하지 못했어요/)).toBeTruthy();
    expect(textarea.value).toBe("지워지면 안 됨");
  });

  it("keeps bubble retry without undo", async () => {
    const summary: EngineApplySummary = {
      name: "고양이 테마",
      bubbleFallback: { issues: ["bubble edge failed"], canRetry: true },
      unmapped: [],
      report: {
        ...emptyReport(),
        conflicts: [
          {
            role: "main_background",
            active: { platform: "ios", assetPath: "a.png" },
            other: { platform: "android", assetPath: "b.png" },
          },
        ],
        missing: [{ platform: "ios", slotId: "ios-tab-call", role: "tab_icon_call", reason: "missing file" }],
      },
    };
    const props = createProps({
      bubbleFallback: summary.bubbleFallback,
      lastSummary: summary,
    });

    render(<AiSidePanelHarness {...props} />);

    fireEvent.click(screen.getByRole("button", { name: "말풍선 다시 합성" }));
    await waitFor(() => expect(props.onRetryBubbleCompose).toHaveBeenCalledTimes(1));

    expect(screen.queryByRole("button", { name: "되돌리기" })).toBeNull();
  });
});

describe("AI followup controls", () => {
  beforeEach(() => { vi.stubEnv("NEXT_PUBLIC_AI_FOLLOWUP_ENABLED", "true"); });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
  const ai = { schema: 1 as const, jobId: "20261204T010000Z-abcdef", appliedRevision: 1, baseline: {}, appliedAt: new Date().toISOString() };
  function props(slot: AiSidePanelProps["selectedSlot"]) { return createProps({ aiProject: ai, currentRoleDraft: createEmptyRoleDraft(), selectedSlot: slot, platform: "android", templateId: "basic", onPreviewRevision: vi.fn(), onApplyEngineRevision: vi.fn() }); }
  // @good-test 2026-12-18 로컬: lib/theme/engineResult/revisionSnapshot.ts의 실수를 잡아냈다.
  it("shows unsupported/direct guidance and allows removing the chip", () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ canRevise: true, engineConfigured: false, engineHost: null }))));
    render(<AiSidePanelHarness {...props({ id: "main", role: "main_background", kind: "image" })} />);
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
    expect(screen.getByPlaceholderText("무엇을 바꿀까요?")).toBeTruthy();
    expect(screen.queryByLabelText("참고 사진 첨부")).toBeNull();
    expect(screen.getByText(/홈 배경은 아직/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "수정 요청" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("테마 컨셉"), { target: { value: "더 둥글게" } });
    fireEvent.click(screen.getByRole("button", { name: "선택 해제" }));
    expect((screen.getByRole("button", { name: "수정 요청" }) as HTMLButtonElement).disabled).toBe(false);
  });
  it.each([["tab_icon_friends", "탭 아이콘"], ["theme_icon", "프로필"], ["passcode_background", "잠금 화면"]])("treats %s as an editable target chip", (role, label) => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ canRevise: true, engineConfigured: false, engineHost: null }))));
    render(<AiSidePanelHarness {...props({ id: "slot", role, kind: "image" })} />);
    expect(screen.getByText(label, { exact: false })).toBeTruthy();
    expect(screen.queryByText(/아직 말로 바꿀 수 없어요/)).toBeNull();
  });
  it.each(["ready", "nothing", "confirm"])("routes unselected requests through free dryRun: %s", async status => {
    const fetcher = vi.fn(async (input: unknown, init?: RequestInit) => {
      if (String(input).endsWith("/revisions")) {
        const body = JSON.parse(String(init?.body));
        return new Response(JSON.stringify(body.dryRun ? { status, targets: ["background"], preserved: [], wording: {}, reason: "대상 확인", options: ["background"], suggested: ["background"], unsupported: [] } : { status: "nothing", preserved: [] }));
      }
      return new Response(JSON.stringify({ canRevise: true, engineConfigured: true }));
    });
    vi.stubGlobal("fetch", fetcher);
    const original = props(undefined);
    render(<AiSidePanelHarness {...original} />);
    fireEvent.change(screen.getByLabelText("테마 컨셉"), { target: { value: "말풍선 따뜻하게" } });
    fireEvent.keyDown(screen.getByLabelText("테마 컨셉"), { key: "Enter" });
    await waitFor(() => expect(fetcher.mock.calls.some(call => String(call[0]).endsWith("/revisions"))).toBe(true));
    const revisionCalls = () => fetcher.mock.calls.filter(call => String(call[0]).endsWith("/revisions"));
    expect(JSON.parse(String(revisionCalls()[0][1]?.body)).dryRun).toBe(true);
    expect(JSON.parse(String(revisionCalls()[0][1]?.body)).instruction).toBe("말풍선 따뜻하게");
    await screen.findByRole("region", { name: "변경 의도 확인" });
    expect(revisionCalls()).toHaveLength(1);
    if (status !== "nothing") {
      await waitFor(() => expect(screen.getByRole("button", { name: "바꾸기" })).not.toBeDisabled());
      fireEvent.click(screen.getByRole("button", { name: "바꾸기" }));
      await waitFor(() => expect(revisionCalls()).toHaveLength(2));
      expect(JSON.parse(String(revisionCalls()[1][1]?.body)).confirmedKinds).toEqual(["background"]);
    }
  });
  // @good-test 2026-12-18 로컬: lib/theme/engineResult/revisionSnapshot.ts의 실수를 잡아냈다.
  it("renders confirm options with suggested targets checked", async () => {
    vi.stubGlobal("fetch", vi.fn(async input => new Response(JSON.stringify(String(input).endsWith("/revisions") ? { status: "confirm", reason: "ambiguous", options: ["character", "background"], suggested: ["character"], preserved: ["partner"], unsupported: [], wording: { character: "캐릭터 수정" } } : { canRevise: true, engineConfigured: true, engineHost: null }))));
    render(<AiSidePanelHarness {...props({ id: "bg", role: "chat_background", kind: "image" })} />);
    fireEvent.change(screen.getByLabelText("테마 컨셉"), { target: { value: "더 둥글게" } });
    fireEvent.click(screen.getByRole("button", { name: "수정 요청" }));
    await screen.findByText("이렇게 바꿀게요");
    await waitFor(() => expect((screen.getAllByRole("checkbox")[0] as HTMLInputElement).checked).toBe(true));
    expect((screen.getAllByRole("checkbox")[1] as HTMLInputElement).checked).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "취소" }));
    expect(screen.queryByText("이렇게 바꿀게요")).toBeNull();
  });
});

// @good-test 2026-12-05 로컬: lib/theme/project/state.ts의 실수를 잡아냈다.
it("compares a staged revision, applies it without offering undo", async () => {
  vi.stubEnv("NEXT_PUBLIC_AI_FOLLOWUP_ENABLED", "true");
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ canRevise: true, engineConfigured: false, engineHost: null }))));
  const fixture = await loadFixtureEngineResult();
  const hook = renderHook(() => useAiJob({ enabled: false, panelOpen: true }));
  const clearRevision = vi.fn();
  const apply = vi.fn(async () => ({ ok: true as const, summary: { report: emptyReport(), unmapped: [], name: "수정", bubbleFallback: null } }));
  const props = createProps({ aiProject: { schema: 1, jobId: fixture.manifest.jobId, appliedRevision: 1, baseline: {}, appliedAt: new Date().toISOString() }, currentRoleDraft: createEmptyRoleDraft(), platform: "android", templateId: "basic", onPreviewRevision: vi.fn(), onApplyEngineRevision: apply });
  const staged = { jobId: fixture.manifest.jobId, manifest: fixture.manifest, files: fixture.files, changedSlotIds: fixture.manifest.slots.android.filter(s => s.role === "chat_background").map(s => s.slotId), since: 1, revision: { id: "rev-2", state: "partial" as const, targets: ["background" as const], preserved: [], createdAt: new Date().toISOString(), imageCalls: 0, failures: [{ kind: "background" as const, whatKo: "배경 일부 실패" }], noticesKo: ["비교 안내"], baseManifestRevision: 1 } };
  const aiJob = { ...hook.result.current, config: { canRevise: true, engineConfigured: true, engineHost: null }, clearRevision, revisionPhase: { phase: "staged" as const, staged } };
  const rendered = render(<AiSidePanel {...props} aiJob={aiJob} />);
  await waitFor(() => expect(screen.getByRole("button", { name: "적용" })).toBeTruthy(), { timeout: 5000 });
  expect(screen.queryByRole("button", { name: "새 버전" })).toBeNull();
  expect(screen.getByText("일부 요소만 새 버전이에요.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "적용" }));
  await waitFor(() => expect(apply).toHaveBeenCalledWith(staged, { overwriteRoles: [] }));
  expect(clearRevision).toHaveBeenCalled();
  rendered.rerender(<AiSidePanel {...props} aiJob={{ ...aiJob, revisionPhase: { phase: "idle" } }} />);
  expect(screen.queryByRole("button", { name: /되돌리기/ })).toBeNull();
  cleanup(); vi.unstubAllGlobals();
});

it("does not resume an already running revision", () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ canRevise: true, engineConfigured: false }))));
  const hook = renderHook(() => useAiJob({ enabled: false }));
  const resumeRevision = vi.fn();
  const props = createProps({ aiProject: { schema: 1, jobId: "job", appliedRevision: 1, pendingRevisionId: "rev", baseline: {}, appliedAt: "" }, currentRoleDraft: createEmptyRoleDraft(), platform: "android", templateId: "basic", onPreviewRevision: vi.fn(), onApplyEngineRevision: vi.fn() });
  const aiJob = { ...hook.result.current, resumeRevision, revisionPhase: { phase: "downloading" as const } } as unknown as typeof hook.result.current;
  const view = render(<AiSidePanel {...props} presentation="mobile" aiJob={aiJob} />);
  expect(resumeRevision).not.toHaveBeenCalled();
  expect(view.container.firstElementChild).toHaveClass("tt-ai-drawer-mobile");
  cleanup(); vi.unstubAllGlobals();
});

it.each([false, true])("asks before applying a new result and honors choices: %s", async change => {
  const { result } = renderHook(() => useAiJob({ enabled: false }));
  const fixture = loadFixtureEngineResult();
  const staged = { source: "fixture" as const, jobId: fixture.manifest.jobId, title: "test", ...fixture };
  const props = createProps({ platform: "ios", templateId: "basic", currentRoleDraft: createEmptyRoleDraft(), onPreviewRevision: vi.fn() });
  vi.mocked(props.onApplyEngineResult)
    .mockResolvedValueOnce({ ok: false, reason: "comparison", comparisonRoles: ["chat_background_color", "chat_background"] })
    .mockResolvedValue({ ok: true, summary: { report: emptyReport(), unmapped: [], name: "test", bubbleFallback: null } });
  render(<AiSidePanel {...props} aiJob={{ ...result.current, staged }} />);
  fireEvent.click(screen.getByRole("button", { name: "테마에 적용" }));
  const color = await screen.findByRole("checkbox", { name: /직접 고친 색 1곳/ });
  expect(color).toBeChecked();
  expect(screen.getByRole("checkbox", { name: /직접 고친 이미지·요소 1곳/ })).not.toBeChecked();
  expect(props.onApplyEngineResult).toHaveBeenCalledTimes(1);
  if (change) { fireEvent.click(color); fireEvent.click(screen.getByRole("checkbox", { name: /직접 고친 이미지·요소 1곳/ })); }
  fireEvent.click(screen.getByRole("button", { name: "테마에 적용" }));
  await waitFor(() => expect(vi.mocked(props.onApplyEngineResult).mock.calls[1][2]).toMatchObject({ overwriteRoles: change ? ["chat_background"] : ["chat_background_color"] }));
});

it.each(["success", "autosave"] as const)("clears the comparison after %s so later edits require confirmation", async outcome => {
  const { result } = renderHook(() => useAiJob({ enabled: false }));
  const fixture = loadFixtureEngineResult();
  const staged = { source: "fixture" as const, jobId: fixture.manifest.jobId, title: "test", ...fixture };
  const props = createProps({ platform: "ios", templateId: "basic", currentRoleDraft: createEmptyRoleDraft() });
  const apply = vi.mocked(props.onApplyEngineResult);
  const comparison = { ok: false as const, reason: "comparison" as const, comparisonRoles: ["chat_background_color" as const, "chat_background" as const] };
  apply.mockResolvedValueOnce(comparison).mockResolvedValueOnce(outcome === "success" ? { ok: true, summary: { report: emptyReport(), unmapped: [], name: "test", bubbleFallback: null } } : { ok: false, reason: "autosave", applied: true }).mockResolvedValueOnce(comparison);
  render(<AiSidePanel {...props} aiJob={{ ...result.current, staged }} />);
  const button = screen.getByRole("button", { name: "테마에 적용" });
  fireEvent.click(button);
  const section = await screen.findByRole("region", { name: "직접 수정한 항목" });
  expect(section).toHaveFocus();
  expect(section.closest("footer")).not.toBeNull();
  fireEvent.click(screen.getByRole("checkbox", { name: /직접 고친 이미지·요소/ }));
  fireEvent.click(button);
  await waitFor(() => expect(screen.queryByRole("region", { name: "직접 수정한 항목" })).toBeNull());
  fireEvent.click(button);
  await screen.findByRole("region", { name: "직접 수정한 항목" });
  expect(apply.mock.calls[2][2]?.overwriteRoles).toBeUndefined();
  expect(screen.getByRole("checkbox", { name: /직접 고친 색/ })).toBeChecked();
  expect(screen.getByRole("checkbox", { name: /직접 고친 이미지·요소/ })).not.toBeChecked();
});

it.each(["draft", "platform", "template", "staged"] as const)("invalidates the comparison when %s changes", async change => {
  const { result } = renderHook(() => useAiJob({ enabled: false }));
  const fixture = loadFixtureEngineResult();
  const staged = { source: "fixture" as const, jobId: fixture.manifest.jobId, title: "test", ...fixture };
  const props = createProps({ platform: "ios", templateId: "basic", currentRoleDraft: createEmptyRoleDraft() });
  const apply = vi.mocked(props.onApplyEngineResult).mockResolvedValue({ ok: false, reason: "comparison", comparisonRoles: ["chat_background_color"] });
  const view = render(<AiSidePanel {...props} aiJob={{ ...result.current, staged }} />);
  fireEvent.click(screen.getByRole("button", { name: "테마에 적용" }));
  await screen.findByRole("region", { name: "직접 수정한 항목" });
  const patch = change === "draft" ? { currentRoleDraft: createEmptyRoleDraft() } : change === "platform" ? { platform: "android" as const } : change === "template" ? { templateId: undefined } : {};
  view.rerender(<AiSidePanel {...props} {...patch} aiJob={{ ...result.current, staged: change === "staged" ? { ...staged } : staged }} />);
  expect(screen.queryByRole("region", { name: "직접 수정한 항목" })).toBeNull();
  view.rerender(<AiSidePanel {...props} aiJob={{ ...result.current, staged }} />);
  expect(screen.queryByRole("region", { name: "직접 수정한 항목" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "테마에 적용" }));
  await screen.findByRole("region", { name: "직접 수정한 항목" });
  expect(apply.mock.calls[1][2]?.overwriteRoles).toBeUndefined();
});

it("offers a selected role reset only when its AI original is available", async () => {
  const { result } = renderHook(() => useAiJob({ enabled: false }));
  const reset = vi.fn(async () => ({ ok: true as const }));
  const props = createProps({ selectedSlot: { id: "color", role: "chat_background_color", kind: "color" }, canResetAiRole: () => true, onResetAiRole: reset });
  const view = render(<AiSidePanel {...props} aiJob={{ ...result.current, config: { canRevise: true, engineConfigured: true, engineHost: null } }} />);
  fireEvent.click(screen.getByRole("button", { name: "AI 기본값으로 되돌리기" }));
  await waitFor(() => expect(reset).toHaveBeenCalledWith("chat_background_color"));
  view.rerender(<AiSidePanel {...props} canResetAiRole={() => false} aiJob={{ ...result.current, config: { canRevise: true, engineConfigured: true, engineHost: null } }} />);
  expect(screen.queryByRole("button", { name: "AI 기본값으로 되돌리기" })).toBeNull();
});

it("never routes revision apply errors through generation retry", () => {
  const hook = renderHook(() => useAiJob({ enabled: false }));
  const retry = vi.fn();
  render(<AiSidePanel {...createProps()} aiJob={{ ...hook.result.current, config: { canRevise: true, engineConfigured: true, engineHost: null }, canRetry: true, generationFailure: null, error: "수정 결과를 적용하지 못했어요.", retry }} />);
  expect(screen.queryByRole("button", { name: "재시도" })).toBeNull();
  expect(retry).not.toHaveBeenCalled();
});

it.each([false, true])("never exposes generation retry for an edit error with composer text, new generation=%s", newGeneration => {
  vi.stubEnv("NEXT_PUBLIC_AI_FOLLOWUP_ENABLED", "true");
  cleanup();
  const hook = renderHook(() => useAiJob({ enabled: false }));
  const submit = vi.fn(), retry = vi.fn();
  const project = { schema: 1 as const, jobId: "j", appliedRevision: 1, baseline: {}, appliedAt: "2026-12-18T00:00:00Z" };
  render(<AiSidePanel {...createProps({ aiProject: newGeneration ? project : undefined })} aiJob={{ ...hook.result.current, config: { canRevise: true, engineConfigured: true, engineHost: null }, canRetry: true, generationFailure: null, error: "적용/되돌리기/배경 편집 오류", submit, retry }} />);
  expect(screen.queryByRole("button", { name: "새 테마로 만들기" })).toBeNull();
  fireEvent.change(screen.getByLabelText("테마 컨셉"), { target: { value: "남아 있는 입력" } });
  expect(screen.queryByRole("button", { name: "재시도" })).toBeNull();
  expect(submit).not.toHaveBeenCalled(); expect(retry).not.toHaveBeenCalled();
  cleanup();
});

describe("revision capability gate", () => {
  afterEach(cleanup);
  it.each([[true, undefined], [false, "true"], [true, "true"]] as const)("gates followup for canRevise=%s and flag=%s", async (canRevise, flag) => {
    vi.stubEnv("NEXT_PUBLIC_AI_FOLLOWUP_ENABLED", flag);
    const visible = canRevise && flag === "true";
    const { result } = renderHook(() => useAiJob({ enabled: false }));
    const fixture = loadFixtureEngineResult();
    const path = fixture.manifest.assets[0].path;
    fixture.manifest.slots.ios.push({ slotId: "qa-bubble", role: "bubble_me_1", status: "generated", assetPath: path } as typeof fixture.manifest.slots.ios[number]);
    const onBubbleEdit = vi.fn();
    const draft = createEmptyRoleDraft();
    for (const role of ["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"] as const) {
      const spec = createBubbleFamilyDesignSpec(role.includes("me") ? "me" : "you");
      spec.design.variants = { first: { canvasWidth: 300 }, group: { decorations: [] } };
      draft.bubble.designs[role] = spec;
    }
    render(<AiSidePanel {...createProps({
      aiProject: { schema: 1, jobId: fixture.manifest.jobId, appliedRevision: 1, baseline: {}, appliedAt: "",
        thread: [{ id: "old", kind: "user", at: "", text: "기존 수정 대화" }] },
      selectedSlot: { id: "background", role: "chat_background", kind: "image" },
      onBubbleEdit, platform: "ios", templateId: "basic", currentRoleDraft: draft,
      onPreviewRevision: vi.fn(), onApplyEngineRevision: vi.fn(),
    })} aiJob={{ ...result.current, config: { canRevise, engineConfigured: true, engineHost: null },
      staged: { ...fixture, source: "fixture", jobId: fixture.manifest.jobId, title: "테스트" },
      revisionPhase: { phase: "failed", message: "수정 실패 배너" },
    }} />);
    expect(Boolean(screen.queryByPlaceholderText("무엇을 바꿀까요?"))).toBe(visible);
    expect(Boolean(screen.queryByRole("button", { name: "수정 요청" }))).toBe(visible);
    expect(Boolean(screen.queryByRole("button", { name: "선택 해제" }))).toBe(visible);
    expect(screen.getByRole("region", { name: "나만의 테마 에셋" })).toBeTruthy();
    expect(Boolean(screen.queryAllByText("기존 수정 대화").length)).toBe(canRevise);
    expect(Boolean(screen.queryByText("수정 실패 배너"))).toBe(visible);
    expect(Boolean(screen.queryByRole("region", { name: "AI 수정" }))).toBe(visible);
    expect(screen.getByRole("button", { name: "테마에 적용" })).toBeTruthy();
    const [edit] = await screen.findAllByRole("button", { name: /색 바꾸기/ });
    fireEvent.click(edit);
    expect(onBubbleEdit).toHaveBeenCalledOnce();
  });
});
