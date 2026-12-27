import { NextResponse } from "next/server";
import { listRefundReviews, searchAdminCustomers, validateCustomerQuery } from "@/lib/admin/customers";
import { denyNonAdmin } from "@/lib/notices/adminApi";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store" };

/** `?view=review`는 환불 검토 대기 목록, `?q=`는 이메일·UUID 검색. */
export async function GET(request: Request) {
  const denied = await denyNonAdmin();
  if (denied) return denied;

  const params = new URL(request.url).searchParams;
  const review = params.get("view") === "review";
  const query = params.get("q")?.trim() ?? "";
  const invalid = review ? null : validateCustomerQuery(query);
  if (invalid) return NextResponse.json({ error: invalid }, { status: 400 });

  try {
    return NextResponse.json(review ? await listRefundReviews() : await searchAdminCustomers(query), { headers });
  } catch (error) {
    console.error("관리자 고객 목록 조회 실패", error);
    return NextResponse.json({ error: review ? "환불 검토 목록을 불러오지 못했습니다." : "고객을 검색하지 못했습니다." }, { status: 500 });
  }
}
