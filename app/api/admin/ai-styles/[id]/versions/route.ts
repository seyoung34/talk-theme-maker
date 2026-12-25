import { createAdminStyleVersion } from "@/lib/admin/aiStylesApi";
type Context = { params: Promise<{ id: string }> };
export const POST = async (request: Request, context: Context) => createAdminStyleVersion(request, (await context.params).id);
