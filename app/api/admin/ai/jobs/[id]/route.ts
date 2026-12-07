import {
  adminAiAccess,
  deleteJob,
  mutationRequestError,
  operationError,
} from "@/lib/admin/aiOperations";
export const dynamic = "force-dynamic";
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const access = await adminAiAccess();
    if (access.denied) return access.denied;
    const invalid = mutationRequestError(request);
    if (invalid) return invalid;
    return await deleteJob(
      access.actor!,
      (await params).id,
      await request.json().catch(() => null),
    );
  } catch (error) {
    return operationError(error);
  }
}
