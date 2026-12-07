import { authorizeOpsInternalRequest } from "@/lib/ops/internalAuth";
import { sweepGenerations } from "@/lib/ops/generationSweep";
import { observeEngineQueue } from "@/lib/ops/engineQueue";

export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  const auth = authorizeOpsInternalRequest(request, process.env);
  if (!auth.ok) return Response.json({ reason: auth.reason }, { status: auth.reason === "configuration_missing" ? 503 : 401 });
  try {
    const result = await sweepGenerations();
    const queue = await observeEngineQueue();
    return Response.json({ ...result, queue }, { status: result.failures ? 503 : 200 });
  } catch {
    return Response.json({ reason: "generation_sweep_failed" }, { status: 503 });
  }
}
