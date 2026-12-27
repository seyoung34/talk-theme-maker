import { NextResponse } from "next/server";
import { isCustomerId, loadAdminCustomerDetail } from "@/lib/admin/customers";
import { denyNonAdmin } from "@/lib/notices/adminApi";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await denyNonAdmin();
  if (denied) return denied;

  const { id } = await params;
  if (!isCustomerId(id)) return NextResponse.json({ error: "사용자 ID 형식이 올바르지 않습니다." }, { status: 400 });

  try {
    const customer = await loadAdminCustomerDetail(id);
    if (!customer) return NextResponse.json({ error: "고객을 찾을 수 없습니다." }, { status: 404 });
    return NextResponse.json({ customer }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("관리자 고객 상세 조회 실패", error);
    return NextResponse.json({ error: "고객 정보를 불러오지 못했습니다." }, { status: 500 });
  }
}
