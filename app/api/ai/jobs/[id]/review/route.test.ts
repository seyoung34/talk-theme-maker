import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentAdmin: vi.fn(),
}));

vi.mock("@/lib/supabase/auth", () => ({
  getCurrentAdmin: mocks.getCurrentAdmin,
}));

import { GET as getReview } from "@/app/api/ai/jobs/[id]/review/route";
import { GET as getReviewFile } from "@/app/api/ai/jobs/[id]/review-files/[...path]/route";

describe("local AI review proxy routes", () => {
  const originalEnv = { ...process.env };
  const fetchSpy = vi.fn();

  beforeEach(() => {
    process.env = { ...originalEnv };
    mocks.getCurrentAdmin.mockReset();
    fetchSpy.mockReset();
    vi.stubGlobal("fetch", fetchSpy);
    mocks.getCurrentAdmin.mockResolvedValue({
      user: { id: "admin-1" },
      profile: { user_id: "admin-1", role: "admin" },
      configured: true,
    });
    process.env.TALKTHEME_ENGINE_URL = "http://127.0.0.1:3210/";
    process.env.ENGINE_API_TOKEN = "test-token";
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("returns 404 in production for both review and review-files routes", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const reviewRes = await getReview(new Request("http://localhost/api/ai/jobs/job-1/review"), {
      params: Promise.resolve({ id: "job-1" }),
    });
    expect(reviewRes.status).toBe(404);

    const fileRes = await getReviewFile(new Request("http://localhost/api/ai/jobs/job-1/review-files/generated/a.png"), {
      params: Promise.resolve({ id: "job-1", path: ["generated", "a.png"] }),
    });
    expect(fileRes.status).toBe(404);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("rejects signed-in non-admin users on review and review-files routes", async () => {
    mocks.getCurrentAdmin.mockResolvedValue({ user: { id: "user-1" }, profile: null, configured: true });

    const reviewRes = await getReview(new Request("http://localhost/api/ai/jobs/job-1/review"), {
      params: Promise.resolve({ id: "job-1" }),
    });
    expect(reviewRes.status).toBe(403);

    const fileRes = await getReviewFile(new Request("http://localhost/api/ai/jobs/job-1/review-files/generated/a.png"), {
      params: Promise.resolve({ id: "job-1", path: ["generated", "a.png"] }),
    });
    expect(fileRes.status).toBe(403);

    mocks.getCurrentAdmin.mockResolvedValue({ user: null, profile: null, configured: true });
    const anonRes = await getReview(new Request("http://localhost/api/ai/jobs/job-1/review"), {
      params: Promise.resolve({ id: "job-1" }),
    });
    expect(anonRes.status).toBe(401);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("returns 400 for invalid job IDs and path traversal", async () => {
    const badJobRes = await getReview(new Request("http://localhost/api/ai/jobs/bad/review"), {
      params: Promise.resolve({ id: "../etc" }),
    });
    expect(badJobRes.status).toBe(400);

    const traversalRes = await getReviewFile(new Request("http://localhost/api/ai/jobs/job-1/review-files/.."), {
      params: Promise.resolve({ id: "job-1", path: ["..", "secret.txt"] }),
    });
    expect(traversalRes.status).toBe(400);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("proxies review JSON and review-files binary in non-production", async () => {
    fetchSpy
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ job: { id: "job-1", qualityMode: "standard", steps: [] }, latest: null }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(new Uint8Array([137, 80, 78, 71]), {
          status: 200,
          headers: { "Content-Type": "image/png" },
        }),
      );

    const reviewRes = await getReview(new Request("http://localhost/api/ai/jobs/job-1/review"), {
      params: Promise.resolve({ id: "job-1" }),
    });
    expect(reviewRes.status).toBe(200);
    expect(await reviewRes.json()).toEqual({ job: { id: "job-1", qualityMode: "standard", steps: [] }, latest: null });
    expect(fetchSpy).toHaveBeenNthCalledWith(
      1,
      "http://127.0.0.1:3210/api/jobs/job-1/review",
      expect.objectContaining({ method: "GET", cache: "no-store" }),
    );

    const fileRes = await getReviewFile(new Request("http://localhost/api/ai/jobs/job-1/review-files/generated/a.png"), {
      params: Promise.resolve({ id: "job-1", path: ["generated", "a.png"] }),
    });
    expect(fileRes.status).toBe(200);
    expect(fileRes.headers.get("Content-Type")).toBe("image/png");
    expect(fetchSpy).toHaveBeenNthCalledWith(
      2,
      "http://127.0.0.1:3210/api/jobs/job-1/files/generated/a.png",
      expect.objectContaining({ method: "GET", cache: "no-store" }),
    );
  });
});
