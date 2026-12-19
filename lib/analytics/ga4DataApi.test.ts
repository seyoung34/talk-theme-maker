import { afterEach, describe, expect, it, vi } from "vitest";
import { getGa4VisitorConfigStatus, readGa4DailyVisitors, readGa4VisitorConfig, readGa4SnapshotReports } from "@/lib/analytics/ga4DataApi";

describe("snapshot reports", () => {
  it("parses named metrics and dimensions and isolates the unregistered custom dimension", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async (_url, init) => {
      const body = JSON.parse(String(init?.body));
      if (body.dimensions[0]?.name === "customEvent:failure_reason") return new Response(null, { status: 400 });
      return Response.json({ rows: [{
        dimensionValues: body.dimensions.map(({ name }: { name: string }) => ({ value: name })),
        metricValues: body.metrics.map(() => ({ value: "7" })),
      }] });
    });
    const result = await readGa4SnapshotReports("2026-12-15", {
      env: { GA4_PROPERTY_ID: "123", GA4_SERVICE_ACCOUNT_EMAIL: "ga4@project.iam.gserviceaccount.com" },
      getAccessToken: async () => "token", fetchImpl,
    });
    expect(result.slice(0, 4).every((r) => r.ok)).toBe(true);
    expect(result[0].payload.rows?.[0]).toMatchObject({ totalUsers: 7, engagedSessions: 7 });
    expect(result[1].payload.rows?.[0]).toMatchObject({ eventName: "eventName", eventCount: 7 });
    expect(result[2].payload.rows?.[0]).toMatchObject({ sessionSourceMedium: "sessionSourceMedium", sessions: 7 });
    expect(result[3].payload.rows?.[0]).toMatchObject({ active28DayUsers: 7 });
    expect(result[4]).toMatchObject({ ok: false, payload: { skipped: true, httpStatus: 400 } });
    expect(JSON.parse(String(fetchImpl.mock.calls[0][1]?.body)).dimensionFilter).toMatchObject({
      andGroup: { expressions: [{ filter: { fieldName: "hostName" } }] },
    });
  });
  it("does not call Google without configuration", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    expect((await readGa4SnapshotReports("2026-12-15", { env: {}, fetchImpl })).every((r) => !r.ok)).toBe(true);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("isolates a network failure from other reports", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockRejectedValueOnce(new Error("offline"))
      .mockImplementation(async () => Response.json({}));
    const reports = await readGa4SnapshotReports("2026-12-15", {
      env: { GA4_PROPERTY_ID: "123", GA4_SERVICE_ACCOUNT_EMAIL: "ga4@project.iam.gserviceaccount.com" },
      getAccessToken: async () => "token", fetchImpl,
    });
    expect(reports[0].ok).toBe(false);
    expect(reports.slice(1).every((r) => r.ok)).toBe(true);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("GA4 Data API visitor reader", () => {
  it("does not call Google when the optional server configuration is absent", async () => {
    const fetchImpl = vi.fn<typeof fetch>();

    await expect(readGa4DailyVisitors("2026-09-02", {
      env: {},
      fetchImpl,
    })).resolves.toEqual({
      status: "not_configured",
      visitors: null,
      sessions: null,
      newUsers: null,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("reads the aggregate metrics for an explicit KST calendar day", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      rows: [{ metricValues: [{ value: "12" }, { value: "19" }, { value: "5" }] }],
    }), { status: 200 }));

    const result = await readGa4DailyVisitors("2026-09-02", {
      env: {
        GA4_PROPERTY_ID: "properties/545151038",
        GA4_SERVICE_ACCOUNT_EMAIL: "ga4-admin@project.iam.gserviceaccount.com",
      },
      fetchImpl,
      getAccessToken: vi.fn().mockResolvedValue("short-lived-token"),
    });

    expect(result).toEqual({ status: "ok", visitors: 12, sessions: 19, newUsers: 5 });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://analyticsdata.googleapis.com/v1beta/properties/545151038:runReport",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ Authorization: "Bearer short-lived-token" }),
      }),
    );
    const request = fetchImpl.mock.calls[0]?.[1];
    expect(JSON.parse(String(request?.body))).toMatchObject({
      dateRanges: [{ startDate: "2026-09-02", endDate: "2026-09-02" }],
      metrics: [{ name: "totalUsers" }, { name: "sessions" }, { name: "newUsers" }],
    });
  });

  it("turns provider failures into an unavailable metric instead of failing the whole summary", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response("provider error", { status: 403 }));

    await expect(readGa4DailyVisitors("2026-09-02", {
      env: {
        GA4_PROPERTY_ID: "545151038",
        GA4_SERVICE_ACCOUNT_EMAIL: "ga4-admin@project.iam.gserviceaccount.com",
      },
      fetchImpl,
      getAccessToken: vi.fn().mockResolvedValue("short-lived-token"),
    })).resolves.toEqual({
      status: "unavailable",
      visitors: null,
      sessions: null,
      newUsers: null,
    });
  });

  it.each([
    { name: "a row without metric values", payload: { rows: [{}] } },
    { name: "a row with too few metric values", payload: { rows: [{ metricValues: [{ value: "1" }, { value: "2" }] }] } },
    { name: "a row with an invalid metric value", payload: { rows: [{ metricValues: [{ value: "1" }, { value: "NaN" }, { value: "3" }] }] } },
  ])("reports $name as unavailable instead of inventing zeroes", async ({ payload }) => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(payload), { status: 200 }));

    await expect(readGa4DailyVisitors("2026-09-02", {
      env: {
        GA4_PROPERTY_ID: "545151038",
        GA4_SERVICE_ACCOUNT_EMAIL: "ga4-admin@project.iam.gserviceaccount.com",
      },
      fetchImpl,
      getAccessToken: vi.fn().mockResolvedValue("short-lived-token"),
    })).resolves.toEqual({
      status: "unavailable",
      visitors: null,
      sessions: null,
      newUsers: null,
    });
  });

  it("reports zeroes only when GA4 explicitly returns an empty rows array", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ rows: [] }), { status: 200 }));

    await expect(readGa4DailyVisitors("2026-09-02", {
      env: {
        GA4_PROPERTY_ID: "545151038",
        GA4_SERVICE_ACCOUNT_EMAIL: "ga4-admin@project.iam.gserviceaccount.com",
      },
      fetchImpl,
      getAccessToken: vi.fn().mockResolvedValue("short-lived-token"),
    })).resolves.toEqual({ status: "ok", visitors: 0, sessions: 0, newUsers: 0 });
  });

  it("waits for GA4 processing before calling an omitted row set a zero", async () => {
    const options = {
      env: { GA4_PROPERTY_ID: "545151038", GA4_SERVICE_ACCOUNT_EMAIL: "ga4-admin@project.iam.gserviceaccount.com" },
      fetchImpl: vi.fn<typeof fetch>(async () => new Response(JSON.stringify({}), { status: 200 })),
      getAccessToken: vi.fn().mockResolvedValue("short-lived-token"),
    };
    await expect(readGa4DailyVisitors("2026-09-10", { ...options, now: new Date("2026-09-11T00:00:00+09:00") }))
      .resolves.toEqual({ status: "pending", visitors: null, sessions: null, newUsers: null });
    await expect(readGa4DailyVisitors("2026-09-10", { ...options, now: new Date("2026-09-13T00:00:00+09:00") }))
      .resolves.toEqual({ status: "ok", visitors: 0, sessions: 0, newUsers: 0 });
  });

  it("rejects malformed optional configuration before a network call", () => {
    expect(() => readGa4VisitorConfig({
      GA4_PROPERTY_ID: "not-a-property",
      GA4_SERVICE_ACCOUNT_EMAIL: "not-an-account",
    })).toThrow("GA4 Data API 설정 형식이 올바르지 않습니다.");
    expect(getGa4VisitorConfigStatus({
      GA4_PROPERTY_ID: "not-a-property",
      GA4_SERVICE_ACCOUNT_EMAIL: "not-an-account",
    })).toBe("invalid");
  });

  it("applies one deadline across token acquisition and the GA4 request", async () => {
    const getAccessToken = vi.fn(() => new Promise<string>(() => {}));

    await expect(readGa4DailyVisitors("2026-09-02", {
      env: {
        GA4_PROPERTY_ID: "545151038",
        GA4_SERVICE_ACCOUNT_EMAIL: "ga4-admin@project.iam.gserviceaccount.com",
      },
      getAccessToken,
      timeoutMs: 25,
    })).resolves.toMatchObject({ status: "unavailable" });
    expect(getAccessToken).toHaveBeenCalledOnce();
  });

  it("keeps the deadline active while the response JSON body is being read", async () => {
    const response = new Response(null, { status: 200 });
    vi.spyOn(response, "json").mockImplementation(() => new Promise<unknown>(() => {}));
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(response);

    await expect(readGa4DailyVisitors("2026-09-02", {
      env: {
        GA4_PROPERTY_ID: "545151038",
        GA4_SERVICE_ACCOUNT_EMAIL: "ga4-admin@project.iam.gserviceaccount.com",
      },
      fetchImpl,
      getAccessToken: vi.fn().mockResolvedValue("short-lived-token"),
      timeoutMs: 25,
    })).resolves.toMatchObject({ status: "unavailable" });
  });
});
