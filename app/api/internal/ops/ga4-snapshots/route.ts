import { NextResponse } from "next/server";
import { authorizeOpsInternalRequest } from "@/lib/ops/internalAuth";
import { getPreviousOpsDay, validateCompletedOpsDay } from "@/lib/ops/dailySummary";
import { saveGa4Snapshots } from "@/lib/analytics/ga4Snapshots";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = authorizeOpsInternalRequest(request);
  if (!auth.ok) return NextResponse.json({ reason: auth.reason }, {
    status: auth.reason === "configuration_missing" ? 503 : 401,
  });
  const params = new URL(request.url).searchParams;
  const now = new Date();
  const day = params.get("date")?.trim() ?? getPreviousOpsDay(now);
  const validation = validateCompletedOpsDay(day);
  if (!validation.ok) return NextResponse.json({ reason: validation.reason }, { status: 400 });
  const finalDay = getPreviousOpsDay(new Date(now.getTime() - 2 * 86400000));
  const results = [];
  // Keep storage failures isolated by day as well as API failures by report.
  for (const date of new Set([day, finalDay])) {
    try { results.push(await saveGa4Snapshots(date, params.get("force") === "1", now)); }
    catch { results.push({ day: date, status: "failed" }); }
  }
  return NextResponse.json({ results }, { status: results.some((r) => "status" in r && r.status === "failed") ? 500 : 200 });
}
