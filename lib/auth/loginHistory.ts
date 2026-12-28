import { trackAnalyticsEvent } from "@/lib/analytics/ga4";

const key = "talktheme:logged-in-before";
export function hasLoginHistory() {
  try { return localStorage.getItem(key) === "1"; } catch { return false; }
}

export function rememberLogin() {
  try { localStorage.setItem(key, "1"); } catch { /* Storage may be disabled. */ }
}

export function consumeKakaoCompletion() {
  const mode = document.cookie.match(/(?:^|; *)tt_kakao_done=(signup|signin)(?:;|$)/)?.[1];
  if (!mode) return;
  document.cookie = "tt_kakao_done=; Path=/; Max-Age=0; SameSite=Lax";
  rememberLogin();
  trackAnalyticsEvent(mode === "signup" ? "signup_completed" : "login_completed", { provider: "kakao" });
}
