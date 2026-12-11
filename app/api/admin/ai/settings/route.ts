import {
  adminAiAccess,
  mutationRequestError,
  operationError,
  readSettings,
  reply,
  saveSettings,
} from "@/lib/admin/aiOperations";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const access = await adminAiAccess();
    if (access.denied) return access.denied;
    return reply({ settings: await readSettings() });
  } catch (error) {
    return operationError(error);
  }
}
export async function PATCH(request: Request) {
  try {
    const access = await adminAiAccess();
    if (access.denied) return access.denied;
    const invalid = mutationRequestError(request);
    if (invalid) return invalid;
    const body = await request.json().catch(() => null);
    return await saveSettings(access.actor!, body?.settings, body?.expected);
  } catch (error) {
    return operationError(error);
  }
}
