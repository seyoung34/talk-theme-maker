import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aiStartHandoffKey, writeAiStartHandoff } from "@/components/project/aiStartHandoff";

const harness = vi.hoisted(() => ({
  bootstrap: undefined as undefined | Record<string, (...args: never[]) => unknown>,
  isAdminSession: false,
  isSignedIn: true,
  viewport: "desktop" as "desktop" | "mobile" | "pending",
  resume: vi.fn(),
  resumeExport: vi.fn(),
  query: "",
  railOpenRequests: [] as number[],
  downloadAiJobResult: vi.fn(),
  aiThread: [] as { id: string; at: string; kind: "user" | "plan"; text: string }[],
  applyEngineResult: undefined as undefined | ((...args: unknown[]) => Promise<unknown>),
}));

vi.mock("@/lib/theme/engineResult/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/theme/engineResult/client")>()),
  downloadAiJobResult: harness.downloadAiJobResult,
}));
vi.mock("@/components/project/hooks/useAiResultApply", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/components/project/hooks/useAiResultApply")>();
  return {
    ...original,
    useAiResultApply: (options: Parameters<typeof original.useAiResultApply>[0]) => {
      const result = original.useAiResultApply(options);
      return harness.applyEngineResult ? { ...result, applyEngineResult: harness.applyEngineResult } : result;
    },
  };
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(harness.query),
}));
vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: { children: ReactNode; href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/analytics/ga4", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/analytics/ga4")>()),
  trackAnalyticsEvent: vi.fn(),
}));
vi.mock("@/components/project/hooks/useAdminSession", () => ({ useAdminSession: () => harness.isAdminSession }));
vi.mock("@/components/project/hooks/useSignedInSession", () => ({ useSignedInSession: () => harness.isSignedIn }));
vi.mock("@/components/project/hooks/useSingleEditorTab", () => ({ useSingleEditorTab: () => "acquired" }));
vi.mock("@/components/project/hooks/useViewportMode", () => ({ useViewportMode: () => harness.viewport }));
vi.mock("@/components/project/hooks/useUnsavedChangesWarning", () => ({ useUnsavedChangesWarning: () => undefined }));
vi.mock("@/components/project/hooks/useEditorBootstrap", () => ({
  useEditorBootstrap: (options: Record<string, (...args: never[]) => unknown>) => {
    harness.bootstrap = options;
  },
}));
vi.mock("@/components/project/hooks/useProjectAssetUploads", () => ({
  useProjectAssetUploads: () => ({
    adminAssetCursor: null,
    adminAssetsWithPreview: [],
    isLoadingAdminAssets: false,
    loadMoreAdminAssets: vi.fn(),
  }),
}));
vi.mock("@/components/project/hooks/useProjectAutoColors", () => ({
  useProjectAutoColors: () => ({
    activeImageColorPalette: undefined,
    bubbleImageColorPaletteError: undefined,
    bubblePalettePending: false,
    chatImageColorPaletteError: undefined,
    chatPalettePending: false,
    contrastWarnings: {},
    imageColorPaletteError: undefined,
    mainBackgroundFile: undefined,
    mainColorRecommendations: {},
    mainPalettePending: false,
    passcodeImageColorPaletteError: undefined,
    passcodePalettePending: false,
  }),
}));
vi.mock("@/components/project/hooks/useProjectExport", () => ({
  useProjectExport: () => ({
    accountState: null,
    exportDialogOpen: false,
    exportDownloadResult: null,
    exportElapsedSeconds: 0,
    exportMode: "project",
    exportName: "",
    exportProgressStep: 0,
    isAccountLoading: false,
    isCancellingExport: false,
    isExporting: false,
    isExportQueued: false,
    isPreparingExport: false,
    openExportDialog: vi.fn(),
    resumeExportDialog: harness.resumeExport,
    exportPreparationError: null,
    setExportDialogOpen: vi.fn(),
    setExportMode: vi.fn(),
    setExportName: vi.fn(),
    submitExport: vi.fn(),
    cancelExport: vi.fn(),
  }),
}));
vi.mock("@/components/project/hooks/useAiJob", () => ({
  useAiJob: () => ({
    thread: harness.aiThread,
    threadJobId: "engine-1",
    appendThread: vi.fn(),
    resolveIntent: vi.fn(),
    revisionPhase: { phase: "idle" },
    clearRevision: vi.fn(),
    config: { engineConfigured: true, engineHost: "engine.local" },
    configError: null,
    submittedRequest: null,
    submitting: false,
    pollingJobId: null,
    jobStatus: null,
    downloading: false,
    isGenerating: false,
    error: null,
    notice: null,
    staged: null,
    lastJobId: null,
    canRetry: false,
    progress: { state: "idle", text: "", busy: false, hasUnreadReady: false },
    submit: vi.fn(),
    resume: harness.resume,
    retry: vi.fn(),
    cancel: vi.fn(),
    loadFixture: vi.fn(),
    markReadySeen: vi.fn(),
    markApplied: vi.fn(),
    setError: vi.fn(),
    setNotice: vi.fn(),
  }),
}));
vi.mock("@/components/preview/ChatroomPreview", () => ({ ChatroomPreview: () => <div data-testid="chatroom" /> }));
vi.mock("@/components/preview/CommonAssetsPreview", () => ({ CommonAssetsPreview: () => <div data-testid="common" /> }));
vi.mock("@/components/preview/PasscodePreview", () => ({ PasscodePreview: () => <div data-testid="passcode" /> }));
vi.mock("@/components/preview/ThemeScreensPreview", () => ({ ThemeScreensPreview: () => <div data-testid="screens" /> }));
vi.mock("@/components/project/ProjectQuickEditPanel", () => ({ ProjectQuickEditPanel: () => null }));
vi.mock("@/components/editor/BubbleBuilderDialog", () => ({ BubbleBuilderDialog: () => null }));
vi.mock("@/components/project/MobileQuickEditPanel", () => ({ MobileQuickEditPanel: () => null }));
vi.mock("@/components/project/MobileScaledPreview", () => ({
  MobileScaledPreview: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/project/MobileEditActionRail", () => ({ MobileEditActionRail: () => null }));
vi.mock("@/components/project/MobileGroupSlotList", () => ({ MobileGroupSlotList: () => null }));
vi.mock("@/components/project/ProjectGroupRail", () => ({ ProjectGroupRail: () => null }));
vi.mock("@/components/project/ProjectSectionRail", () => ({
  ProjectSectionRail: ({ openRequest }: { openRequest?: number }) => {
    if (typeof openRequest === "number") harness.railOpenRequests.push(openRequest);
    return <div data-testid="rail" data-open-request={String(openRequest ?? 0)} />;
  },
}));
vi.mock("@/components/project/MobileEditSheet", () => ({
  MobileEditSheet: ({ snap, onSnapChange, onDraggingChange, children }: { snap: string; onSnapChange: (snap: string) => void; onDraggingChange: (dragging: boolean) => void; children: ReactNode }) => (
    <div data-testid="sheet" data-snap={snap}><button type="button" onClick={() => onSnapChange(snap === "collapsed" ? "half" : "collapsed")}>시트 여닫기</button><button type="button" onPointerDown={() => onDraggingChange(true)} onPointerUp={() => onDraggingChange(false)}>시트 끌기</button>{children}</div>
  ),
  mobileSheetHeight: { collapsed: "0px", half: "0px", full: "0px" },
}));
vi.mock("@/components/common/InAppBrowserNotice", () => ({ default: () => null }));

import ProjectImporterClient from "@/components/project/ProjectImporterClient";
import { createInitialThemeDraft } from "@/lib/theme/project/draft";
import { clearAutosaveDraft, readAutosaveDraft, writeAutosaveDraft } from "@/lib/theme/project/autosaveDraft";
import { clearRecoveryDraft } from "@/lib/theme/project/recoveryDraft";
import { createRoleDraftFromView } from "@/lib/theme/role/editorState";

let renderResult: ReturnType<typeof render>;
async function renderReadyEditor() {
  const view = createInitialThemeDraft("ios", "basic");
  renderResult = render(<ProjectImporterClient mode="user" />);
  await act(async () => {
    harness.bootstrap!.onRestored({ templateId: "basic", platform: "ios", draft: view, roleDraft: createRoleDraftFromView(view, "ios", "basic") } as never);
    harness.bootstrap!.setInitialLoadState({ status: "ready" } as never);
    harness.bootstrap!.onAutosaveArmed(null as never);
  });
}

describe("ProjectImporterClient AI handoff", () => {
  beforeEach(async () => {
    window.sessionStorage.clear();
    harness.bootstrap = undefined;
    harness.isAdminSession = false;
    harness.isSignedIn = true;
    harness.viewport = "desktop";
    harness.resume.mockReset();
    harness.resumeExport.mockReset();
    harness.query = "";
    harness.railOpenRequests = [];
    harness.applyEngineResult = undefined;
    harness.downloadAiJobResult.mockReset();
    await clearAutosaveDraft("user");
    await clearRecoveryDraft("user");
  });

  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
    vi.unstubAllEnvs();
  });

  it("resumes AI job and requests rail open when handoff exists on desktop with gate enabled", async () => {
    vi.stubEnv("NEXT_PUBLIC_AI_SETTINGS_ENABLED", "1");
    vi.stubEnv("NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED", "1");
    writeAiStartHandoff({ jobId: "job-handoff-1", concept: "비 오는 날 고양이", platform: "ios" });

    await renderReadyEditor();

    await waitFor(() => {
      expect(harness.resume).toHaveBeenCalledWith({
        jobId: "job-handoff-1",
        startedAt: expect.any(Number),
        entry: "template_prompt",
        concept: "비 오는 날 고양이",
      });
    });
    expect(screen.getByTestId("rail")).toHaveAttribute("data-open-request", "1");
    expect(window.sessionStorage.getItem(aiStartHandoffKey)).toBeNull();
  });

  it("preserves handoff and does not resume when AI gate is off", async () => {
    vi.stubEnv("NEXT_PUBLIC_AI_SETTINGS_ENABLED", "0");
    vi.stubEnv("NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED", "1");
    writeAiStartHandoff({ jobId: "job-handoff-2", concept: "고양이", platform: "ios" });

    await renderReadyEditor();

    expect(harness.resume).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem(aiStartHandoffKey)).not.toBeNull();
  });
  it("preserves pending handoff then opens mobile AI once", async () => {
    vi.stubEnv("NEXT_PUBLIC_AI_SETTINGS_ENABLED", "1");
    vi.stubEnv("NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED", "1");
    harness.viewport = "pending";
    writeAiStartHandoff({ jobId: "job-mobile", concept: "봄", platform: "ios" });
    await renderReadyEditor();
    expect(harness.resume).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem(aiStartHandoffKey)).not.toBeNull();
    harness.viewport = "mobile";
    renderResult.rerender(<ProjectImporterClient mode="user" />);
    await waitFor(() => expect(harness.resume).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId("sheet")).toHaveAttribute("data-snap", "half");
    expect(screen.queryByRole("button", { name: "편집 패널로 돌아가기" })).toBeNull();
    renderResult.rerender(<ProjectImporterClient mode="user" />);
    expect(harness.resume).toHaveBeenCalledTimes(1);
  });

  it.each(["desktop", "mobile"] as const)("불러오는 동안에는 알림을 로딩 안내와 겹쳐 띄우지 않고, 끝난 뒤에 보인다 (%s)", async (viewport) => {
    harness.viewport = viewport;
    const { container } = render(<ProjectImporterClient mode="user" />);
    const loading = () => container.querySelector(".tt-editor-loading-status");
    await act(async () => {
      harness.bootstrap!.setInitialLoadState({ status: "loading", message: "AI 테마를 불러오는 중이에요." } as never);
      harness.bootstrap!.setNotice({ tone: "warning", message: "기존 최근 작업이 새 작업으로 교체됩니다." } as never);
    });
    expect(loading()?.textContent).toContain("AI 테마를 불러오는 중이에요.");
    expect(screen.queryByText("기존 최근 작업이 새 작업으로 교체됩니다.")).toBeNull();
    await act(async () => { harness.bootstrap!.setInitialLoadState({ status: "ready" } as never); });
    expect(loading()).toBeNull();
    expect(screen.getByText("기존 최근 작업이 새 작업으로 교체됩니다.")).toBeTruthy();
  });

  it("AI를 쓰다 시트를 접으면 섹션 레일이 보이고, 섹션을 고르면 그 편집으로 넘어간다", async () => {
    vi.stubEnv("NEXT_PUBLIC_AI_SETTINGS_ENABLED", "1");
    vi.stubEnv("NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED", "1");
    harness.viewport = "mobile";
    await renderReadyEditor();
    const rail = () => screen.queryByRole("navigation", { name: "화면 선택" });
    const toggleSheet = () => fireEvent.click(screen.getByRole("button", { name: "시트 여닫기" }));
    const aiButton = screen.getByRole("button", { name: "AI 열기" });
    expect(aiButton.querySelector("svg.lucide-sparkles")).not.toBeNull();
    fireEvent.click(aiButton);
    expect(screen.getByTestId("sheet")).toHaveAttribute("data-snap", "half");
    expect(rail()).toBeNull();
    toggleSheet();
    expect(rail()).not.toBeNull();
    // 끌어올리는 동안에는 레일이 남지 않고 AI 패널이 바로 보인다.
    fireEvent.pointerDown(screen.getByRole("button", { name: "시트 끌기" }));
    expect(rail()).toBeNull();
    fireEvent.pointerUp(screen.getByRole("button", { name: "시트 끌기" }));
    expect(rail()).not.toBeNull();
    // 고르지 않고 다시 올리면 쓰던 AI 패널이 이어진다.
    toggleSheet();
    expect(rail()).toBeNull();
    toggleSheet();
    fireEvent.click(screen.getByRole("button", { name: "채팅방" }));
    expect(screen.getByRole("button", { name: "채팅방" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByTestId("sheet")).toHaveAttribute("data-snap", "collapsed");
    toggleSheet();
    expect(rail()).not.toBeNull();
  });

  it("returns to AI without opening export after login recovery", async () => {
    vi.stubEnv("NEXT_PUBLIC_AI_SETTINGS_ENABLED", "1");
    vi.stubEnv("NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED", "1");
    harness.viewport = "mobile";
    harness.query = "resume=token&entry=ai";
    await renderReadyEditor();
    act(() => { harness.bootstrap!.onRecoveryRestored({ exportMode: "project", name: "" } as never); });
    expect(harness.resumeExport).not.toHaveBeenCalled();
    expect(screen.getByTestId("sheet")).toHaveAttribute("data-snap", "half");
    expect(screen.getByText("이전 편집 내용을 복원했어요.")).toBeInTheDocument();
  });

});

describe("ProjectImporterClient AI 이력 시작", () => {
  const recentDraft = { mode: "user" as const, source: { templateId: "basic" as const, platform: "ios" as const, templateName: "하던 작업" }, editor: { activeSection: "main" as const, activeGroup: "background" as const }, draft: createInitialThemeDraft("ios", "basic") };
  const apply = vi.fn();
  beforeEach(async () => {
    vi.stubEnv("NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED", "1");
    vi.spyOn(console, "error").mockImplementation(() => {});
    harness.bootstrap = undefined;
    harness.viewport = "desktop";
    harness.query = "";
    harness.aiThread = [];
    apply.mockReset().mockResolvedValue({ ok: true });
    harness.applyEngineResult = apply;
    harness.downloadAiJobResult.mockReset().mockResolvedValue({ manifest: { plan: {} }, files: new Map() });
    window.history.replaceState({}, "", "/edit?aiJob=engine-1");
    await clearAutosaveDraft("user");
  });
  afterEach(() => {
    cleanup();
    harness.applyEngineResult = undefined;
    window.history.replaceState({}, "", "/");
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** 직전 템플릿 정체성을 일부러 남긴 채 AI 시작을 알린다. 적용한 뒤에는 남아 있으면 안 된다. */
  async function startAiHistory(replacesRecentWork: boolean, expectedUpdatedAt: number | null) {
    const view = createInitialThemeDraft("ios", "basic");
    const { rerender } = render(<ProjectImporterClient mode="user" />);
    await act(async () => {
      harness.bootstrap!.setInitialLoadState({ status: "loading", progress: 80, title: "AI 테마를 불러오는 중이에요." } as never);
      harness.bootstrap!.onRestored({ templateId: "basic", platform: "ios", draft: view, roleDraft: createRoleDraftFromView(view, "ios", "basic"), activeUserTemplate: { id: "user-template:old", name: "직전 템플릿" }, projectName: "직전 템플릿", aiProject: { schema: 1, jobId: "engine-1", appliedRevision: 1, baseline: {}, appliedAt: "2026-12-20T00:00:00Z", thread: [] } } as never);
      harness.bootstrap!.onAiJobStart("engine-1" as never, { replacesRecentWork } as never);
      harness.bootstrap!.onAutosaveArmed(expectedUpdatedAt as never, replacesRecentWork as never);
    });
    return () => rerender(<ProjectImporterClient mode="user" />);
  }
  const detail = () => Response.json({ engineJobId: "engine-1", concept: "고양이", titleKo: "봄날 고양이", thread: [] });

  it("적용이 끝날 때까지 편집기를 열지 않고, AI 제목의 새 작업으로 연다", async () => {
    let resolveApply!: (outcome: { ok: boolean }) => void;
    apply.mockReturnValue(new Promise((resolve) => { resolveApply = resolve; }));
    vi.stubGlobal("fetch", vi.fn(async () => detail()));
    await startAiHistory(false, null);
    await waitFor(() => expect(apply).toHaveBeenCalledOnce());
    expect(screen.queryByText("직전 템플릿")).toBeNull();
    expect(screen.queryByRole("button", { name: "편집 종료" })).toBeNull();
    await act(async () => resolveApply({ ok: true }));
    expect((await screen.findAllByRole("button", { name: "봄날 고양이" })).length).toBeGreaterThan(0);
    expect(screen.queryByText("직전 템플릿")).toBeNull();
    // 저장 창이 직전 템플릿을 덮어쓰겠다고 하지 않는다.
    fireEvent.click(screen.getAllByRole("button", { name: "내 템플릿으로 저장" })[0]);
    expect(await screen.findByRole("heading", { name: "내 템플릿 저장" })).toBeInTheDocument();
    expect(screen.queryByText(/덮어쓰기/)).toBeNull();
  });

  it("실패하면 이전 템플릿 대신 오류 화면을 보이고, 다시 시도하면 연다", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new Error("offline")).mockImplementation(async () => detail()));
    await startAiHistory(false, null);
    expect(await screen.findByRole("heading", { name: "AI 테마를 불러오지 못했어요" })).toBeInTheDocument();
    expect(screen.queryByText("직전 템플릿")).toBeNull();
    expect(screen.queryByRole("button", { name: "기본 템플릿으로 시작" })).toBeNull();
    expect(screen.getByRole("link", { name: "내 템플릿으로" })).toHaveAttribute("href", "/template?tab=personal");
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect((await screen.findAllByRole("button", { name: "봄날 고양이" })).length).toBeGreaterThan(0);
  });

  it("새 테마로 시작하면 앱이 붙인 대화 기록이 아니라 사용자의 첫 변경에서 최근 작업을 교체한다", { timeout: 15_000 }, async () => {
    const saved = await writeAutosaveDraft(recentDraft, null);
    expect(saved.status).toBe("saved");
    const before = await readAutosaveDraft("user");
    vi.stubGlobal("fetch", vi.fn(async () => detail()));
    const refresh = await startAiHistory(true, before!.updatedAt);
    await screen.findAllByRole("button", { name: "봄날 고양이" });
    expect(apply).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.objectContaining({ skipAutosave: true }));
    const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 2_800)); });
    // 결과를 받으면 앱이 대화에 안내를 스스로 덧붙인다.
    harness.aiThread = [{ id: "engine-1:plan:1", at: "2026-12-20T00:00:00Z", kind: "plan", text: "테마 결과를 준비했어요." }];
    act(refresh);
    await settle();
    expect((await readAutosaveDraft("user"))?.source.templateName).toBe("하던 작업");

    harness.aiThread = [...harness.aiThread, { id: "u1", at: "2026-12-20T00:01:00Z", kind: "user", text: "배경 바꿔 줘" }];
    act(refresh);
    await settle();
    const replaced = await readAutosaveDraft("user");
    expect(replaced?.source.templateName).toBe("봄날 고양이");
    expect(replaced?.aiProject?.thread?.map((entry) => entry.kind)).toEqual(["plan", "user"]);
  });
});
