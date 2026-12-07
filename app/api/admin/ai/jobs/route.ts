import {
  adminAiAccess,
  listJobs,
  operationError,
} from "@/lib/admin/aiOperations";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const access = await adminAiAccess();
    if (access.denied) return access.denied;
    return await listJobs(new URL(request.url));
  } catch (error) {
    return operationError(error);
  }
}
