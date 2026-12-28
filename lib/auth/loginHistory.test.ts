// @vitest-environment happy-dom
import { expect, it, vi } from "vitest";
import { trackAnalyticsEvent } from "@/lib/analytics/ga4";
import { consumeKakaoCompletion, hasLoginHistory } from "./loginHistory";

vi.mock("@/lib/analytics/ga4", () => ({ trackAnalyticsEvent: vi.fn() }));
it.each([["signup", "signup_completed"], ["signin", "login_completed"]])("consumes %s callback once", (mode, event) => {
  vi.clearAllMocks();
  localStorage.clear();
  document.cookie = "tt_kakao_done=" + mode + "; Path=/";
  consumeKakaoCompletion();
  consumeKakaoCompletion();
  expect(hasLoginHistory()).toBe(true);
  expect(trackAnalyticsEvent).toHaveBeenCalledOnce();
  expect(trackAnalyticsEvent).toHaveBeenCalledWith(event, { provider: "kakao" });
});
