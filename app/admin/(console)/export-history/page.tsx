import AdminPageHeader, { adminPageClassName } from "@/components/admin/shell/AdminPageHeader";
import { ExportHistory } from "@/components/admin/ExportHistory";
import { requireAdmin } from "@/lib/supabase/auth";

export default async function ExportHistoryPage() {
  await requireAdmin("/admin/export-history");
  return <main className={adminPageClassName}>
    <AdminPageHeader eyebrow="Export history" title="최근 Export" description="전체 사용자 중 조건에 맞는 최근 50건입니다. 항목을 선택하면 보관 중인 파일에서 프리뷰를 만듭니다." />
    <ExportHistory />
  </main>;
}
