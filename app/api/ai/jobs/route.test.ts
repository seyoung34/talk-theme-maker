import fixture from "@/lib/theme/engineResult/fixtures/fake-provider-result.json";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const billing = vi.hoisted(() => ({ findGeneration: vi.fn(), reserveGeneration: vi.fn(), attachGeneration: vi.fn(), refundGeneration: vi.fn(), reconcileGeneration: vi.fn(), beginGenerationDispatch: vi.fn(), settleGenerationStatus: vi.fn(), generationError: vi.fn() }));
vi.mock("@/lib/billing/generationCredits", () => billing);
const consent = vi.hoisted(() => ({ requireAiConsent: vi.fn() }));
vi.mock("@/lib/theme/server/aiConsentGate", () => consent);

const mocks = vi.hoisted(() => ({
  getCurrentAdmin: vi.fn(),
  freeRevisionCount: 1,
  settingsError: false,
}));
vi.mock("@/lib/supabase/server", () => ({
  // The file proxy verifies the session with getClaims only; derive it from the same signed-in fixture.
  createClient: async () => ({ auth: { getClaims: async () => {
    const user = (await mocks.getCurrentAdmin())?.user;
    return { data: user ? { claims: { sub: user.id } } : null, error: null };
  } } }),
  createAdminClient: () => ({ from: (table: string) => ({ select: () => ({ eq: () => ({
    single: async () => ({ data: mocks.settingsError ? null : { generate_cost: 2, revision_cost: 1, free_revisions_per_job: 2 }, error: mocks.settingsError ? new Error("unavailable") : null }),
    maybeSingle: async () => ({ data: table === "credit_balances" ? { balance: 3 } : null, error: null }),
    eq: () => ({ eq: () => ({ neq: async () => ({ count: mocks.freeRevisionCount, error: null }) }) }),
  }) }) }) }),
}));

vi.mock("@/lib/supabase/config", () => ({ hasSupabaseBrowserConfig: () => true }));

vi.mock("@/lib/supabase/auth", () => ({
  getCurrentAdmin: mocks.getCurrentAdmin,
  isAdminUser: async () => Boolean((await mocks.getCurrentAdmin())?.profile),
}));

const styles = vi.hoisted(() => ({ loadPublicStyle: vi.fn() }));
vi.mock("@/lib/theme/server/aiStyle", async (original) => ({ ...await original<typeof import("@/lib/theme/server/aiStyle")>(), loadPublicStyle: styles.loadPublicStyle }));

import { GET as getConfig } from "@/app/api/ai/config/route";
import { POST as createJob } from "@/app/api/ai/jobs/route";
import { GET as getJob } from "@/app/api/ai/jobs/[id]/route";
import { GET as getManifest } from "@/app/api/ai/jobs/[id]/manifest/route";
import { GET as getJobFile } from "@/app/api/ai/jobs/[id]/files/[...path]/route";
import { GET as getReview } from "@/app/api/ai/jobs/[id]/review/route";
import { GET as getReviewFile } from "@/app/api/ai/jobs/[id]/review-files/[...path]/route";
import { POST as revise } from "@/app/api/ai/jobs/[id]/revisions/route";

const configRequest = () => new Request("https://talktheme.test/api/ai/config");

describe("AI engine proxy routes", () => {
  const originalEnv = { ...process.env };
  const fetchSpy = vi.fn();

  beforeEach(() => {
    consent.requireAiConsent.mockReset();
    consent.requireAiConsent.mockResolvedValue(null);
    billing.findGeneration.mockResolvedValue({ id: "db-job", user_id: "admin", kind: "generate" });
    billing.reserveGeneration.mockResolvedValue({ id: "db-request", status: "reserved" });
    billing.refundGeneration.mockReset().mockResolvedValue({ status: "refunded" });
    process.env = { ...originalEnv };
    delete process.env.TALKTHEME_ENGINE_URL;
    delete process.env.ENGINE_API_TOKEN;
    delete process.env.ENGINE_INVOKER_SA_EMAIL;
    delete process.env.ENGINE_OIDC_AUDIENCE;
    delete process.env.NEXT_PUBLIC_DEV_ADMIN_PREVIEW;
    delete process.env.ADMIN_QA_BYPASS;
    mocks.getCurrentAdmin.mockReset();
    mocks.settingsError = false;
    fetchSpy.mockReset();
    vi.stubGlobal("fetch", fetchSpy);
  });

  afterEach(() => {
    vi.useRealTimers();
    process.env = originalEnv;
    vi.unstubAllGlobals();
  });

  it("blocks unauthenticated requests but not signed-in non-admin users", async () => {
    mocks.getCurrentAdmin.mockResolvedValue({ user: null, profile: null, configured: true });
    expect((await getConfig(configRequest())).status).toBe(401);
    expect(
      (await createJob(new Request("http://localhost/api/ai/jobs", { method: "POST", body: new FormData() }))).status,
    ).toBe(401);

    mocks.getCurrentAdmin.mockResolvedValue({ user: { id: "u1" }, profile: null, configured: true });
    const config = await getConfig(configRequest());
    expect(config.status).toBe(200);
    expect(await config.json()).toMatchObject({ canRevise: false });
    expect(
      (await createJob(new Request("http://localhost/api/ai/jobs", { method: "POST", body: new FormData() }))).status,
    ).not.toBe(403);
  });

  it("rejects generation before reserving credits or calling the engine when AI consent is missing", async () => {
    process.env.TALKTHEME_ENGINE_URL = "http://127.0.0.1:3210/";
    mocks.getCurrentAdmin.mockResolvedValue({ user: { id: "admin-1" }, profile: { user_id: "admin-1" }, configured: true });
    consent.requireAiConsent.mockResolvedValue(Response.json({ code: "AI_CONSENT_REQUIRED" }, { status: 403 }));
    const form = new FormData();
    form.set("concept", "치즈 고양이");
    const response = await createJob(new Request("http://localhost/api/ai/jobs", { method: "POST", body: form }));
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "AI_CONSENT_REQUIRED" });
    expect(consent.requireAiConsent).toHaveBeenCalledWith("admin-1");
    expect(billing.reserveGeneration).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("blocks production when the pilot flag is disabled", async () => {
    vi.stubEnv("NODE_ENV", "production");
    delete process.env.NEXT_PUBLIC_AI_SETTINGS_ENABLED;
    mocks.getCurrentAdmin.mockResolvedValue({ user: { id: "admin" }, profile: {}, configured: true });
    expect((await getConfig(configRequest())).status).toBe(403);
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });

  it("never forwards a production request when engine OIDC is unconfigured", async () => {
    vi.stubEnv("NODE_ENV", "production");
    process.env.NEXT_PUBLIC_AI_SETTINGS_ENABLED = "1";
    process.env.TALKTHEME_ENGINE_URL = "https://engine.example";
    process.env.ENGINE_API_TOKEN = "api-secret";
    mocks.getCurrentAdmin.mockResolvedValue({ user: { id: "admin" }, profile: {}, configured: true });
    const response = await getJob(new Request("http://localhost/api/ai/jobs/job-1"), { params: Promise.resolve({ id: "job-1" }) });
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: "ENGINE_AUTH_NOT_CONFIGURED" });
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });

  it("reports engineConfigured=false when TALKTHEME_ENGINE_URL is empty without leaking secrets", async () => {
    mocks.getCurrentAdmin.mockResolvedValue({
      user: { id: "admin-1" },
      profile: { user_id: "admin-1", role: "admin" },
      configured: true,
    });
    process.env.ENGINE_API_TOKEN = "super-secret-token-value";

    const configRes = await getConfig(configRequest());
    expect(configRes.status).toBe(200);
    const configBody = await configRes.json();
    expect(configBody).toEqual({ canRevise: true, engineConfigured: false, engineHost: null, billing: { generateCost: 2, revisionCost: 1, freeRevisionsPerJob: 2, freeRevisionsRemaining: null, credits: 3 } });
    expect(JSON.stringify(configBody)).not.toContain("super-secret-token-value");

    const form = new FormData();
    form.set("concept", "치즈 고양이");
    const postRes = await createJob(new Request("http://localhost/api/ai/jobs", { method: "POST", body: form }));
    expect(postRes.status).toBe(503);
    const postBody = await postRes.json();
    expect(postBody.code).toBe("ENGINE_NOT_CONFIGURED");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("counts only the owner's non-refunded free revisions for the selected job", async () => {
    mocks.getCurrentAdmin.mockResolvedValue({ user: { id: "admin-1" }, profile: {}, configured: true });
    billing.findGeneration.mockResolvedValueOnce({ id: "db-parent", kind: "generate" });
    const response = await getConfig(new Request("https://talktheme.test/api/ai/config?jobId=engine-job"));
    expect(response.status).toBe(200);
    expect((await response.json()).billing).toMatchObject({ freeRevisionsRemaining: 1, revisionCost: 1, credits: 3 });
    expect(billing.findGeneration).toHaveBeenCalledWith("admin-1", "engine-job");
  });

  it("keeps engine config available when billing data or the selected legacy job is unavailable", async () => {
    mocks.getCurrentAdmin.mockResolvedValue({ user: { id: "admin-1" }, profile: {}, configured: true });
    mocks.settingsError = true;
    const unavailable = await getConfig(configRequest());
    expect(unavailable.status).toBe(200);
    expect(await unavailable.json()).toMatchObject({ engineConfigured: false, billing: null });
    mocks.settingsError = false;
    billing.findGeneration.mockResolvedValueOnce(null);
    const legacy = await getConfig(new Request("https://talktheme.test/api/ai/config?jobId=legacy-job"));
    expect(legacy.status).toBe(200);
    expect(await legacy.json()).toMatchObject({ engineConfigured: false, billing: null });
  });

  it("proxies job creation, status polling, and file download with Bearer token and ownerRef", async () => {
    mocks.getCurrentAdmin.mockResolvedValue({
      user: { id: "admin-1" },
      profile: { user_id: "admin-1", role: "admin" },
      configured: true,
    });
    process.env.TALKTHEME_ENGINE_URL = "http://127.0.0.1:3210/";
    process.env.ENGINE_API_TOKEN = "secret-engine-token-1234567890";

    fetchSpy
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ jobId: "job-1", created: true }), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "job-1", status: "running", done: false, steps: [], issues: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(new Uint8Array([1, 2, 3]), {
          status: 200,
          headers: { "Content-Type": "image/png" },
        }),
      );

    const form = new FormData();
    form.set("concept", "포근한 고양이");
    form.set("quality", "3");
    const created = await createJob(new Request("http://localhost/api/ai/jobs", { method: "POST", body: form }));
    expect(created.status).toBe(201);
    expect(await created.json()).toEqual({ jobId: "job-1", created: true });

    const firstCall = fetchSpy.mock.calls[0]!;
    expect(((firstCall[1] as RequestInit).body as FormData).get("idempotencyKey")).toBe("db-request");
    expect(firstCall[0]).toBe("http://127.0.0.1:3210/api/engine/jobs");
    expect((firstCall[1] as RequestInit).headers).toMatchObject({
      "X-Owner-Ref": "admin-1",
      Authorization: "Bearer secret-engine-token-1234567890",
    });

    const statusRes = await getJob(new Request("http://localhost/api/ai/jobs/job-1"), {
      params: Promise.resolve({ id: "job-1" }),
    });
    expect(statusRes.status).toBe(200);
    expect(fetchSpy.mock.calls[1]![0]).toBe("http://127.0.0.1:3210/api/engine/jobs/job-1");

    const fileRes = await getJobFile(new Request("http://localhost/api/ai/jobs/job-1/files/kit/icon.png"), {
      params: Promise.resolve({ id: "job-1", path: ["kit", "icon.png"] }),
    });
    expect(fileRes.status).toBe(200);
    expect(fetchSpy.mock.calls[2]![0]).toBe("http://127.0.0.1:3210/api/engine/jobs/job-1/assets/kit/icon.png");
  });

  // @good-test 2026-12-18 로컬: lib/theme/server/aiGenerationHistory.ts의 실수를 잡아냈다.
  it("proxies manifests with access headers and rejects invalid IDs", async () => {
    mocks.getCurrentAdmin.mockResolvedValue({ user: { id: "admin-1" }, profile: { user_id: "admin-1", role: "admin" }, configured: true });
    process.env.TALKTHEME_ENGINE_URL = "http://127.0.0.1:3210";
    process.env.ENGINE_API_TOKEN = "test-token";
    fetchSpy.mockResolvedValueOnce(Response.json({ ...fixture, internal_prompt: "secret" }));
    const res = await getManifest(new Request("http://localhost"), { params: Promise.resolve({ id: fixture.jobId }) });
    const manifestBody = await res.json();
    expect(manifestBody.jobId).toBe(fixture.jobId);
    expect(manifestBody).not.toHaveProperty("internal_prompt");
    expect(billing.findGeneration).toHaveBeenCalledWith("admin-1", fixture.jobId);
    expect(fetchSpy).toHaveBeenCalledWith(`http://127.0.0.1:3210/api/engine/jobs/${fixture.jobId}/manifest`, expect.objectContaining({ headers: expect.objectContaining({ "X-Owner-Ref": "admin-1", Authorization: "Bearer test-token" }) }));
    expect((await getManifest(new Request("http://localhost"), { params: Promise.resolve({ id: "../bad" }) })).status).toBe(400);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it.each([null, { id: "deleted", cleanup_state: "deleted" }])("blocks unowned or deleted manifest and file access before the engine", async job => {
    mocks.getCurrentAdmin.mockResolvedValue({ user: { id: "owner" }, configured: true });
    process.env.TALKTHEME_ENGINE_URL = "http://127.0.0.1:3210";
    billing.findGeneration.mockResolvedValue(job);
    expect((await getManifest(new Request("http://localhost"), { params: Promise.resolve({ id: "job-1" }) })).status).toBe(404);
    expect((await getJobFile(new Request("http://localhost"), { params: Promise.resolve({ id: "job-1", path: ["image.png"] }) })).status).toBe(404);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("rejects path traversal in file proxy", async () => {
    mocks.getCurrentAdmin.mockResolvedValue({
      user: { id: "admin-1" },
      profile: { user_id: "admin-1", role: "admin" },
      configured: true,
    });
    process.env.TALKTHEME_ENGINE_URL = "http://127.0.0.1:3210";

    const res = await getJobFile(new Request("http://localhost/api/ai/jobs/job-1/files/../secret"), {
      params: Promise.resolve({ id: "job-1", path: ["..", "secret"] }),
    });
    expect(res.status).toBe(400);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("rejects invalid job IDs and traversal on every applicable route", async () => {
    mocks.getCurrentAdmin.mockResolvedValue({ user: { id: "admin" }, profile: {}, configured: true });
    process.env.TALKTHEME_ENGINE_URL = "http://engine.invalid";
    const id = { params: Promise.resolve({ id: "../bad" }) };
    const path = { params: Promise.resolve({ id: "../bad", path: ["image.png"] }) };
    const request = () => new Request("http://localhost");
    const responses = await Promise.all([
      getJob(request(), id), getManifest(request(), id), getReview(request(), id),
      getJobFile(request(), path), getReviewFile(request(), path),
      revise(new Request("http://localhost", { method: "POST", body: "{}" }), id),
      getReviewFile(request(), { params: Promise.resolve({ id: "job-1", path: ["%2e%2e"] }) }),
    ]);
    expect(responses.map((response) => response.status)).toEqual(Array(responses.length).fill(400));
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("rejects excessive or unsupported reference images before contacting the engine", async () => {
    mocks.getCurrentAdmin.mockResolvedValue({ user: { id: "admin" }, profile: {}, configured: true });
    process.env.TALKTHEME_ENGINE_URL = "http://engine.invalid";
    for (const files of [
      Array.from({ length: 5 }, () => new File(["x"], "a.png", { type: "image/png" })),
      [new File([new Uint8Array(10 * 1024 * 1024 + 1)], "a.png", { type: "image/png" })],
      [new File(["x"], "a.svg", { type: "image/svg+xml" })],
    ]) {
      const form = new FormData();
      form.set("concept", "test");
      files.forEach((file) => form.append("references", file));
      expect((await createJob(new Request("http://localhost", { method: "POST", body: form }))).status).toBe(400);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("validates and forwards styleTemplateId without changing legacy forms", async () => {
    mocks.getCurrentAdmin.mockResolvedValue({ user: { id: "admin" }, profile: {}, configured: true });
    process.env.TALKTHEME_ENGINE_URL = "http://engine.invalid";
    fetchSpy.mockImplementation(() => Promise.resolve(Response.json({ jobId: "job-1" })));
    styles.loadPublicStyle.mockImplementation(async (id: string) => ({ ok: true, style: `{"id":"${id}","planDirection":"from the database"}` }));
    const ids = ["wobbly-handdrawn", "soft-paper-cut", "pixel-art", "silly-doodle", "glossy-3d", "brand-new-style"];
    for (const style of ids) {
      const form = new FormData(); form.set("concept", "cat"); form.set("styleTemplateId", style); form.set("style", "from the browser");
      form.append("references", new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], "cat.png", { type: "image/png" }));
      expect((await createJob(new Request("http://localhost", { method: "POST", body: form }))).status).toBe(200);
      expect((fetchSpy.mock.lastCall![1].body as FormData).get("styleTemplateId")).toBe(style);
      expect(styles.loadPublicStyle).toHaveBeenLastCalledWith(style);
      expect((fetchSpy.mock.lastCall![1].body as FormData).getAll("references")).toHaveLength(1);
      expect((fetchSpy.mock.lastCall![1].body as FormData).getAll("style")).toEqual([`{"id":"${style}","planDirection":"from the database"}`]);
    }
    const invalid = new FormData(); invalid.set("concept", "cat"); invalid.set("styleTemplateId", "../bad");
    expect((await createJob(new Request("http://localhost", { method: "POST", body: invalid }))).status).toBe(400);
    expect(fetchSpy).toHaveBeenCalledTimes(ids.length);
    const plain = new FormData(); plain.set("concept", "cat"); plain.set("style", "from the browser");
    await createJob(new Request("http://localhost", { method: "POST", body: plain }));
    expect((fetchSpy.mock.lastCall![1].body as FormData).has("style")).toBe(false);
  });

  it.each([[400, "지금은 쓸 수 없는 그림체예요."], [503, "그림체 정보를 불러오지 못했어요."]])("never reserves credits when the style lookup answers %i", async (status, error) => {
    mocks.getCurrentAdmin.mockResolvedValue({ user: { id: "user" }, profile: null, configured: true });
    process.env.TALKTHEME_ENGINE_URL = "http://engine.invalid";
    styles.loadPublicStyle.mockResolvedValue({ ok: false, status, error });
    billing.reserveGeneration.mockClear();
    const form = new FormData(); form.set("concept", "cat"); form.set("styleTemplateId", "fake-style");
    const response = await createJob(new Request("http://localhost", { method: "POST", body: form }));
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error });
    expect(billing.reserveGeneration).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("keeps hidden wording out of create, status and manifest replies and out of logs", async () => {
    const secret = "FAKE HIDDEN SENTENCE";
    mocks.getCurrentAdmin.mockResolvedValue({ user: { id: "user" }, profile: null, configured: true });
    process.env.TALKTHEME_ENGINE_URL = "http://engine.invalid";
    styles.loadPublicStyle.mockResolvedValue({ ok: true, style: JSON.stringify({ planDirection: secret }) });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const create = () => { const form = new FormData(); form.set("concept", "cat"); form.set("styleTemplateId", "fake-style"); return createJob(new Request("http://localhost", { method: "POST", body: form })); };
    const plan = { titleKo: "제목", artStyleKo: secret };
    fetchSpy.mockResolvedValueOnce(Response.json({ jobId: "job-1", created: true, plan }));
    expect(await (await create()).text()).not.toContain(secret);
    fetchSpy.mockResolvedValueOnce(Response.json({ errorCode: "INVALID_INPUT", reason: "invalid_style", error: secret }, { status: 400 }));
    expect(await (await create()).text()).not.toContain(secret);
    expect(log).toHaveBeenCalledWith(expect.any(String), { reason: "invalid_style", styleTemplateId: "fake-style" });
    fetchSpy.mockResolvedValueOnce(Response.json({ errorCode: "INVALID_INPUT", reason: secret }, { status: 400 }));
    await create();
    expect(JSON.stringify(log.mock.calls)).not.toContain(secret);
    log.mockRestore();
    fetchSpy.mockResolvedValueOnce(Response.json({ id: "job-1", status: "running", plan, progress: { plan } }));
    const status = await (await getJob(new Request("http://localhost?progress=1"), { params: Promise.resolve({ id: "job-1" }) })).json();
    expect(status.progress.plan).toEqual({ titleKo: "제목" });
    expect(JSON.stringify(status)).not.toContain(secret);
    fetchSpy.mockResolvedValueOnce(Response.json({ ...fixture, plan: { ...fixture.plan, artStyleKo: secret } }));
    const manifest = await getManifest(new Request("http://localhost"), { params: Promise.resolve({ id: fixture.jobId }) });
    expect(manifest.status).toBe(200);
    expect(await manifest.text()).not.toContain(secret);
  });
  it("validates image signatures and size boundaries and forwards idempotency keys", async () => {
    mocks.getCurrentAdmin.mockResolvedValue({ user: { id: "admin" }, profile: {}, configured: true });
    process.env.TALKTHEME_ENGINE_URL = "http://engine.invalid";
    const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const jpeg = new Uint8Array([255, 216, 255]);
    const webp = new Uint8Array([82, 73, 70, 70, 0, 0, 0, 0, 87, 69, 66, 80]);
    const big = new Uint8Array(10 * 1024 * 1024); big.set(png);
    const form = new FormData(); form.set("concept", "test"); form.set("idempotencyKey", "client-key-123");
    form.append("references", new File([big], "a.png", { type: "image/png" }));
    form.append("references", new File([jpeg], "b.jpg", { type: "image/jpeg" }));
    form.append("references", new File([webp], "c.webp", { type: "image/webp" }));
    form.append("references", new File([png], "d.png", { type: "image/png" }));
    fetchSpy.mockImplementation(() => Promise.resolve(Response.json({ jobId: "job-1" })));
    expect((await createJob(new Request("http://localhost", { method: "POST", body: form }))).status).toBe(200);
    expect((fetchSpy.mock.calls[0][1].body as FormData).get("idempotencyKey")).toBe("db-request");
    expect(billing.reserveGeneration).toHaveBeenCalledWith("admin", "client-key-123", "generate", null, true);
    form.set("idempotencyKey", "short");
    expect((await createJob(new Request("http://localhost", { method: "POST", body: form }))).status).toBe(200);
    expect((fetchSpy.mock.calls[1][1].body as FormData).get("idempotencyKey")).toBe("db-request");
    for (const data of [new Uint8Array(), jpeg]) {
      const bad = new FormData(); bad.set("concept", "test"); bad.append("references", new File([data], "x.png", { type: "image/png" }));
      const request = new Request("http://localhost", { method: "POST" });
      vi.spyOn(request, "formData").mockResolvedValue(bad);
      expect((await createJob(request)).status).toBe(400);
    }
    const oversized = new Request("http://localhost", { method: "POST" });
    vi.spyOn(oversized.headers, "get").mockReturnValue(String(42 * 1024 * 1024));
    expect((await createJob(oversized)).status).toBe(413);
  });

  it("marks a request closed only after a confirmed refund or an already refunded reservation", async () => {
    mocks.getCurrentAdmin.mockResolvedValue({ user: { id: "admin" }, profile: {}, configured: true });
    process.env.TALKTHEME_ENGINE_URL = "http://engine.invalid";
    const submit = () => { const form = new FormData(); form.set("concept", "cat"); return createJob(new Request("http://localhost", { method: "POST", body: form })); };
    fetchSpy.mockResolvedValueOnce(Response.json({}, { status: 400 }));
    expect(await (await submit()).json()).toMatchObject({ code: "AI_REQUEST_CLOSED" });
    expect(billing.refundGeneration).toHaveBeenCalledWith(expect.objectContaining({ id: "db-request" }), "engine_rejected");
    billing.refundGeneration.mockResolvedValueOnce({ status: "running" });
    fetchSpy.mockResolvedValueOnce(Response.json({}, { status: 400 }));
    expect(await (await submit()).json()).not.toHaveProperty("code");
    billing.reserveGeneration.mockResolvedValueOnce({ id: "db-request", status: "refunded" });
    const closed = await submit();
    expect(closed.status).toBe(409);
    expect(await closed.json()).toMatchObject({ code: "AI_REQUEST_CLOSED" });
  });

  it("refunds at once and returns AI_INTAKE_PAUSED when the engine intake is paused, but reconciles other 503s", async () => {
    mocks.getCurrentAdmin.mockResolvedValue({ user: { id: "admin" }, profile: {}, configured: true });
    process.env.TALKTHEME_ENGINE_URL = "http://engine.invalid";
    const submit = () => { const form = new FormData(); form.set("concept", "강아지"); return createJob(new Request("http://localhost", { method: "POST", body: form })); };
    fetchSpy.mockResolvedValueOnce(Response.json({ errorCode: "intake_paused" }, { status: 503 }));
    const paused = await submit();
    expect(paused.status).toBe(503);
    expect(await paused.json()).toMatchObject({ code: "AI_INTAKE_PAUSED" });
    expect(billing.refundGeneration).toHaveBeenCalledWith(expect.objectContaining({ id: "db-request" }), "intake_paused");
    expect(billing.reconcileGeneration).not.toHaveBeenCalled();
    billing.refundGeneration.mockClear();
    fetchSpy.mockResolvedValueOnce(Response.json({ errorCode: "upstream_unavailable" }, { status: 503 }));
    expect((await submit()).status).toBe(503);
    expect(billing.reconcileGeneration).toHaveBeenCalledTimes(1);
    expect(billing.refundGeneration).not.toHaveBeenCalled();
  });

  it("masks upstream errors and maps timeout to 504", async () => {
    mocks.getCurrentAdmin.mockResolvedValue({ user: { id: "admin" }, profile: {}, configured: true });
    process.env.TALKTHEME_ENGINE_URL = "http://engine.invalid";
    fetchSpy.mockResolvedValueOnce(Response.json({ error: "secret internal stack" }, { status: 502 }));
    const context = { params: Promise.resolve({ id: "job-1" }) };
    const response = await getJob(new Request("http://localhost"), context);
    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain("secret internal stack");
    vi.useFakeTimers();
    fetchSpy.mockImplementationOnce((_url, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => reject(new Error("secret")));
    }));
    const pending = getJob(new Request("http://localhost"), context);
    await vi.advanceTimersByTimeAsync(30_001);
    const timedOut = await pending;
    expect(timedOut.status).toBe(504);
    expect(await timedOut.text()).not.toContain("secret");
    vi.useRealTimers();
  });

  it("masks upstream failures across all proxy endpoints", async () => {
    mocks.getCurrentAdmin.mockResolvedValue({ user: { id: "admin" }, profile: {}, configured: true });
    process.env.TALKTHEME_ENGINE_URL = "http://engine.invalid";
    const id = { params: Promise.resolve({ id: "job-1" }) };
    const path = { params: Promise.resolve({ id: "job-1", path: ["image.png"] }) };
    const request = () => new Request("http://localhost");
    const form = new FormData(); form.set("concept", "test");
    const calls = [
      () => createJob(new Request("http://localhost", { method: "POST", body: form })),
      () => getJob(request(), id), () => getManifest(request(), id), () => getReview(request(), id),
      () => getJobFile(request(), path), () => getReviewFile(request(), path),
      () => revise(new Request("http://localhost", { method: "POST", body: JSON.stringify({ idempotencyKey: "revision-key" }) }), id),
    ];
    for (const call of calls) {
      fetchSpy.mockResolvedValueOnce(Response.json({ error: "secret internal stack" }, { status: 502 }));
      const response = await call();
      expect(response.status).toBe(502);
      expect(await response.text()).not.toContain("secret");
    }
    expect(fetchSpy).toHaveBeenCalledTimes(calls.length);
    vi.useFakeTimers();
    for (const call of calls) {
      fetchSpy.mockImplementationOnce((_url, init: RequestInit) => new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(new Error("secret")));
      }));
      const pending = call();
      await vi.advanceTimersByTimeAsync(30_001);
      const response = await pending;
      expect(response.status).toBe(504);
      expect(await response.text()).not.toContain("secret");
    }
    vi.useRealTimers();
  });

  it("protects streamed files and masks authentication and connection failures", async () => {
    mocks.getCurrentAdmin.mockResolvedValue({ user: { id: "admin" }, profile: {}, configured: true });
    process.env.TALKTHEME_ENGINE_URL = "http://engine.invalid";
    const path = { params: Promise.resolve({ id: "job-1", path: ["file"] }) };
    fetchSpy.mockResolvedValueOnce(new Response("<script>", { headers: { "content-type": "text/html" } }));
    const file = await getJobFile(new Request("http://localhost"), path);
    expect(await file.text()).toBe("<script>");
    expect(file.headers.get("content-type")).toBe("application/octet-stream");
    expect(file.headers.get("content-disposition")).toBe("attachment");
    expect(file.headers.get("x-content-type-options")).toBe("nosniff");
    fetchSpy.mockResolvedValueOnce(new Response(new Uint8Array([0, 1, 2, 255]), { headers: { "content-type": "image/png" } }));
    const image = await getJobFile(new Request("http://localhost"), path);
    expect(new Uint8Array(await image.arrayBuffer())).toEqual(new Uint8Array([0, 1, 2, 255]));
    fetchSpy.mockResolvedValueOnce(new Response("large", { headers: { "content-length": String(33 * 1024 * 1024) } }));
    expect((await getJobFile(new Request("http://localhost"), path)).status).toBe(502);
    const cancel = vi.fn();
    fetchSpy.mockResolvedValueOnce(new Response(new ReadableStream({ cancel }), { status: 404 }));
    expect((await getReviewFile(new Request("http://localhost"), path)).status).toBe(404);
    expect(cancel).toHaveBeenCalled();
    for (const status of [401, 403]) {
      fetchSpy.mockResolvedValueOnce(Response.json({ error: "secret" }, { status }));
      const form = new FormData(); form.set("concept", "test");
      expect((await createJob(new Request("http://localhost", { method: "POST", body: form }))).status).toBe(502);
    }
    fetchSpy.mockRejectedValueOnce(new TypeError("secret"));
    const response = await getJob(new Request("http://localhost"), { params: Promise.resolve({ id: "job-1" }) });
    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain("secret");
  });

  it("times out while reading JSON and aborts upstream when the client disconnects", async () => {
    mocks.getCurrentAdmin.mockResolvedValue({ user: { id: "admin" }, profile: {}, configured: true });
    process.env.TALKTHEME_ENGINE_URL = "http://engine.invalid";
    vi.useFakeTimers();
    fetchSpy.mockResolvedValueOnce(new Response(new ReadableStream({ pull() {} })));
    const pending = getJob(new Request("http://localhost"), { params: Promise.resolve({ id: "job-1" }) });
    await vi.advanceTimersByTimeAsync(30_001);
    expect((await pending).status).toBe(504);
    const controller = new AbortController();
    let upstreamSignal: AbortSignal | null | undefined;
    fetchSpy.mockImplementationOnce((_url, init: RequestInit) => {
      upstreamSignal = init.signal;
      return new Promise((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(new Error("aborted"))));
    });
    const disconnected = getJob(new Request("http://localhost", { signal: controller.signal }), { params: Promise.resolve({ id: "job-1" }) });
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    expect((await disconnected).status).toBe(502);
    expect(upstreamSignal?.aborted).toBe(true);
  });
});
