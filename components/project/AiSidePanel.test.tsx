import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiSidePanel, type AiSidePanelProps } from "./AiSidePanel";
import type { EngineApplySummary } from "@/lib/theme/engineResult/applyToEditor";

function emptyReport(): EngineApplySummary["report"] {
  const emptyImport = {
    uploads: 0,
    colors: 0,
    appDefault: 0,
    bubbleMaterial: 0,
    missing: [],
  };
  return {
    byPlatform: { ios: emptyImport, android: emptyImport },
    shared: [],
    needsResize: [],
    conflicts: [],
    missing: [],
    mergeConflicts: [],
    shadowedColors: 0,
  };
}

function createProps(overrides: Partial<AiSidePanelProps> = {}): AiSidePanelProps {
  return {
    applying: false,
    canUndoAiApply: false,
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
    onUndoAiApply: vi.fn(async () => ({ ok: true as const })),
    ...overrides,
  };
}

describe("AiSidePanel", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/ai/config") {
          return new Response(JSON.stringify({ engineConfigured: false, engineHost: null }), {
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

  it("does not render old header copy and applies local fixture to /edit", async () => {
    const props = createProps();
    render(<AiSidePanel {...props} />);

    expect(screen.queryByText("AI 테마 생성")).toBeNull();
    expect(screen.queryByText(/로컬 시험 모드/)).toBeNull();

    const fixtureButton = await screen.findByRole("button", { name: "테스트 픽스처 불러오기" });
    fireEvent.click(fixtureButton);

    expect(screen.getByRole("heading", { name: "나만의 테마 에셋" })).toBeTruthy();

    const applyButton = await screen.findByRole("button", { name: "/edit에 적용" });
    fireEvent.click(applyButton);

    await waitFor(() => {
      expect(props.onApplyEngineResult).toHaveBeenCalledTimes(1);
    });
  });

  it("renders request bubble and collapsible progress steps when submitting a job", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/ai/config") {
          return new Response(JSON.stringify({ engineConfigured: true, engineHost: "engine.local" }), {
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
        if (url === "/api/ai/jobs/job-1") {
          return new Response(
            JSON.stringify({
              id: "job-1",
              status: "running",
              done: false,
              steps: [{ name: "mascot-1", status: "running" }],
              issues: [],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ error: "not mocked" }), { status: 500 });
      }),
    );

    const props = createProps();
    render(<AiSidePanel {...props} />);

    const textarea = screen.getByLabelText("테마 컨셉");
    fireEvent.change(textarea, { target: { value: "포근한 치즈 고양이" } });
    fireEvent.click(screen.getByRole("button", { name: "생성 요청" }));

    await waitFor(() => {
      expect(document.querySelector(".tt-ai-request-bubble")?.textContent).toBe("포근한 치즈 고양이");
    });
    expect(await screen.findByText("캐릭터 v1 진행 중")).toBeTruthy();
    expect(screen.getByText("캐릭터 v1")).toBeTruthy();
  });

  it("renders undo button, bubble retry button, and missing/conflict report", async () => {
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
      canUndoAiApply: true,
      bubbleFallback: summary.bubbleFallback,
      lastSummary: summary,
    });

    render(<AiSidePanel {...props} />);

    expect(await screen.findByText(/누락 슬롯 1건/)).toBeTruthy();
    expect(screen.getByText(/플랫폼 충돌 1건/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "말풍선 다시 합성" }));
    await waitFor(() => expect(props.onRetryBubbleCompose).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: "되돌리기" }));
    await waitFor(() => expect(props.onUndoAiApply).toHaveBeenCalledTimes(1));
  });
});
