import { adminAiAccess, operationError } from "@/lib/admin/aiOperations";
import { readInputs } from "@/lib/admin/aiInputs";

export const dynamic = "force-dynamic";
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await adminAiAccess();
    if (access.denied) return access.denied;
    return await readInputs(access.actor!, (await params).id);
  } catch (error) {
    return operationError(error);
  }
}
