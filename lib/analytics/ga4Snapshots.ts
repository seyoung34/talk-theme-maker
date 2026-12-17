import { ga4ReportKinds, ga4SnapshotFilterContext, isGa4DayFinal, readGa4SnapshotReports } from "./ga4DataApi";
import { createAdminClient } from "@/lib/supabase/server";

export async function saveGa4Snapshots(day: string, force = false, now = new Date()) {
  const db = createAdminClient();
  const { data, error } = await db.from("ga4_daily_snapshots")
    .select("report_kind,status").eq("snapshot_date", day);
  if (error) throw error;
  const kinds = ga4ReportKinds.filter((kind) => force || !data?.some((row) => row.report_kind === kind && row.status === "final"));
  if (!kinds.length) return { day, status: "skipped" };
  const reports = await readGa4SnapshotReports(day, { kinds });
  const fetchedAt = new Date().toISOString();
  // Failed refreshes must retain the last successful provisional payload.
  const rows = reports.filter((report) => report.ok || !data?.some(
    (row) => row.report_kind === report.kind && row.status !== "failed",
  )).map((report) => ({
    snapshot_date: day, report_kind: report.kind,
    status: report.ok ? (isGa4DayFinal(day, now) ? "final" : "provisional") : "failed",
    payload: report.payload, filter_context: ga4SnapshotFilterContext,
    fetched_at: fetchedAt, updated_at: fetchedAt,
  }));
  if (rows.length) {
    const result = await db.from("ga4_daily_snapshots").upsert(rows, { onConflict: "snapshot_date,report_kind" });
    if (result.error) throw result.error;
  }
  return { day, reports: reports.map(({ kind, ok }) => ({ kind, ok })) };
}
