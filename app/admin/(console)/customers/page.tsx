import AdminCustomersClient from "@/components/admin/AdminCustomersClient";
import { requireAdmin } from "@/lib/supabase/auth";

export const dynamic = "force-dynamic";

export default async function AdminCustomersPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { id } = await searchParams;
  await requireAdmin(id ? `/admin/customers?id=${encodeURIComponent(id)}` : "/admin/customers");
  return <AdminCustomersClient id={id} />;
}
