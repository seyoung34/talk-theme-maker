import {
  getImpersonatedAccessToken,
  readGcpOidcConfig,
} from "@/lib/theme/export/buildJobClient";
import type { WindowRange } from "./aiUsageDashboard";

const project = () =>
  process.env.GCP_PROJECT_ID || "project-78d94000-bff9-4358-821";
async function token(scope: string, signal: AbortSignal) {
  return getImpersonatedAccessToken(
    process.env.GCP_MONITORING_SA_EMAIL ||
      process.env.ENGINE_INVOKER_SA_EMAIL ||
      "talktheme-engine-invoker@project-78d94000-bff9-4358-821.iam.gserviceaccount.com",
    readGcpOidcConfig(),
    { scopes: ["https://www.googleapis.com/auth/" + scope], signal },
  );
}
export async function optionalSource<T>(
  load: (window: WindowRange, signal: AbortSignal) => Promise<T>,
  window: WindowRange,
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    return {
      available: true as const,
      data: await load(window, controller.signal),
    };
  } catch {
    return {
      available: false as const,
      reason: controller.signal.aborted
        ? "조회 시간 초과"
        : "연결 설정 또는 데이터 확인 필요",
    };
  } finally {
    clearTimeout(timer);
  }
}
function numeric(raw: string) {
  if (!raw?.trim() || !Number.isFinite(Number(raw))) throw Error();
  return Number(raw);
}
type Series = {
  metric: { labels: { response_code_class: string; response_code: string } };
  points: { interval: { endTime: string }; value: { int64Value: string } }[];
};
export async function monitoring(window: WindowRange, signal: AbortSignal) {
  const auth = await token("monitoring.read", signal);
  const daily: Record<string, number> = {};
  let total = 0,
    success = 0,
    client = 0,
    server = 0,
    limited = 0;
  // Alignment buckets end at the requested end time. Keep today's partial day separate.
  for (const [start, end] of [
    [window.start, window.todayStart],
    [window.todayStart, window.end],
  ]) {
    if (start === end) continue;
    const params = new URLSearchParams({
      filter:
        'metric.type="serviceruntime.googleapis.com/api/request_count" AND resource.type="consumed_api" AND resource.labels.service="generativelanguage.googleapis.com"',
      "interval.startTime": start,
      "interval.endTime": end,
      "aggregation.alignmentPeriod": "86400s",
      "aggregation.perSeriesAligner": "ALIGN_SUM",
      "aggregation.crossSeriesReducer": "REDUCE_SUM",
    });
    for (const field of ["response_code_class", "response_code"])
      params.append("aggregation.groupByFields", "metric.label." + field);
    for (;;) {
      const res = await fetch(
        `https://monitoring.googleapis.com/v3/projects/${encodeURIComponent(project())}/timeSeries?${params}`,
        {
          signal,
          headers: { Authorization: "Bearer " + auth },
          cache: "no-store",
        },
      );
      if (!res.ok) throw Error();
      const page: {
        timeSeries?: Series[];
        nextPageToken?: string;
        executionErrors?: unknown[];
        unreachable?: string[];
      } = await res.json();
      if (page.executionErrors?.length || page.unreachable?.length)
        throw Error();
      for (const series of page.timeSeries ?? []) {
        const labels = series.metric.labels;
        for (const point of series.points) {
          const n = numeric(point.value.int64Value);
          const date = new Date(
            Date.parse(point.interval.endTime) + 9 * 3600000 - 1,
          )
            .toISOString()
            .slice(0, 10);
          daily[date] = (daily[date] ?? 0) + n;
          total += n;
          switch (labels.response_code_class) {
            case "2xx":
              success += n;
              break;
            case "4xx":
              client += n;
              break;
            case "5xx":
              server += n;
              break;
          }
          if (labels.response_code === "429") limited += n;
        }
      }
      if (!page.nextPageToken) break;
      params.set("pageToken", page.nextPageToken);
    }
  }
  return {
    daily,
    total,
    success,
    client,
    server,
    limited,
    clientRate: total ? client / total : null,
    serverRate: total ? server / total : null,
  };
}

export async function billing(window: WindowRange, signal: AbortSignal) {
  const table =
    process.env.GCP_BILLING_EXPORT_TABLE ||
    "project-78d94000-bff9-4358-821.billing_export.gcp_billing_export_v1_013CD8_1E3DD4_F4CD50";
  if (!/^[a-z0-9-]+\.[a-zA-Z0-9_]+\.[a-zA-Z0-9_]+$/.test(table)) throw Error();
  const auth = await token("bigquery.readonly", signal);
  const query = `SELECT DATE(usage_start_time,'Asia/Seoul') AS day,
 IF(cost_type IN ('tax','adjustment','rounding_error'), 'Invoice', service.description) AS provider,
 COALESCE(sku.description,cost_type) AS item, currency,
 SUM(cost) AS gross_cost,
 SUM(cost + IFNULL((SELECT SUM(c.amount) FROM UNNEST(credits) c),0)) AS net_cost
 FROM \`${table}\` WHERE usage_start_time >= @start_time AND usage_start_time < @end_time
 AND (project.id = @project_id OR project.id IS NULL)
 GROUP BY 1,2,3,4 ORDER BY 2,3,1`;
  const queryParameters = Object.entries({
    start_time: window.start,
    end_time: window.end,
    project_id: project(),
  }).map(([name, value]) => ({
    name,
    parameterType: { type: name === "project_id" ? "STRING" : "TIMESTAMP" },
    parameterValue: { value },
  }));
  const res = await fetch(
    `https://bigquery.googleapis.com/bigquery/v2/projects/${encodeURIComponent(project())}/queries`,
    {
      method: "POST",
      signal,
      headers: {
        Authorization: "Bearer " + auth,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        query,
        queryParameters,
        parameterMode: "NAMED",
        location: "US",
        useLegacySql: false,
        timeoutMs: 6000,
      }),
    },
  );
  if (!res.ok) throw Error();
  const result: {
    jobComplete: boolean;
    pageToken?: string;
    rows?: { f: { v: string }[] }[];
  } = await res.json();
  if (!result.jobComplete || result.pageToken || !result.rows?.length)
    throw Error();
  const items = new Map<
    string,
    { service: string; sku: string; gross: number; net: number }
  >();
  const daily: Record<string, number> = {};
  let total = 0,
    gemini = 0;
  for (const row of result.rows) {
    const [date, service, sku, currency, gross, net] = row.f.map(
      (cell) => cell.v,
    );
    if (currency !== "KRW" || !service || !sku) throw Error();
    const key = JSON.stringify([service, sku]);
    const item = items.get(key) ?? { service, sku, gross: 0, net: 0 };
    item.gross += numeric(gross);
    const amount = numeric(net);
    item.net += amount;
    items.set(key, item);
    total += amount;
    if (service === "Gemini API") {
      gemini += amount;
      daily[date] = (daily[date] ?? 0) + amount;
    }
  }
  return {
    currency: "KRW",
    total,
    gemini,
    daily,
    items: [...items.values()].sort((a, b) => b.net - a.net),
  };
}
