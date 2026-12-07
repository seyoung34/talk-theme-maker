import { requireAdmin } from "@/lib/supabase/auth";
import AdminPageHeader, {
  adminPageClassName,
} from "@/components/admin/shell/AdminPageHeader";
import AiOperationsConsole from "@/components/admin/AiOperationsConsole";
export const dynamic = "force-dynamic";
export default async function AdminAiPage() {
  await requireAdmin("/admin/ai");
  return (
    <main className={adminPageClassName}>
      <AdminPageHeader
        eyebrow="AI operations"
        title="AI 관제"
        description="생성 접수 제어 · 최근 작업과 실패 조회 · 엔진 데이터 정리"
      />
      <AiOperationsConsole />
    </main>
  );
}
