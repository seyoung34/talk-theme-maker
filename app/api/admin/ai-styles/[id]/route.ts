import { getAdminStyle } from "@/lib/admin/aiStylesApi";
type Context = { params: Promise<{ id: string }> };
export const GET = async (_request: Request, context: Context) => getAdminStyle((await context.params).id);
