import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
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
}));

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
vi.mock("@/components/project/MobileSectionNav", () => ({ MobileSectionNav: () => null }));
vi.mock("@/components/project/MobileGroupSlotList", () => ({ MobileGroupSlotList: () => null }));
vi.mock("@/components/project/ProjectGroupRail", () => ({ ProjectGroupRail: () => null }));
vi.mock("@/components/project/ProjectSectionRail", () => ({
  ProjectSectionRail: ({ openRequest }: { openRequest?: number }) => {
    if (typeof openRequest === "number") harness.railOpenRequests.push(openRequest);
    return <div data-testid="rail" data-open-request={String(openRequest ?? 0)} />;
  },
}));
vi.mock("@/components/project/MobileEditSheet", () => ({
  MobileEditSheet: ({ snap, children }: { snap: string; children: ReactNode }) => <div data-testid="sheet" data-snap={snap}>{children}</div>,
  mobileSheetHeight: { collapsed: "0px", half: "0px", full: "0px" },
}));
vi.mock("@/components/common/InAppBrowserNotice", () => ({ default: () => null }));

import ProjectImporterClient from "@/components/project/ProjectImporterClient";
import { createInitialThemeDraft } from "@/lib/theme/project/draft";
import { clearAutosaveDraft } from "@/lib/theme/project/autosaveDraft";
import { clearRecoveryDraft } from "@/lib/theme/project/recoveryDraft";
import { createRoleDraftFromView } from "@/lib/theme/role/editorState";

let renderResult: ReturnType<typeof render>;
async function renderReadyEditor() {
  const view = createInitialThemeDraft("ios", "basic");
  renderResult = render(<ProjectImporterClient mode="user" />);
  await act(async () => {
    harness.bootstrap!.setTemplateId("basic" as never);
    harness.bootstrap!.setPlatform("ios" as never);
    harness.bootstrap!.replaceDraft(view as never);
    harness.bootstrap!.seedRoleDraft?.(createRoleDraftFromView(view, "ios", "basic") as never);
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
