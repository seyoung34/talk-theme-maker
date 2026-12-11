import { NextResponse } from "next/server";
import { listTemplates } from "@/lib/admin/aiTemplatesApi";
export async function GET() {
  try { return NextResponse.json({ templates: await listTemplates(true) }, { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } }); }
  catch { return NextResponse.json({ error: "템플릿을 불러오지 못했습니다." }, { status: 503 }); }
}
