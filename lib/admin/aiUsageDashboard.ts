import { createAdminClient } from "@/lib/supabase/server";
import { readSettings } from "./aiOperations";
import { monitoring, billing, optionalSource } from "./aiUsageCloud";

const day = 86400000;
export function kst(ms: number) {
  return new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
}
export function range(period: "7d" | "30d" | "month", now = Date.now()) {
  const today = kst(now);
  const length =
    period === "month" ? Number(today.slice(-2)) : period === "7d" ? 7 : 30;
  const midnight = Date.parse(today + "T00:00:00+09:00");
  const dates = Array.from({ length }, (_, i) =>
    kst(midnight - (length - i - 1) * day),
  );
  return {
    dates,
    start: new Date(midnight - (length - 1) * day).toISOString(),
    todayStart: new Date(midnight).toISOString(),
    end: new Date(now).toISOString(),
  };
}
export type WindowRange = ReturnType<typeof range>;
type Job = {
  created_at: string;
  kind: string;
  status: string;
  error_code: string | null;
  cost_usd: number | null;
};
type Entry = {
  type: "generation" | "export" | "refund" | "promotion" | "purchase";
  amount: number;
};
export function aggregate(dates: string[]) {
  const daily = Object.fromEntries(
    dates.map((date) => [date, { generate: 0, revision: 0, usd: 0 }]),
  );
  const counts = {
    settled: 0,
    refunded: 0,
    failed: 0,
    running: 0,
    reconciling: 0,
  };
  const credits = {
    generation: 0,
    export: 0,
    refund: 0,
    promotion: 0,
    purchase: 0,
    aiRefund: 0,
    exportRefund: 0,
    balance: 0,
  };
  let total = 0,
    refused = 0,
    usd = 0;
  return {
    job(row: Job) {
      const bin = daily[kst(Date.parse(row.created_at))];
      bin[row.kind === "generate" ? "generate" : "revision"]++;
      bin.usd += Number(row.cost_usd);
      usd += Number(row.cost_usd);
      total++;
      counts[
        Object.hasOwn(counts, row.status)
          ? (row.status as keyof typeof counts)
          : "running"
      ]++;
      if (["refused", "moderation_blocked"].includes(row.error_code ?? ""))
        refused++;
    },
    entry({ amount, type }: Entry) {
      if (amount > 0 && type === "generation") credits.aiRefund += amount;
      else if (amount > 0 && type === "export") credits.exportRefund += amount;
      else credits[type] += amount;
    },
    balance(row: { balance: number }) {
      credits.balance += row.balance;
    },
    result(cap: number) {
      const net = -credits.generation - credits.aiRefund;
      const today = daily[dates[dates.length - 1]].usd;
      const ratio = (n: number) => (total ? n / total : null);
      return {
        daily,
        counts,
        total,
        refused,
        usd,
        credits,
        net,
        today,
        cap,
        capRatio: cap ? today / cap : null,
        unit: net > 0 ? usd / net : null,
        rates: {
          ...Object.fromEntries(
            Object.entries(counts).map(([key, n]) => [key, ratio(n)]),
          ),
          refused: ratio(refused),
        },
      };
    },
  };
}

async function database(window: WindowRange) {
  const client = createAdminClient();
  const summary = aggregate(window.dates);
  async function scan<T>(
    table: string,
    columns: string,
    consume: (row: T) => void,
  ) {
    const balances = table === "credit_balances";
    const key = balances ? "user_id" : "id";
    let cursor = "";
    for (;;) {
      const query = client
        .from(table)
        .select(key + "," + columns)
        .order(key)
        .limit(500);
      if (!balances)
        query.gte("created_at", window.start).lt("created_at", window.end);
      if (cursor) query.gt(key, cursor);
      const { data, error } = await query;
      if (error || !data) throw error;
      if (!data.length) return;
      const rows = data as unknown as (T & Record<string, string>)[];
      rows.forEach(consume);
      if (rows.length < 500) return;
      cursor = rows[rows.length - 1][key];
    }
  }
  const [settings] = await Promise.all([
    readSettings(),
    scan(
      "generation_jobs",
      "created_at,kind,status,error_code,cost_usd",
      summary.job,
    ),
    scan("credit_ledger", "amount,type", summary.entry),
    scan("credit_balances", "balance", summary.balance),
  ]);
  return summary.result(settings.daily_cost_usd);
}
export async function dashboard(period: Parameters<typeof range>[0]) {
  const window = range(period);
  const [db, calls, bill] = await Promise.allSettled([
    database(window),
    optionalSource(monitoring, window),
    optionalSource(billing, window),
  ]);
  if (db.status === "rejected") throw db.reason;
  const unavailable = { available: false as const, reason: "조회 실패" };
  return {
    ...window,
    db: db.value,
    calls: calls.status === "fulfilled" ? calls.value : unavailable,
    bill: bill.status === "fulfilled" ? bill.value : unavailable,
  };
}
export type Dashboard = Awaited<ReturnType<typeof dashboard>>;
