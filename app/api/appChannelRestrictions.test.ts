import { beforeEach, expect, it, vi } from "vitest";
const { user, prepare, android, ios } = vi.hoisted(() => ({ user: vi.fn(), prepare: vi.fn(), android: vi.fn(), ios: vi.fn() }));
vi.mock("@/lib/ops/requestObservation", () => ({ withRequestObservation: (_r: unknown, _p: unknown, _o: unknown, action: () => unknown) => action(), recordOperationFailure: vi.fn(), setObservationStage: vi.fn() }));
vi.mock("@/lib/billing/credits", () => ({ getCurrentUserOrNull: user, isBillingHoldError: () => false }));
vi.mock("@/lib/billing/paymentRepository", () => ({ prepareGroblePayment: prepare }));
vi.mock("@/lib/theme/android/androidExportStatus", () => ({ resolveAndroidExportDownload: android }));
vi.mock("@/lib/theme/ios/iosExportStatus", () => ({ resolveIosExportDownload: ios }));
import { POST } from "./billing/checkout/prepare/route";
import { GET as androidDownload } from "./export/android/download/route";
import { GET as iosDownload } from "./export/ios/download/route";
beforeEach(() => { vi.clearAllMocks(); user.mockResolvedValue(null); });
it.each([POST, androidDownload, iosDownload])("rejects native requests before auth or provider access", async handler => {
  const response = await handler(new Request("https://talktheme.shop/api/test", { headers: { "user-agent": "Android TalkThemeAndroid/1" } }));
  expect(response.status).toBe(403);
  expect((await response.json()).reason).toBe("app_channel_restricted");
  for (const dependency of [user, prepare, android, ios]) expect(dependency).not.toHaveBeenCalled();
});
it.each([POST, androidDownload, iosDownload])("preserves web authentication even with a spoofed channel header", async handler => {
  const response = await handler(new Request("https://talktheme.shop/api/test", { headers: { "user-agent": "Browser", "x-talktheme-channel": "android-play" } }));
  expect(response.status).toBe(401);
  expect(user).toHaveBeenCalledOnce();
});
