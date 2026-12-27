"use client";
import { useState, useEffect, type ReactNode } from "react";
import type { Dashboard } from "@/lib/admin/aiUsageDashboard";

const panel = "min-w-0 rounded-2xl border border-neutral-200 bg-white p-5";
const num = (n: number) =>
  n.toLocaleString("ko-KR", { maximumFractionDigits: 2 });
const pct = (n: number | null) => (n === null ? "—" : num(n * 100) + "%");
const won = (n: number) => "₩" + num(n);
const usd = (n: number) => "$" + n.toFixed(4);
const periods = { "7d": "7일", "30d": "30일", month: "이번 달" };

function Card({
  label,
  value,
  children,
}: {
  label: string;
  value: string;
  children: ReactNode;
}) {
  return (
    <section className={panel}>
      <h2 className="font-medium text-neutral-600">{label}</h2>
      <strong className="my-3 block break-words text-2xl tracking-tight">
        {value}
      </strong>
      <div className="text-xs leading-6 text-neutral-600">{children}</div>
    </section>
  );
}
function Bars({
  dates,
  series,
}: {
  dates: string[];
  series: { name: string; values: number[]; format: (v: number) => string }[];
}) {
  const values = series.flatMap((s) => s.values);
  const peak = Math.max(0, ...values);
  const floor = Math.min(0, ...values);
  const span = peak - floor || 1;
  return (
    <section className={panel}>
      <h2 className="flex flex-wrap gap-4 font-semibold">
        {series.map(({ name }, i) => (
          <span key={name} className="flex items-center gap-2">
            <i
              className={
                i
                  ? "size-2 rounded-sm bg-neutral-300"
                  : "size-2 rounded-sm bg-neutral-900"
              }
            />
            {name}
          </span>
        ))}
      </h2>
      <div className="mt-3 text-xs text-neutral-500">
        {series[0].format(peak)}
      </div>
      <div className="flex h-32 border-y border-neutral-200 bg-[linear-gradient(transparent_49%,#eee_50%,transparent_51%)]">
        {dates.map((date, i) => {
          const title =
            date +
            " · " +
            series.map((s) => s.name + " " + s.format(s.values[i])).join(" / ");
          return (
            <div
              key={date}
              tabIndex={0}
              aria-label={title}
              className="group relative flex min-w-0 flex-1 items-end justify-center gap-px hover:bg-neutral-50"
            >
              {series.map(({ name, values }, j) => (
                <div
                  key={name}
                  className={
                    j
                      ? "w-[38%] max-w-5 rounded-t-sm bg-neutral-300"
                      : "w-[38%] max-w-5 rounded-t-sm bg-neutral-900"
                  }
                  style={{
                    position: "relative",
                    bottom:
                      ((Math.min(0, values[i]) - floor) / span) * 100 + "%",
                    height: (Math.abs(values[i]) / span) * 100 + "%",
                  }}
                />
              ))}
              <span
                className={`pointer-events-none absolute bottom-full z-10 hidden w-36 rounded-lg bg-neutral-900 p-2 text-xs text-white group-hover:block group-focus:block ${i < dates.length / 2 ? "left-0" : "right-0"}`}
              >
                {title}
              </span>
            </div>
          );
        })}
      </div>
      {floor < 0 && (
        <div className="text-xs text-neutral-500">
          {series[0].format(floor)}
        </div>
      )}
      <div className="mt-2 flex text-center text-[10px] text-neutral-500">
        {dates.map((date, i) => (
          <span className="flex-1" key={date}>
            {i % Math.ceil(dates.length / 7) === 0
              ? date.slice(5).replace("-", "/")
              : ""}
          </span>
        ))}
      </div>
    </section>
  );
}
function Report({ data, cap }: { data: Dashboard; cap?: number }) {
  const { dates, db, calls, bill } = data;
  const c = db.credits;
  const limit = cap ?? db.cap;
  const items = bill.available ? bill.data.items : [];
  const infra = new Map<
    string,
    { service: string; sku: string; gross: number; net: number }
  >();
  for (const row of items) {
    if (row.service === "Gemini API") continue;
    const sum = infra.get(row.service) ?? {
      service: row.service,
      sku: "합계",
      gross: 0,
      net: 0,
    };
    sum.gross += row.gross;
    sum.net += row.net;
    infra.set(row.service, sum);
  }
  return (
    <>
      <div className="flex flex-wrap justify-between gap-1 text-xs text-neutral-500">
        <span>
          {dates[0]} – {dates.at(-1)} · KST
        </span>
        <span>
          {new Date(data.end).toLocaleTimeString("ko-KR", {
            timeZone: "Asia/Seoul",
          })}{" "}
          기준 · 청구 내역은 반영이 늦을 수 있습니다
        </span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card label="AI 생성·수정 접수" value={num(db.total) + "건"}>
          성공 {pct(db.total ? db.counts.settled / db.total : null)} · 환불{" "}
          {db.counts.refunded} · 거절 {db.refused}
          <br />
          진행 {db.counts.running} · 대사 대기 {db.counts.reconciling} · 실패{" "}
          {db.counts.failed}
        </Card>
        <Card
          label="Gemini API 호출"
          value={calls.available ? num(calls.data.total) + "회" : "—"}
        >
          {calls.available ? (
            <>
              4xx {pct(calls.data.clientRate)} · 5xx{" "}
              {pct(calls.data.serverRate)}
              <br />
              429 응답 {num(calls.data.limited)}회 · 2xx{" "}
              {num(calls.data.success)}회
            </>
          ) : (
            "Cloud Monitoring · " + calls.reason
          )}
        </Card>
        <Card
          label={bill.available ? "Gemini API 실청구액" : "DB 관측 비용 (USD)"}
          value={bill.available ? won(bill.data.gemini) : usd(db.usd)}
        >
          {bill.available
            ? "GCP 전체 " + won(bill.data.total)
            : "BigQuery · " + bill.reason}
          <br />
          오늘 {usd(db.today)} / {usd(limit)} ·{" "}
          {pct(limit ? db.today / limit : null)}
        </Card>
        <Card label="AI 순차감 크레딧" value={num(db.net) + " C"}>
          충전·지급 {num(c.purchase + c.promotion)} · 총잔액 {num(c.balance)}
          <br />
          관측 원가 {db.unit === null ? "—" : usd(db.unit) + " / C"}
        </Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Bars
          dates={dates}
          series={[
            {
              name: "일별 AI 접수",
              format: num,
              values: dates.map(
                (d) => db.daily[d].generate + db.daily[d].revision,
              ),
            },
            ...(calls.available
              ? [
                  {
                    name: "Gemini API 호출",
                    format: num,
                    values: dates.map((d) => calls.data.daily[d] ?? 0),
                  },
                ]
              : []),
          ]}
        />
        <Bars
          dates={dates}
          series={[
            bill.available
              ? {
                  name: "Gemini API 일별 순청구액 (KRW)",
                  format: won,
                  values: dates.map((d) => bill.data.daily[d] ?? 0),
                }
              : {
                  name: "일별 관측 비용 (USD)",
                  format: usd,
                  values: dates.map((d) => db.daily[d].usd),
                },
          ]}
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <section className={panel}>
          <h2 className="mb-4 font-semibold">
            모델·서비스별 청구액{" "}
            <span className="float-right text-xs font-normal text-neutral-500">
              BigQuery · KRW
            </span>
          </h2>
          {bill.available ? (
            <table className="w-full text-right text-xs">
              <thead className="text-neutral-500">
                <tr>
                  <th className="text-left">서비스 / SKU</th>
                  <th>할인 전</th>
                  <th>순청구액</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ...items.filter((i) => i.service === "Gemini API"),
                  ...infra.values(),
                ].map((row) => (
                  <tr
                    key={JSON.stringify([row.service, row.sku])}
                    className="border-b border-neutral-100"
                  >
                    <td className="py-3 pr-2 text-left break-words">
                      {row.service === "Gemini API" ? row.sku : row.service}
                    </td>
                    <td className="px-2">{won(row.gross)}</td>
                    <td className="font-semibold">{won(row.net)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            bill.reason
          )}
          <p className="mt-4 text-xs text-neutral-500">
            기간 관측 비용 {usd(db.usd)} · 작업 DB 기준
          </p>
        </section>
        <section className={panel}>
          <h2 className="mb-3 font-semibold">크레딧 원장</h2>
          {Object.entries({
            구매: c.purchase,
            프로모션: c.promotion,
            "AI 차감": c.generation,
            "Export 차감": c.export,
            "AI 환불": c.aiRefund,
            "Export 환불": c.exportRefund,
            "결제 환불": c.refund,
          }).map(([label, value]) => (
            <div
              key={label}
              className="flex justify-between border-b border-neutral-100 py-2 text-xs"
            >
              {label}
              <b>
                {value > 0 ? "+" : ""}
                {num(value)} C
              </b>
            </div>
          ))}
        </section>
      </div>
    </>
  );
}
export default function AiUsageDashboard({
  control,
  cap,
}: {
  control: ReactNode;
  cap?: number;
}) {
  const [period, setPeriod] = useState("7d");
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/admin/ai/usage?period=" + period, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then((res) => {
        if (!res.ok) throw Error();
        return res.json();
      })
      .then((value) => {
        if (!controller.signal.aborted) setData(value);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [period, refresh]);
  function reload(key: string) {
    setData(null);
    setError(false);
    setPeriod(key);
    setRefresh((n) => n + 1);
  }
  return (
    <div className="space-y-4 text-sm tabular-nums">
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <div className="flex rounded-xl bg-neutral-100 p-1">
          {Object.entries(periods).map(([key, label]) => (
            <button
              key={key}
              aria-pressed={key === period}
              className="rounded-lg px-3 py-2 font-semibold aria-pressed:bg-white aria-pressed:shadow-sm"
              onClick={() => reload(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          className="rounded-lg border border-neutral-200 px-3 py-2"
          onClick={() => reload(period)}
        >
          ↻ 새로고침
        </button>
        {control}
        <a
          className="ml-auto"
          href="https://aistudio.google.com/usage"
          target="_blank"
          rel="noreferrer"
        >
          Google AI Studio ↗
        </a>
        <a
          href="https://console.cloud.google.com/billing"
          target="_blank"
          rel="noreferrer"
        >
          GCP Billing ↗
        </a>
      </div>
      {data ? (
        <Report data={data} cap={cap} />
      ) : (
        <p role="status">
          {error
            ? "사용량을 불러오지 못했습니다. 새로고침해 주세요."
            : "사용량을 불러오는 중…"}
        </p>
      )}
    </div>
  );
}
