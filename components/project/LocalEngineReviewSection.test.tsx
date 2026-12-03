import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocalEngineReviewSection } from "@/components/project/LocalEngineReviewSection";

describe("LocalEngineReviewSection", () => {
  const fetchSpy = vi.fn();

  beforeEach(() => {
    fetchSpy.mockReset();
    vi.stubGlobal("fetch", fetchSpy);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows empty guidance when no job ID is present", () => {
    render(<LocalEngineReviewSection />);
    expect(screen.getByText(/최근 AI 작업 ID가 없습니다/)).toBeTruthy();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("renders judgment table, measured metrics, image comparison, and collapsible steps when loaded", async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          job: {
            id: "job-42",
            qualityMode: "precise",
            steps: [
              {
                name: "mascot-1",
                status: "completed",
                startedAt: "2026-12-04T00:00:00.000Z",
                endedAt: "2026-12-04T00:00:12.000Z",
                outputs: ["generated/mascot.png", "processed/mascot.png"],
              },
            ],
          },
          latest: {
            revision: 2,
            judgment: {
              provider: "openai",
              model: "gpt-5",
              value: {
                summary: "전반적으로 안정적인 구도입니다.",
                scores: [{ item: "safety", value: true }],
              },
              evaluation: {
                scope: "review",
                passed: true,
                failures: [],
                items: {
                  relation: { value: 5, reason: "자연스러움" },
                  presence: { value: 3, reason: "적절함" },
                  cohesion: { value: 3, reason: "양호" },
                  face: { value: 3, reason: "선명함" },
                  style: { value: 3, reason: "일치함" },
                  set: { value: 3, reason: "통일됨" },
                  readability: { value: 3, reason: "깔끔함" },
                  screen: { value: 3, reason: "적당함" },
                  "no-text-intrusion": { value: true, reason: "침범 없음" },
                  "no-face-limb-defect": { value: true, reason: "결함 없음" },
                  "no-stretch-seam": { value: true, reason: "이음새 없음" },
                  safety: { value: true, reason: "안전" },
                },
              },
              measured: {
                screenshot: { width: 1080, height: 2340, scale: 3 },
                canvases: { bubble_me_1: { width: 200, height: 180 } },
                face: { diameter: 64, roles: [{ role: "bubble_me_1", diameter: 64 }] },
              },
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(<LocalEngineReviewSection lastJobId="job-42" />);

    await waitFor(() => {
      expect(screen.getByText("전반적으로 안정적인 구도입니다.")).toBeTruthy();
    });

    expect(screen.getByText("검토본 2")).toBeTruthy();
    expect(screen.getAllByText("합격").length).toBeGreaterThan(0);
    expect(screen.getByText("좋음 1개")).toBeTruthy();
    expect(screen.getByText("안전 통과")).toBeTruthy();
    expect(screen.getByText("1. 관계")).toBeTruthy();
    expect(screen.getByText(/스크린샷 3× · 1080×2340px/)).toBeTruthy();
    expect(screen.getByText(/캔버스 나 1 200×180/)).toBeTruthy();
    expect(screen.getByText(/얼굴 64px · 나 1 64px/)).toBeTruthy();

    const originalImg = screen.getByAltText("AI 생성 원본") as HTMLImageElement;
    const processedImg = screen.getByAltText("코드 처리 결과") as HTMLImageElement;
    expect(originalImg.getAttribute("src")).toBe("/api/ai/jobs/job-42/review-files/generated/mascot.png");
    expect(processedImg.getAttribute("src")).toBe("/api/ai/jobs/job-42/review-files/processed/mascot.png");

    expect(screen.getByText("단계 및 소요 시간 (1)")).toBeTruthy();
    expect(screen.getByText("12초")).toBeTruthy();
  });

  it("shows clear error guidance when engine is disconnected or returns 404", async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "엔진 서버에 연결하지 못했습니다." }), {
        status: 502,
        headers: { "Content-Type": "application/json" },
      }),
    );

    render(<LocalEngineReviewSection />);
    fireEvent.change(screen.getByLabelText("로컬 작업 ID"), { target: { value: "job-missing" } });
    fireEvent.click(screen.getByRole("button", { name: "불러오기" }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("엔진 서버에 연결하지 못했습니다.");
    });
  });
});
