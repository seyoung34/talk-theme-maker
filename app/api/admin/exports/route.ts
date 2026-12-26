import { recentExports } from "@/lib/admin/exportHistory";
import { denyNonAdmin } from "@/lib/notices/adminApi";

export async function GET(request: Request) {
  const denied = await denyNonAdmin();
  if (denied) return denied;
  try {
    return Response.json(await recentExports(new URL(request.url).searchParams), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return new Response(null, { status: 500 });
  }
}
