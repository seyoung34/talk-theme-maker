import { adminAiAccess, operationError } from "@/lib/admin/aiOperations";
import { readReferences } from "@/lib/admin/aiReferences";

export const dynamic = "force-dynamic";
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await adminAiAccess();
    if (access.denied) return access.denied;
    return await readReferences(access.actor!, (await params).id, request.signal);
  } catch (error) {
    return operationError(error);
  }
}
