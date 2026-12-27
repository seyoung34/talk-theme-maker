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
        eyebrow="Usage & billing"
        title="AI 사용량"
      />
      <AiOperationsConsole />
    </main>
  );
}
