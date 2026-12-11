import {
  fetchEngine,
  getEngineConfig,
  getEngineHeaders,
  readEngineJson,
} from "@/lib/theme/server/aiEngineProxy";
import { engineAlert } from "./engineEvents";
import { enqueueOpsEvent } from "./repository";
import { scheduleOpsEvent } from "./dispatcher";

/** Read-only health observation, including when no generation jobs are active. */
export async function observeEngineQueue() {
  const { baseUrl } = getEngineConfig();
  if (!baseUrl) return "unavailable";
  try {
    const response = await fetchEngine(`${baseUrl}/api/engine/health`, {
      method: "GET",
      headers: await getEngineHeaders("ops-monitor"),
      cache: "no-store",
    });
    if (!response.ok && response.status !== 503) {
      await response.body?.cancel();
      return "unavailable";
    }
    const payload = (await readEngineJson(response)) as {
      queue?: { paused?: unknown; status?: unknown };
      intake?: unknown;
    };
    if (payload?.intake === "paused" || (typeof payload?.queue?.paused === "boolean" ? payload.queue.paused : payload?.queue?.status === "paused")) {
      const event = engineAlert("engine.queue_paused", "image_queue");
      await enqueueOpsEvent(event);
      scheduleOpsEvent(event);
      return "paused";
    }
    if (!response.ok) return "unavailable";
    return payload?.queue?.paused === false || payload?.queue?.status === "running" ||
      payload?.queue?.status === "idle"
      ? "available"
      : "unknown";
  } catch {
    return "unavailable";
  }
}
