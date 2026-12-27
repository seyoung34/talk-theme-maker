import { exportPreview } from "@/lib/admin/exportHistory";
import { denyNonAdmin } from "@/lib/notices/adminApi";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await denyNonAdmin();
  if (denied) return denied;
  try {
    return await exportPreview((await context.params).id, request.headers.get("range"));
  } catch (error) {
    // Fetch exceptions can include the signed URL. Only emit known diagnostics.
    const code = error instanceof Error && ["gcs_output_lookup_failed", "sign_blob_failed"].includes(error.message)
      ? error.message
      : error instanceof TypeError ? "type_error"
      : error instanceof Error && error.name === "TimeoutError" ? "timeout" : "unknown";
    console.error("admin_export_preview", { code, message: "Could not resolve or stream export" });
    return new Response(null, { status: 502, headers: { "Cache-Control": "private, no-store" } });
  }
}
