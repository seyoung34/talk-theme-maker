import { adminAiAccess, operationError } from "@/lib/admin/aiOperations";
import { readReferenceFile } from "@/lib/admin/aiReferences";

export const dynamic = "force-dynamic";
export async function GET(request: Request, { params }: { params: Promise<{ id: string; index: string }> }) {
  try {
    const access = await adminAiAccess();
    if (access.denied) return access.denied;
    const { id, index } = await params;
    return await readReferenceFile(access.actor!, id, index, request.signal);
  } catch (error) {
    return operationError(error);
  }
}
