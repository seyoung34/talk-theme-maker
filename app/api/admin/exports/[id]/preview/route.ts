import { exportPreview } from "@/lib/admin/exportHistory";
import { denyNonAdmin } from "@/lib/notices/adminApi";

export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await denyNonAdmin();
  if (denied) return denied;
  try {
    return await exportPreview((await context.params).id);
  } catch {
    return new Response(null, { status: 502 });
  }
}
