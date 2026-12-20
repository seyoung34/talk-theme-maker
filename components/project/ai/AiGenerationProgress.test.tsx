import { useAiJob } from "@/components/project/hooks/useAiJob";
import type { EngineJobStatus } from "@/lib/theme/engineResult/client";
import { cleanup, render, renderHook, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AiGenerationProgress } from "./AiGenerationProgress";

afterEach(cleanup);

function makeJobStatus(overrides: Partial<EngineJobStatus> = {}): EngineJobStatus {
  return {
    id: "job-123",
    status: "running",
    done: false,
    steps: [{ name: "planning", status: "succeeded" }, { name: "mascot-1", status: "running" }],
    issues: [],
    ...overrides,
  };
}

it("does not show leave-safe notice before server confirmation", () => {
  const { result } = renderHook(() => useAiJob({ enabled: false }));
  const { rerender } = render(
    <AiGenerationProgress
      aiJob={{ ...result.current, isGenerating: true, pollingJobId: null, jobStatus: null }}
      stepsExpanded
      setStepsExpanded={vi.fn()}
      stepsDetailsId="steps"
    />,
  );
  expect(screen.getByText("작업 요청 중")).toBeTruthy();
  expect(screen.queryByTestId("ai-leave-safe-notice")).toBeNull();
  expect(screen.queryByText(/나가도/)).toBeNull();

  // jobId issued, but server status not confirmed yet
  rerender(
    <AiGenerationProgress
      aiJob={{ ...result.current, isGenerating: true, pollingJobId: "job-123", jobStatus: null }}
      stepsExpanded
      setStepsExpanded={vi.fn()}
      stepsDetailsId="steps"
    />,
  );
  expect(screen.queryByTestId("ai-leave-safe-notice")).toBeNull();
  expect(screen.queryByText(/나가도/)).toBeNull();

  // mismatched jobStatus id
  rerender(
    <AiGenerationProgress
      aiJob={{
        ...result.current,
        isGenerating: true,
        pollingJobId: "job-123",
        jobStatus: makeJobStatus({ id: "other-job" }),
      }}
      stepsExpanded
      setStepsExpanded={vi.fn()}
      stepsDetailsId="steps"
    />,
  );
  expect(screen.queryByTestId("ai-leave-safe-notice")).toBeNull();
});

it("shows leave-safe notice only after jobId and server status are confirmed without fake percentages", () => {
  const { result } = renderHook(() => useAiJob({ enabled: false }));
  const { container } = render(
    <AiGenerationProgress
      aiJob={{
        ...result.current,
        isGenerating: true,
        pollingJobId: "job-123",
        jobStatus: makeJobStatus(),
      }}
      stepsExpanded
      setStepsExpanded={vi.fn()}
      stepsDetailsId="steps"
    />,
  );

  expect(screen.getByText("캐릭터 v1 진행 중")).toBeTruthy();
  expect(screen.getByTestId("ai-leave-safe-notice").textContent).toContain("나가도 생성은 계속돼요");
  expect(container.textContent).not.toContain("%");
});

it("hides leave-safe notice for cancelling, cancelled, failed, completed, or done server statuses", () => {
  const { result } = renderHook(() => useAiJob({ enabled: false }));
  const inactiveCases: Array<Partial<EngineJobStatus>> = [
    { status: "cancelling", done: false },
    { status: "cancelled", done: true },
    { status: "failed", done: true },
    { status: "completed", done: true },
    { status: "succeeded", done: true },
    { status: "running", done: true },
  ];
  const { rerender } = render(
    <AiGenerationProgress
      aiJob={{
        ...result.current,
        isGenerating: true,
        pollingJobId: "job-123",
        jobStatus: makeJobStatus({ status: "queued", done: false }),
      }}
      stepsExpanded
      setStepsExpanded={vi.fn()}
      stepsDetailsId="steps"
    />,
  );
  expect(screen.getByTestId("ai-leave-safe-notice")).toBeTruthy();

  for (const overrides of inactiveCases) {
    rerender(
      <AiGenerationProgress
        aiJob={{
          ...result.current,
          isGenerating: true,
          pollingJobId: "job-123",
          jobStatus: makeJobStatus(overrides),
        }}
        stepsExpanded
        setStepsExpanded={vi.fn()}
        stepsDetailsId="steps"
      />,
    );
    expect(screen.queryByTestId("ai-leave-safe-notice")).toBeNull();
    expect(screen.queryByText(/나가도/)).toBeNull();
  }
});
