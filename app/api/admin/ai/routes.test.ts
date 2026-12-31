import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  auth: vi.fn(),
  rpc: vi.fn(),
  from: vi.fn(),
  fetch: vi.fn(),
  notify: vi.fn(),
  results: [] as unknown[],
  filters: vi.fn(),
}));
vi.mock("@/lib/supabase/auth", () => ({ getCurrentAdmin: m.auth }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({ rpc: m.rpc, from: m.from }),
}));
vi.mock("@/lib/ops/dispatcher", () => ({ scheduleOpsEvent: m.notify }));
vi.mock("@/lib/theme/server/aiEngineProxy", () => ({
  getEngineConfig: () => ({ baseUrl: "https://engine.invalid" }),
  getEngineHeaders: async (owner: string) => ({ "X-Owner-Ref": owner }),
  isValidJobId: (id: string) => /^[a-z0-9-]+$/.test(id),
  fetchEngine: m.fetch,
}));
import { GET as settingsGet, PATCH } from "./settings/route";
import { GET as jobsGet } from "./jobs/route";
import { DELETE } from "./jobs/[id]/route";
const id = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  owner = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const settings = {
  enabled: true,
  allowlist_enabled: true,
  allowlist: [],
  per_user_active: 1,
  per_user_daily: 5,
  global_active: 5,
  global_daily: 50,
  generate_cost: 0,
  revision_cost: 0,
  free_revisions_per_job: 2,
  daily_cost_usd: 10,
};
const req = (body: unknown, method = "PATCH") =>
  new Request("https://app.invalid/api/admin/ai/settings", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
const remove = (
  body: unknown = { confirmJobId: id, confirmOwnerRef: owner, confirmed: true },
) => DELETE(req(body, "DELETE"), { params: Promise.resolve({ id }) });
beforeEach(() => {
  vi.clearAllMocks();
  m.results.length = 0;
  m.auth.mockResolvedValue({
    configured: true,
    user: { id: owner },
    profile: { role: "admin" },
  });
  m.from.mockImplementation(() => {
    const query = {
      select: () => query,
      eq: (...args: unknown[]) => {
        m.filters(...args);
        return query;
      },
      or: (...args: unknown[]) => {
        m.filters(...args);
        return query;
      },
      ilike: (...args: unknown[]) => {
        m.filters(...args);
        return query;
      },
      in: () => query,
      gte: () => query,
      order: () => query,
      limit: () => query,
      single: () => Promise.resolve(m.results.shift()),
      maybeSingle: () => Promise.resolve(m.results.shift()),
      then: (resolve: (v: unknown) => unknown) =>
        Promise.resolve(m.results.shift()).then(resolve),
    };
    return query;
  });
});
describe("all admin AI endpoints enforce authorization", () => {
  const calls = [
    () => settingsGet(),
    () => PATCH(req({})),
    () => jobsGet(new Request("https://app.invalid/api/admin/ai/jobs")),
    () => remove(),
  ];
  for (const [index, call] of calls.entries()) {
    it(`endpoint ${index} returns 401 before database access`, async () => {
      m.auth.mockResolvedValue({ configured: true, user: null });
      expect((await call()).status).toBe(401);
      expect(m.from).not.toHaveBeenCalled();
      expect(m.rpc).not.toHaveBeenCalled();
    });
    it(`endpoint ${index} returns 403 for ordinary users`, async () => {
      m.auth.mockResolvedValue({
        configured: true,
        user: { id: owner },
        profile: null,
      });
      expect((await call()).status).toBe(403);
      expect(m.from).not.toHaveBeenCalled();
    });
  }
});
it("reads valid settings and fails closed on missing settings", async () => {
  m.results.push({ data: { id: true, ...settings }, error: null });
  expect((await settingsGet()).status).toBe(200);
  m.results.push({ data: null, error: {} });
  expect((await settingsGet()).status).toBe(503);
});
it("saves using authenticated actor and leaves kill-switch outbox production to the RPC", async () => {
  m.rpc.mockResolvedValue({
    data: { ...settings, enabled: false },
    error: null,
  });
  expect(
    (
      await PATCH(
        req({ settings: { ...settings, enabled: false }, expected: settings }),
      )
    ).status,
  ).toBe(200);
  expect(m.rpc).toHaveBeenCalledWith(
    "admin_update_ai_settings",
    expect.objectContaining({ p_actor: owner, p_expected: settings }),
  );
  expect(m.notify).not.toHaveBeenCalled();
});
it("rejects malformed settings and stale writes without notification", async () => {
  expect(
    (
      await PATCH(
        req({ settings: { ...settings, enabled: "yes" }, expected: settings }),
      )
    ).status,
  ).toBe(400);
  expect(m.rpc).not.toHaveBeenCalled();
  m.rpc.mockResolvedValue({ error: { message: "settings_conflict" } });
  expect((await PATCH(req({ settings, expected: settings }))).status).toBe(409);
  expect(m.notify).not.toHaveBeenCalled();
});
it("queries recent problems and owner UUID safely", async () => {
  m.results.push({ data: [], error: null });
  expect(
    (
      await jobsGet(
        new Request(
          `https://app.invalid/api/admin/ai/jobs?status=problems&q=${owner}`,
        ),
      )
    ).status,
  ).toBe(200);
  expect(m.filters).toHaveBeenCalledWith(
    expect.stringContaining(`user_id.eq.${owner}`),
  );
  expect(
    (
      await jobsGet(
        new Request(
          "https://app.invalid/api/admin/ai/jobs?q=x),status.eq.running",
        ),
      )
    ).status,
  ).toBe(400);
});
it.each([
  ["moderation_blocked", ["error_code", "moderation_blocked"]],
  ["timeout", ["error_code", "%timeout%"]],
  ["failed", ["status", "failed"]],
])(
  "filters %s jobs by the matching column",
  async (status, filter) => {
    m.results.push({ data: [], error: null });
    expect(
      (
        await jobsGet(
          new Request(`https://app.invalid/api/admin/ai/jobs?status=${status}`),
        )
      ).status,
    ).toBe(200);
    expect(m.filters).toHaveBeenCalledWith(...filter);
  },
);
it("requires two confirmations and verifies database owner", async () => {
  expect((await remove({ confirmJobId: id })).status).toBe(400);
  m.results.push({ data: { user_id: "other" }, error: null });
  expect((await remove()).status).toBe(409);
  expect(m.rpc).not.toHaveBeenCalled();
  expect(m.fetch).not.toHaveBeenCalled();
});
it("returns 404 for a missing job without contacting the engine", async () => {
  m.results.push({ data: null, error: null });
  expect((await remove()).status).toBe(404);
  expect(m.rpc).not.toHaveBeenCalled();
  expect(m.fetch).not.toHaveBeenCalled();
});
it("keeps database lookup failures distinct from missing jobs", async () => {
  m.results.push({ data: null, error: { message: "database offline" } });
  expect((await remove()).status).toBe(503);
  expect(m.fetch).not.toHaveBeenCalled();
});
it("deletes engine data using database owner and preserves DB credit records", async () => {
  m.results.push({ data: { user_id: owner }, error: null });
  m.rpc
    .mockResolvedValueOnce({
      data: {
        user_id: owner,
        engine_job_id: "engine-job",
        cleanup_state: "pending",
      },
      error: null,
    })
    .mockResolvedValueOnce({ error: null });
  m.fetch.mockResolvedValue(new Response(null, { status: 204 }));
  expect((await remove()).status).toBe(200);
  expect(m.fetch).toHaveBeenCalledWith(
    "https://engine.invalid/api/engine/jobs/engine-job",
    expect.objectContaining({
      method: "DELETE",
      headers: { "X-Owner-Ref": owner },
    }),
  );
  expect(m.rpc).toHaveBeenLastCalledWith("admin_finish_ai_cleanup", {
    p_actor: owner,
    p_job: id,
    p_success: true,
  });
});
it.each([404, 405, 500])(
  "does not claim deletion success on upstream %s",
  async (status) => {
    m.results.push({ data: { user_id: owner }, error: null });
    m.rpc
      .mockResolvedValueOnce({
        data: { user_id: owner, engine_job_id: "engine-job" },
      })
      .mockResolvedValueOnce({ error: null });
    m.fetch.mockResolvedValue(new Response(null, { status }));
    expect((await remove()).status).toBe(502);
    expect(m.rpc).toHaveBeenLastCalledWith(
      "admin_finish_ai_cleanup",
      expect.objectContaining({ p_success: false }),
    );
  },
);
it("blocks active or concurrently claimed jobs before the engine", async () => {
  m.results.push({ data: { user_id: owner } });
  m.rpc.mockResolvedValue({ error: { message: "cleanup_conflict" } });
  expect((await remove()).status).toBe(409);
  expect(m.fetch).not.toHaveBeenCalled();
});
it("rejects cross-origin mutation attempts", async () => {
  const request = req({ settings, expected: settings });
  request.headers.set("origin", "https://attacker.invalid");
  expect((await PATCH(request)).status).toBe(403);
  expect(m.rpc).not.toHaveBeenCalled();
});
it("returns failure when engine succeeds but the durable completion write fails", async () => {
  m.results.push({ data: { user_id: owner } });
  m.rpc
    .mockResolvedValueOnce({
      data: { user_id: owner, engine_job_id: "engine-job" },
    })
    .mockResolvedValueOnce({ error: { message: "db_offline" } });
  m.fetch.mockResolvedValue(new Response(null, { status: 204 }));
  expect((await remove()).status).toBe(503);
  // After the SQL claim's 15-minute lease expires, the same engine data may
  // already be gone. Its 404 now confirms the retried deletion's outcome.
  m.results.push({ data: { user_id: owner, cleanup_state: "pending" } });
  m.rpc
    .mockResolvedValueOnce({
      data: {
        user_id: owner,
        engine_job_id: "engine-job",
        cleanup_state: "pending",
      },
    })
    .mockResolvedValueOnce({ error: null });
  m.fetch.mockResolvedValue(new Response(null, { status: 404 }));
  expect((await remove()).status).toBe(200);
  expect(m.rpc).toHaveBeenLastCalledWith("admin_finish_ai_cleanup", {
    p_actor: owner,
    p_job: id,
    p_success: true,
  });
});
it("records a safe failure when the engine times out", async () => {
  m.results.push({ data: { user_id: owner } });
  m.rpc
    .mockResolvedValueOnce({
      data: { user_id: owner, engine_job_id: "engine-job" },
    })
    .mockResolvedValueOnce({ error: null });
  m.fetch.mockRejectedValue(new Error("private engine URL and credentials"));
  const response = await remove();
  expect(response.status).toBe(502);
  expect(await response.text()).not.toContain("private engine");
});
it("retries an already completed deletion without engine calls", async () => {
  m.results.push({ data: { user_id: owner } });
  m.rpc.mockResolvedValueOnce({
    data: {
      user_id: owner,
      engine_job_id: "engine-job",
      cleanup_state: "deleted",
    },
  });
  expect((await remove()).status).toBe(200);
  expect(m.fetch).not.toHaveBeenCalled();
});
const generated = { id, user_id: owner, kind: "generate", status: "settled", created_at: "2026-12-02T00:00:00Z" };
it.each([
  ["no later export", [], true],
  ["only an earlier export", [{ user_id: owner, created_at: "2026-12-01T00:00:00Z" }], true],
  ["a later export", [{ user_id: owner, created_at: "2026-12-03T00:00:00Z" }], false],
])("estimates the download badge with %s", async (_, exports, expected) => {
  m.results.push({ data: [generated], error: null }, { data: exports, error: null }, { data: [{ generation_job_id: id, title_ko: "제목", concept: "가".repeat(100) }], error: null });
  const body = await (await jobsGet(new Request("https://app.invalid/api/admin/ai/jobs"))).json();
  expect(body.jobs[0].no_export_after).toBe(expected);
  expect(body.jobs[0].title_ko).toBe("제목");
  expect(body.jobs[0].concept_summary).toHaveLength(80);
});
it("omits the download badge when exports cannot be read", async () => {
  m.results.push({ data: [generated], error: null }, { data: null, error: {} }, { data: [], error: null });
  const body = await (await jobsGet(new Request("https://app.invalid/api/admin/ai/jobs"))).json();
  expect(body.jobs[0]).not.toHaveProperty("no_export_after");
});
