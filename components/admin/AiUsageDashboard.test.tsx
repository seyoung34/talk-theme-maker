import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import AiOperationsConsole from "./AiOperationsConsole";
afterEach(() => {
  vi.unstubAllGlobals();
});
it("renders usage, changes period and switches intake without saving draft limits", async () => {
  const settings = {
    enabled: true,
    allowlist: [],
    allowlist_enabled: false,
    daily_cost_usd: 10,
    per_user_active: 2,
    per_user_daily: 5,
    global_active: 10,
    global_daily: 50,
    generate_cost: 3,
    revision_cost: 1,
    free_revisions_per_job: 2,
  };
  const usage = {
    dates: ["2026-12-01"],
    end: "2026-12-01T01:00Z",
    db: {
      counts: {
        settled: 1,
        running: 0,
        reconciling: 0,
        refunded: 0,
        failed: 0,
      },
      total: 1,
      refused: 0,
      net: 2,
      unit: 0.5,
      today: 1,
      usd: 1,
      credits: {
        purchase: 5,
        promotion: 0,
        generation: -2,
        export: 0,
        refund: 0,
        balance: 3,
        aiRefund: 0,
        exportRefund: 0,
      },
      daily: { "2026-12-01": { generate: 1, revision: 0 } },
    },
    calls: { available: false, reason: "미연동" },
    bill: {
      available: true,
      data: {
        items: [{ service: "Gemini API", sku: "Flash", gross: 10, net: 9 }],
        gemini: 9,
        total: 9,
        daily: { "2026-12-01": 9 },
      },
    },
  };
  const fetch = vi.fn(async (path: string, init: RequestInit) =>
    Response.json(
      path.includes("usage")
        ? usage
        : {
            settings:
              init.method === "PATCH"
                ? JSON.parse(String(init.body)).settings
                : settings,
            jobs: [],
          },
    ),
  );
  vi.stubGlobal("fetch", fetch);
  render(<AiOperationsConsole />);
  expect(await screen.findByText("Flash")).toBeVisible();
  const advanced = screen.getByText("고급 설정");
  expect(advanced.closest("details")).not.toHaveAttribute("open");
  fireEvent.click(screen.getByText("30일"));
  await waitFor(() =>
    expect(fetch).toHaveBeenCalledWith(
      "/api/admin/ai/usage?period=30d",
      expect.anything(),
    ),
  );
  fireEvent.click(advanced);
  fireEvent.change(screen.getByLabelText("생성 크레딧"), {
    target: { value: "7" },
  });
  fireEvent.click(screen.getByRole("switch"));
  expect(await screen.findByText("AI 접수 재개")).toBeVisible();
  const patch = fetch.mock.calls.find(([, init]) => init.method === "PATCH");
  expect(JSON.parse(String(patch?.[1].body))).toEqual({
    expected: settings,
    settings: { ...settings, enabled: false },
  });
});
it("offers the result view only for readable generate jobs and marks the download estimate", async () => {
  const job = { id: "a", engine_job_id: "e", user_id: "u", kind: "generate", status: "settled", error_code: null, cost_usd: 0, created_at: "2026-12-01T00:00:00Z", cleanup_state: null };
  vi.stubGlobal("fetch", vi.fn(async (url: string) =>
    String(url).startsWith("/api/admin/ai/jobs")
      ? Response.json({ jobs: [{ ...job, result_available: true, no_export_after: true }, { ...job, id: "b", kind: "revision" }, { ...job, id: "c", cleanup_state: "deleted" }] })
      : Response.json({ error: "unused" }, { status: 503 })));
  render(<AiOperationsConsole />);
  expect(await screen.findByText("AI 작업 목록")).toBeInTheDocument();
  await waitFor(() => expect(screen.getAllByRole("button", { name: "결과 보기", hidden: true })).toHaveLength(3));
  const buttons = screen.getAllByRole("button", { name: "결과 보기", hidden: true }) as HTMLButtonElement[];
  expect(buttons.map((button) => button.disabled)).toEqual([false, true, true]);
  expect(screen.getAllByText("이후 다운로드 없음(추정)")).toHaveLength(1);
});
