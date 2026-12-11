import { adminTemplates } from "@/lib/admin/aiTemplatesApi";
type Context = { params: Promise<{ id: string }> };
export const PATCH = async (request: Request, context: Context) => adminTemplates(request, (await context.params).id);
export const DELETE = PATCH;
