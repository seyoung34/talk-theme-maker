import AdminInquiriesClient from "@/components/admin/AdminInquiriesClient";
import { requireAdmin } from "@/lib/supabase/auth";
import { Suspense } from "react";
import { AdminPageLoadingState } from "@/components/admin/shell/AdminLoadingState";
import { listAdminInquiries } from "@/lib/admin/listData";
import { loadAdminInitialData } from "@/lib/admin/initialData";

export const dynamic = "force-dynamic";

export default async function AdminInquiriesPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { id } = await searchParams;
  await requireAdmin(id ? `/admin/inquiries?id=${encodeURIComponent(id)}` : "/admin/inquiries");
  return <Suspense fallback={<AdminPageLoadingState />}><InitialInquiries id={id} /></Suspense>;
}

async function InitialInquiries({ id }: { id?: string }) {
  const initialData = await loadAdminInitialData(() => listAdminInquiries("open"), "문의 목록을 불러오지 못했습니다.");
  return <AdminInquiriesClient initialId={id} initialData={initialData} />;
}
