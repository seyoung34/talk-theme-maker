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

    const originalImg = screen.getByAltText("캐릭터 v1 · 생성 원본") as HTMLImageElement;
    const processedImg = screen.getByAltText("캐릭터 v1 · 후처리") as HTMLImageElement;
    expect(originalImg.getAttribute("src")).toBe("/api/ai/jobs/job-42/review-files/generated/mascot.png");
    expect(processedImg.getAttribute("src")).toBe("/api/ai/jobs/job-42/review-files/processed/mascot.png");

    expect(screen.getByText("단계 및 소요 시간 (1)")).toBeTruthy();
    expect(screen.getByText(/총 소요 시간 12초 · 성공 1건 · 실패 0건/)).toBeTruthy();
    expect(screen.getByText("12초")).toBeTruthy();
  });

  it("loads kit manifest, separates original and processed assets, and shows failed step error and total duration", async () => {
    fetchSpy.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/ai/jobs/job-kit/review") {
        return new Response(
          JSON.stringify({
            job: {
              id: "job-kit",
              qualityMode: "real",
              steps: [
                {
                  name: "planning",
                  status: "succeeded",
                  startedAt: "2026-12-03T20:25:14.564Z",
                  endedAt: "2026-12-03T20:25:41.514Z",
                  outputs: ["planning/theme.json"],
                  note: "generation: separated",
                },
                {
                  name: "mascot-1",
                  status: "succeeded",
                  startedAt: "2026-12-03T20:25:41.546Z",
                  endedAt: "2026-12-03T20:27:12.747Z",
                  outputs: ["generated/mascot-1.png", "processed/mascot-1.png"],
                },
                {
                  name: "partner-1",
                  status: "failed",
                  startedAt: "2026-12-03T20:27:12.875Z",
                  endedAt: "2026-12-03T20:31:51.996Z",
                  outputs: ["generated/partner-1.png"],
                  note: "the you side mirrors the mascot",
                  error: {
                    code: "processing_failed",
                    message: "alpha recovery removed 0.0000 of the canvas, below the 0.02 minimum",
                  },
                },
                {
                  name: "kit-1",
                  status: "succeeded",
                  startedAt: "2026-12-03T20:27:12.786Z",
                  endedAt: "2026-12-03T20:31:53.160Z",
                  outputs: ["kit/kit-1/manifest.json"],
                  note: "51 files; image calls 4",
                },
              ],
            },
            latest: null,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url === "/api/ai/jobs/job-kit/review-files/kit/kit-1/manifest.json") {
        return new Response(
          JSON.stringify({
            items: [
              {
                role: "tab_icon_friends",
                platform: "ios",
                file: "ios/maintabIcoFriends.png",
                method: "generated-sheet",
              },
              {
                role: "profile_image_1",
                platform: "android",
                file: "android/theme_profile_01_image.png",
                method: "generated-portrait",
              },
              {
                role: "passcode_background",
                platform: "ios",
                file: "ios/passcodeBgImage.png",
                method: "generated-lock-background",
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ error: "not found" }), { status: 404 });
    });

    render(<LocalEngineReviewSection lastJobId="job-kit" />);

    await waitFor(() => {
      expect(screen.getByAltText("키트 탭 아이콘 시트 원본")).toBeTruthy();
    });

    // Original assets include failed partner-1 and kit sources
    expect(screen.getByAltText("상대 v1 · 생성 원본").getAttribute("src")).toBe(
      "/api/ai/jobs/job-kit/review-files/generated/partner-1.png",
    );
    expect(screen.getByAltText("키트 프로필·아이콘 원본").getAttribute("src")).toBe(
      "/api/ai/jobs/job-kit/review-files/kit/kit-1/portrait/source.png",
    );
    expect(screen.getByAltText("키트 잠금화면 배경 원본").getAttribute("src")).toBe(
      "/api/ai/jobs/job-kit/review-files/kit/kit-1/lock-background/source.png",
    );

    // Processed assets include processed/mascot-1.png and kit items
    expect(screen.getByAltText("캐릭터 v1 · 후처리").getAttribute("src")).toBe(
      "/api/ai/jobs/job-kit/review-files/processed/mascot-1.png",
    );
    expect(screen.getByAltText("iOS · 친구 탭").getAttribute("src")).toBe(
      "/api/ai/jobs/job-kit/review-files/kit/kit-1/ios/maintabIcoFriends.png",
    );
    expect(screen.getByAltText("Android · 프로필 이미지").getAttribute("src")).toBe(
      "/api/ai/jobs/job-kit/review-files/kit/kit-1/android/theme_profile_01_image.png",
    );

    // Expanded step table shows total duration, counts, and full error message
    expect(screen.getByText(/총 소요 시간 6분 39초 · 성공 3건 · 실패 1건/)).toBeTruthy();
    expect(
      screen.getByText(/processing_failed: alpha recovery removed 0\.0000 of the canvas, below the 0\.02 minimum/),
    ).toBeTruthy();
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
