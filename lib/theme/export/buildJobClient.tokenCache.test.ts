import { afterEach, describe, expect, it, vi } from "vitest";
import { getBuilderAccessToken, getImpersonatedIdToken, runBuilderJob, type BuilderConfig } from "./buildJobClient";

const context = vi.hoisted(() => ({ current: {} as object }));
vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => ({ ctx: context.current }) }));

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

async function fixture() {
  const key = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const config = { builderServiceAccount: "builder@example.com", wifAudience: "audience", oidcIssuer: "issuer", oidcSubject: "subject", oidcPrivateJwk: { ...await crypto.subtle.exportKey("jwk", key.privateKey), kid: "test" } } as BuilderConfig;
  const fetchMock = vi.fn(async (url: RequestInfo | URL) => new Response(JSON.stringify(String(url).includes("sts.googleapis.com") ? { access_token: "federated" } : { accessToken: "builder", expireTime: new Date(Date.now() + 3600_000).toISOString() })));
  vi.stubGlobal("fetch", fetchMock);
  context.current = {};
  return { config, fetchMock };
}

describe("builder access token cache", () => {
  it("deduplicates one request's concurrent refresh and reuses completed tokens across requests", async () => {
    const { config, fetchMock } = await fixture();
    expect(await Promise.all([getBuilderAccessToken(config), getBuilderAccessToken(config)])).toEqual(["builder", "builder"]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    context.current = {};
    expect(await getBuilderAccessToken(config)).toBe("builder");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("refreshes after 60 seconds and separates service account, audience, subject, issuer and key ID", async () => {
    const { config, fetchMock } = await fixture();
    vi.useFakeTimers();
    await getBuilderAccessToken(config);
    vi.setSystemTime(Date.now() + 60_001);
    await getBuilderAccessToken(config);
    await getBuilderAccessToken({ ...config, builderServiceAccount: "other@example.com" });
    await getBuilderAccessToken({ ...config, wifAudience: "other" });
    await getBuilderAccessToken({ ...config, oidcSubject: "other" });
    await getBuilderAccessToken({ ...config, oidcIssuer: "other" });
    await getBuilderAccessToken({ ...config, oidcPrivateJwk: { ...config.oidcPrivateJwk, kid: "rotated" } });
    expect(fetchMock).toHaveBeenCalledTimes(14);
  });

  it("does not cache tokens without a trustworthy expiry or within the expiry margin", async () => {
    const { config, fetchMock } = await fixture();
    for (const expireTime of [undefined, "invalid", new Date(Date.now() + 10_000).toISOString()]) {
      fetchMock.mockImplementation(async (url) => new Response(JSON.stringify(String(url).includes("sts.googleapis.com") ? { access_token: "federated" } : { accessToken: "builder", expireTime })));
      await getBuilderAccessToken(config);
      await getBuilderAccessToken(config);
    }
    expect(fetchMock).toHaveBeenCalledTimes(12);
  });

  it("does not share in-flight I/O between Worker requests", async () => {
    const { config, fetchMock } = await fixture();
    const first = getBuilderAccessToken(config);
    context.current = {};
    const second = getBuilderAccessToken(config);
    await Promise.all([first, second]);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("removes failed refreshes so the next attempt can succeed", async () => {
    const { config, fetchMock } = await fixture();
    fetchMock.mockRejectedValueOnce(new Error("network"));
    await expect(getBuilderAccessToken(config)).rejects.toMatchObject({ code: "sts_exchange_request_failed" });
    expect(await getBuilderAccessToken(config)).toBe("builder");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("evicts an authentication-rejected token and refreshes next time without replaying jobs.run", async () => {
    const { config, fetchMock } = await fixture();
    const token = await getBuilderAccessToken(config);
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }));
    await expect(runBuilderJob({ ...config, projectId: "project", jobRegion: "region", jobName: "builder" }, token, { inputUri: "gs://input/job", outputUri: "gs://output/job" })).rejects.toMatchObject({ code: "job_run_failed" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    await getBuilderAccessToken(config);
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it("bounds completed token entries instead of retaining every identity", async () => {
    const { config, fetchMock } = await fixture();
    for (let i = 0; i < 17; i++) await getBuilderAccessToken({ ...config, builderServiceAccount: `builder-${i}@example.com` });
    await getBuilderAccessToken({ ...config, builderServiceAccount: "builder-0@example.com" });
    expect(fetchMock).toHaveBeenCalledTimes(36);
  });
});

describe("impersonated ID token cache", () => {
  const idToken = (lifetimeSeconds: number) =>
    `header.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + lifetimeSeconds }))}.signature`;

  async function idFixture() {
    const base = await fixture();
    const issued = idToken(3600);
    const respond = async (url: RequestInfo | URL) =>
      new Response(JSON.stringify(String(url).includes("sts.googleapis.com") ? { access_token: "federated" } : { token: issued }));
    base.fetchMock.mockImplementation(respond);
    return { ...base, issued, respond };
  }

  it("issues once for 20 concurrent requests and keeps the token for 55 minutes", async () => {
    const { config, fetchMock, issued } = await idFixture();
    vi.useFakeTimers({ toFake: ["Date"] });
    const sign = vi.spyOn(crypto.subtle, "sign");
    const calls = Array.from({ length: 20 }, () => {
      context.current = { waitUntil: vi.fn() };
      return getImpersonatedIdToken("invoker@test", config, "concurrent");
    });
    expect(new Set(await Promise.all(calls))).toEqual(new Set([issued]));
    expect(sign).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const start = Date.now();
    vi.setSystemTime(start + 54 * 60_000);
    await getImpersonatedIdToken("invoker@test", config, "concurrent");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    vi.setSystemTime(start + 55 * 60_000 + 1_000);
    await getImpersonatedIdToken("invoker@test", config, "concurrent");
    expect(fetchMock).toHaveBeenCalledTimes(4);
    sign.mockRestore();
  });

  it("shares a failure with current waiters and retries on the next call", async () => {
    const { config, fetchMock, issued } = await idFixture();
    fetchMock.mockRejectedValueOnce(new Error("network"));
    const call = () => getImpersonatedIdToken("invoker@test", config, "failure");
    const results = await Promise.allSettled([call(), call()]);
    expect(results.map((result) => result.status)).toEqual(["rejected", "rejected"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await call()).toBe(issued);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("keeps the issuing request alive and replaces an issuance that never settles", async () => {
    const { config, fetchMock, issued, respond } = await idFixture();
    let started!: () => void;
    const requested = new Promise<void>((resolve) => { started = resolve; });
    fetchMock.mockImplementationOnce(() => { started(); return new Promise<Response>(() => {}); });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const waitUntil = vi.fn();
    context.current = { waitUntil };
    void getImpersonatedIdToken("invoker@test", config, "stuck").catch(() => {});
    expect(waitUntil).toHaveBeenCalledTimes(1);
    const waiter = getImpersonatedIdToken("invoker@test", config, "stuck");
    await requested;
    fetchMock.mockImplementation(respond);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await waiter).toBe(issued);
  });

  // workerd가 발급 요청이 먼저 죽은 경우를 흉내낸다: 공유 Promise는 reject되지만 정리 콜백은 실행되지 않는다.
  async function orphanIssuance(audience: string) {
    const base = await idFixture();
    base.fetchMock.mockImplementationOnce(() => new Promise<Response>(() => {}));
    let reject!: (error: Error) => void;
    const orphan = new Promise<string>((_, fail) => { reject = fail; });
    orphan.catch(() => {});
    const cleanup = vi.spyOn(Promise.prototype, "finally").mockImplementationOnce(() => orphan);
    const call = () => getImpersonatedIdToken("invoker@test", base.config, audience);
    void call().catch(() => {});
    cleanup.mockRestore();
    // 재발급이 멈춘 응답을 가져가지 않도록, 죽을 발급이 STS 호출까지 간 뒤에 진행한다.
    await vi.waitFor(() => expect(base.fetchMock).toHaveBeenCalledTimes(1));
    return { ...base, call, die: () => reject(new Error("issuing request was canceled")) };
  }

  it("reissues once for all waiters when the issuing request dies without cleanup", async () => {
    const { call, die, fetchMock, issued } = await orphanIssuance("orphan-waiters");
    const waiters = Promise.all([call(), call(), call()]);
    die();
    expect(await waiters).toEqual([issued, issued, issued]);
    expect(fetchMock).toHaveBeenCalledTimes(3); // 죽은 STS 1회 + 재발급 STS·IAM
    expect(await call()).toBe(issued);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("recovers on the next request when nobody was waiting on the orphaned issuance", async () => {
    const { call, die, fetchMock, issued } = await orphanIssuance("orphan-idle");
    die();
    expect(await call()).toBe(issued);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("imports the signing key once until the configured key changes", async () => {
    const { config } = await idFixture();
    const other = await idFixture();
    const importKey = vi.spyOn(crypto.subtle, "importKey");
    await getImpersonatedIdToken("invoker@test", config, "import-a");
    await getImpersonatedIdToken("invoker@test", config, "import-b");
    expect(importKey).toHaveBeenCalledTimes(1);
    await getImpersonatedIdToken("invoker@test", other.config, "import-c");
    expect(importKey).toHaveBeenCalledTimes(2);
    importKey.mockRestore();
  });
});
