import { adminAiAccess, operationError } from "@/lib/admin/aiOperations";
import { readResultFile } from "@/lib/admin/aiResultPreview";
export const dynamic = "force-dynamic";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; path: string[] }> },
) {
  try {
    const access = await adminAiAccess();
    if (access.denied) return access.denied;
    const { id, path } = await params;
    return await readResultFile(access.actor!, id, path, request.signal);
  } catch (error) {
    return operationError(error);
  }
}
