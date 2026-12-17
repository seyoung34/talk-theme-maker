import {
  getImpersonatedAccessToken,
  readGcpOidcConfig,
} from "@/lib/theme/export/buildJobClient";

const ga4DataApiScope = "https://www.googleapis.com/auth/analytics.readonly";
const ga4OverallTimeoutMs = 12_000;

// Core product events retained by the October analytics report.
export const ga4CoreEvents = [
  "template_viewed", "template_started", "editor_ready", "first_value_reached",
  "slot_upload_completed", "candidate_selected", "color_changed", "bubble_edit_completed",
  "export_started", "export_completed", "export_failed", "install_confirmed",
] as const;

const snapshotReports = {
  overview: { dimensions: [], metrics: ["totalUsers", "sessions", "newUsers", "screenPageViews", "engagedSessions"] },
  events: { dimensions: ["eventName"], metrics: ["eventCount", "totalUsers"] },
  acquisition: { dimensions: ["sessionDefaultChannelGroup", "sessionSourceMedium"], metrics: ["sessions", "totalUsers"] },
  active_users: { dimensions: [], metrics: ["active1DayUsers", "active7DayUsers", "active28DayUsers"] },
  export_failures: { dimensions: ["customEvent:failure_reason"], metrics: ["eventCount", "totalUsers"] },
} satisfies Record<string, { dimensions: string[]; metrics: string[] }>;
export type Ga4ReportKind = keyof typeof snapshotReports;
export const ga4ReportKinds = Object.keys(snapshotReports) as Ga4ReportKind[];
export const ga4SnapshotFilterContext = {
  hostName: "talktheme.shop", timeZone: "Asia/Seoul",
  internalTraffic: "property_filter_state_unverified",
};
export type Ga4SnapshotReport = {
  kind: Ga4ReportKind;
  ok: boolean;
  payload: {
    rows?: Record<string, string | number>[];
    metadata?: Record<string, unknown>;
    error?: string;
    httpStatus?: number;
    skipped?: boolean;
  };
};

export async function readGa4SnapshotReports(
  day: string,
  options: Parameters<typeof readGa4DailyVisitors>[1] & { kinds?: Ga4ReportKind[] } = {},
): Promise<Ga4SnapshotReport[]> {
  const kinds = options.kinds ?? ga4ReportKinds;
  const failed = (error: string) => kinds.map((kind) => ({ kind, ok: false, payload: { error } }));
  let config: Ga4VisitorConfig | null;
  try { config = readGa4VisitorConfig(options.env ?? process.env); }
  catch { return failed("invalid_config"); }
  if (!config) return failed("not_configured");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return failed("invalid_date");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? ga4OverallTimeoutMs);
  try {
    const token = await awaitWithDeadline(
      (options.getAccessToken ?? getDefaultAccessToken)(config, controller.signal), controller.signal,
    );
    const propertyId = config.propertyId;
    return await Promise.all(kinds.map(async (kind): Promise<Ga4SnapshotReport> => {
      const report = snapshotReports[kind];
      const filters: unknown[] = [{ filter: { fieldName: "hostName", stringFilter: { matchType: "EXACT", value: "talktheme.shop" } } }];
      if (kind === "events") filters.push({ filter: { fieldName: "eventName", inListFilter: { values: ga4CoreEvents } } });
      if (kind === "export_failures") filters.push({ filter: { fieldName: "eventName", stringFilter: { matchType: "EXACT", value: "export_failed" } } });
      try {
        const response = await fetchWithDeadline(
          `https://analyticsdata.googleapis.com/v1beta/properties/${propertyId}:runReport`,
          { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              dateRanges: [{ startDate: day, endDate: day }],
              dimensions: report.dimensions.map((name) => ({ name })),
              metrics: report.metrics.map((name) => ({ name })),
              dimensionFilter: { andGroup: { expressions: filters } }, limit: "10000",
            }) },
          options.fetchImpl ?? fetch, controller.signal,
        );
        if (!response.ok) return { kind, ok: false, payload: {
          error: kind === "export_failures" && response.status === 400 ? "custom_dimension_unavailable" : "request_failed",
          httpStatus: response.status, skipped: kind === "export_failures" && response.status === 400,
        } };
        const data = await readJson(response, controller.signal);
        if (!isRecord(data) || (data.rows !== undefined && !Array.isArray(data.rows))) throw new Error("invalid_response");
        const source = (data.rows ?? []) as unknown[];
        if (typeof data.rowCount === "number" && data.rowCount > source.length) throw new Error("truncated_response");
        const rows = source.map((row) => {
          if (!isRecord(row) || !Array.isArray(row.metricValues) || row.metricValues.length !== report.metrics.length) throw new Error("invalid_response");
          const values: Record<string, string | number> = {};
          report.metrics.forEach((name, i) => { values[name] = parseMetric((row.metricValues as unknown[])[i]); });
          report.dimensions.forEach((name, i) => {
            const value = Array.isArray(row.dimensionValues) ? row.dimensionValues[i] : undefined;
            if (!isRecord(value) || typeof value.value !== "string") throw new Error("invalid_response");
            values[name] = value.value;
          });
          return values;
        });
        return { kind, ok: true, payload: { rows, ...(isRecord(data.metadata) ? { metadata: data.metadata } : {}) } };
      } catch { return { kind, ok: false, payload: { error: "unavailable" } }; }
    }));
  } catch { return failed("authentication_unavailable"); }
  finally { clearTimeout(timer); }
}

export type Ga4VisitorConfig = {
  propertyId: string;
  serviceAccountEmail: string;
};

export type Ga4VisitorStatus = "ok" | "pending" | "not_configured" | "invalid_config" | "unavailable";

export type Ga4VisitorResult = {
  status: Ga4VisitorStatus;
  visitors: number | null;
  sessions: number | null;
  newUsers: number | null;
};

export class Ga4DataApiError extends Error {
  constructor(
    public readonly code: "invalid_config" | "authentication_failed" | "request_failed" | "invalid_response",
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "Ga4DataApiError";
  }
}

export function readGa4VisitorConfig(env: Record<string, string | undefined> = process.env): Ga4VisitorConfig | null {
  const rawPropertyId = env.GA4_PROPERTY_ID?.trim();
  const serviceAccountEmail = env.GA4_SERVICE_ACCOUNT_EMAIL?.trim();
  if (!rawPropertyId || !serviceAccountEmail) return null;

  const propertyId = rawPropertyId.replace(/^properties\//, "");
  if (!/^\d{1,30}$/.test(propertyId) || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,254}@[A-Za-z0-9][A-Za-z0-9._-]{0,254}\.iam\.gserviceaccount\.com$/.test(serviceAccountEmail)) {
    throw new Ga4DataApiError("invalid_config", "GA4 Data API 설정 형식이 올바르지 않습니다.");
  }

  return { propertyId, serviceAccountEmail };
}

export function getGa4VisitorConfigStatus(env: Record<string, string | undefined> = process.env) {
  try {
    return readGa4VisitorConfig(env) ? "configured" as const : "not_configured" as const;
  } catch {
    return "invalid" as const;
  }
}

export async function readGa4DailyVisitors(
  day: string,
  options: {
    env?: Record<string, string | undefined>;
    fetchImpl?: typeof fetch;
    getAccessToken?: (config: Ga4VisitorConfig, signal?: AbortSignal) => Promise<string>;
    timeoutMs?: number;
    now?: Date;
  } = {},
): Promise<Ga4VisitorResult> {
  let config: Ga4VisitorConfig | null;
  try {
    config = readGa4VisitorConfig(options.env ?? process.env);
  } catch (error) {
    logGa4Failure(error);
    return emptyGa4Result("invalid_config");
  }
  if (!config) return emptyGa4Result("not_configured");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return emptyGa4Result("invalid_config");

  const deadlineController = new AbortController();
  const timeoutId = setTimeout(() => deadlineController.abort(), options.timeoutMs ?? ga4OverallTimeoutMs);
  try {
    const getAccessToken = options.getAccessToken ?? getDefaultAccessToken;
    const accessToken = await awaitWithDeadline(
      getAccessToken(config, deadlineController.signal),
      deadlineController.signal,
    );
    const response = await fetchWithDeadline(
      `https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(config.propertyId)}:runReport`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          dateRanges: [{ startDate: day, endDate: day }],
          dimensions: [{ name: "date" }],
          metrics: [
            { name: "totalUsers" },
            { name: "sessions" },
            { name: "newUsers" },
          ],
          keepEmptyRows: true,
          limit: "1",
        }),
      },
      options.fetchImpl ?? fetch,
      deadlineController.signal,
    );
    const payload = await readJson(response, deadlineController.signal);
    if (!response.ok) {
      throw new Ga4DataApiError(
        response.status === 401 || response.status === 403 ? "authentication_failed" : "request_failed",
        "GA4 Data API 요청에 실패했습니다.",
        response.status,
      );
    }
    return parseReport(payload, day, options.now ?? new Date());
  } catch (error) {
    logGa4Failure(error);
    return emptyGa4Result("unavailable");
  } finally {
    clearTimeout(timeoutId);
  }
}

async function getDefaultAccessToken(config: Ga4VisitorConfig, signal?: AbortSignal) {
  const accessToken = await getImpersonatedAccessToken(
    config.serviceAccountEmail,
    readGcpOidcConfig(),
    { scopes: [ga4DataApiScope], signal },
  );
  return accessToken;
}

function parseReport(value: unknown, day: string, now: Date): Ga4VisitorResult {
  if (!isRecord(value)) {
    throw new Ga4DataApiError("invalid_response", "GA4 Data API 응답 형식이 올바르지 않습니다.");
  }
  // GA4 omits `rows` for both an empty day and for data that is still being processed.
  // Until the standard 48-hour freshness window has passed, do not report a false zero.
  if (value.rows === undefined) return isGa4DayFinal(day, now)
    ? { status: "ok", visitors: 0, sessions: 0, newUsers: 0 }
    : emptyGa4Result("pending");
  if (!Array.isArray(value.rows)) {
    throw new Ga4DataApiError("invalid_response", "GA4 Data API 응답 형식이 올바르지 않습니다.");
  }
  if (value.rows.length === 0) {
    return { status: "ok", visitors: 0, sessions: 0, newUsers: 0 };
  }

  const row = value.rows[0];
  if (!isRecord(row) || !Array.isArray(row.metricValues) || row.metricValues.length < 3) {
    throw new Ga4DataApiError("invalid_response", "GA4 Data API 응답의 측정값 형식이 올바르지 않습니다.");
  }

  return {
    status: "ok",
    visitors: parseMetric(row.metricValues[0]),
    sessions: parseMetric(row.metricValues[1]),
    newUsers: parseMetric(row.metricValues[2]),
  };
}

export function isGa4DayFinal(day: string, now: Date) {
  const end = new Date(`${day}T00:00:00+09:00`).getTime() + 24 * 60 * 60 * 1000;
  return Number.isFinite(end) && now.getTime() >= end + 48 * 60 * 60 * 1000;
}

function parseMetric(value: unknown) {
  if (!isRecord(value) || typeof value.value !== "string" || !/^\d+$/.test(value.value.trim())) {
    throw new Ga4DataApiError("invalid_response", "GA4 Data API 측정값이 올바르지 않습니다.");
  }
  const parsed = Number(value.value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new Ga4DataApiError("invalid_response", "GA4 Data API 측정값이 올바르지 않습니다.");
  }
  return parsed;
}

function emptyGa4Result(status: Exclude<Ga4VisitorStatus, "ok">): Ga4VisitorResult {
  return { status, visitors: null, sessions: null, newUsers: null };
}

async function fetchWithDeadline(
  input: RequestInfo | URL,
  init: RequestInit,
  fetchImpl: typeof fetch,
  signal: AbortSignal,
) {
  try {
    return await awaitWithDeadline(fetchImpl(input, { ...init, signal }), signal);
  } catch (error) {
    if (error instanceof Ga4DataApiError) throw error;
    if (error instanceof Error && error.name === "AbortError") {
      throw new Ga4DataApiError("request_failed", "GA4 Data API 요청 시간이 초과되었습니다.");
    }
    throw new Ga4DataApiError("request_failed", "GA4 Data API 네트워크 요청에 실패했습니다.");
  }
}

async function readJson(response: Response, signal: AbortSignal) {
  try {
    return await awaitWithDeadline(response.json(), signal);
  } catch (error) {
    if (error instanceof Ga4DataApiError) throw error;
    return null;
  }
}

async function awaitWithDeadline<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      signal.removeEventListener("abort", onAbort);
      reject(new Ga4DataApiError("request_failed", "GA4 Data API 요청 시간이 초과되었습니다."));
    };
    const cleanup = () => signal.removeEventListener("abort", onAbort);

    signal.addEventListener("abort", onAbort, { once: true });
    if (signal.aborted) {
      onAbort();
      return;
    }

    operation.then(
      (value) => {
        cleanup();
        resolve(value);
      },
      (error) => {
        cleanup();
        reject(error);
      },
    );
  });
}

function logGa4Failure(error: unknown) {
  console.error("[ops-analytics] ga4_visitors_failed", {
    errorCode: error instanceof Ga4DataApiError ? error.code : "unknown_error",
    status: error instanceof Ga4DataApiError ? error.status : undefined,
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
