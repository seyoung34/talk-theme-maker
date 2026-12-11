import AdminAiTemplatesClient from "@/components/admin/AdminAiTemplatesClient";
import { requireAdmin } from "@/lib/supabase/auth";
export const dynamic = "force-dynamic";
export default async function AdminAiTemplatesPage() {
  await requireAdmin("/admin/ai-templates");
  return <AdminAiTemplatesClient />;
}
