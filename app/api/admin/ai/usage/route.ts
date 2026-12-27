import { adminAiAccess, operationError, reply } from "@/lib/admin/aiOperations";
import { dashboard } from "@/lib/admin/aiUsageDashboard";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const access = await adminAiAccess();
    if (access.denied) return access.denied;
    const period = new URL(request.url).searchParams.get("period") ?? "7d";
    if (period !== "7d" && period !== "30d" && period !== "month")
      return reply({ error: "조회 기간을 확인해 주세요." }, 400);
    return reply(await dashboard(period));
  } catch (error) {
    return operationError(error);
  }
}
