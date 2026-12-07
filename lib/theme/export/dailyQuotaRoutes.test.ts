import { expect, it, vi } from "vitest";
const { currentUser } = vi.hoisted(() => ({ currentUser: vi.fn() }));
vi.mock("@/lib/billing/credits", async (original) => ({ ...await original<typeof import("@/lib/billing/credits")>(), getCurrentUserOrNull: currentUser }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/ops/dispatcher", () => ({ scheduleOpsEvent: vi.fn() }));
import { handleAsyncAndroidExportRequest } from "../android/exportRouteAsync";
import { handleAsyncIosExportRequest } from "../ios/exportRouteAsync";
it.each([handleAsyncAndroidExportRequest, handleAsyncIosExportRequest])("maps daily quota errors to 429", async (handle) => {
  currentUser.mockRejectedValue({ message: "export_daily_limit" });
  vi.spyOn(console, "error").mockImplementation(() => {});
  const response = await handle(new Request("http://localhost/export", { method: "POST" }));
  expect(response.status).toBe(429);
  expect((await response.json()).reason).toBe("export_daily_limit");
  vi.restoreAllMocks();
});
