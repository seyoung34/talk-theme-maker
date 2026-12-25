// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  analyticsConsentStorageKey,
  analyticsInternalStorageKey,
  clearInternalTraffic,
  initializeAnalytics,
  updateAnalyticsConsent,
  getAcquisitionContext,
  getAnalyticsMeasurementId,
  isInternalAnalyticsPath,
  isInternalTraffic,
  markInternalTraffic,
  productionAnalyticsSiteUrl,
  saveAnalyticsConsent,
  trackAnalyticsEvent,
  trackPurchaseOnce,
} from "@/lib/analytics/ga4";

describe("GA4 analytics", () => {
  const gtag = vi.fn();
  it("recognizes only admin path boundaries", () => {
    for (const path of ["/admin", "/admin/x", "/admin-login", "/admin-login/x"]) expect(isInternalAnalyticsPath(path)).toBe(true);
    expect(isInternalAnalyticsPath("/admin-login-other")).toBe(false);
  });

  it("loads no Google script before consent and deduplicates after consent", () => {
    document.getElementById("talktheme-ga4")?.remove();
    initializeAnalytics();
    expect(document.getElementById("talktheme-ga4")).toBeNull();
    saveAnalyticsConsent("granted");
    initializeAnalytics();
    initializeAnalytics();
    expect(document.querySelectorAll("#talktheme-ga4")).toHaveLength(1);
    document.getElementById("talktheme-ga4")?.remove();
  });

  it("immediately blocks events after revocation", () => {
    saveAnalyticsConsent("granted");
    initializeAnalytics();
    saveAnalyticsConsent("denied");
    updateAnalyticsConsent("denied");
    gtag.mockClear();
    trackAnalyticsEvent("page_view", { page_path: "/edit" });
    expect(gtag).not.toHaveBeenCalled();
    document.getElementById("talktheme-ga4")?.remove();
  });

  it("restores consent from a cookie without loading on preview origins", () => {
    document.cookie = "talktheme_analytics_consent=granted; Path=/; Secure";
    initializeAnalytics();
    expect(document.getElementById("talktheme-ga4")).not.toBeNull();
    document.getElementById("talktheme-ga4")?.remove();
    (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM.setURL("https://preview.workers.dev");
    initializeAnalytics();
    expect(document.getElementById("talktheme-ga4")).toBeNull();
  });

  it("requires consent for AI funnel events and preserves explicit platform", () => {
    const events = [
      ["gallery_viewed", { ai_tab_available: true }],
      ["template_tab_changed", { tab: "ai", from_tab: "theme", method: "keyboard" }],
      ["ai_template_card_selected", { template_key: "paper", style_template_id: "soft-paper-cut", position: 2, is_repeat: false }],
      ["ai_template_prompt_undone", { template_key: "paper" }],
      ["ai_prompt_submitted", { platform: "ios", has_references: false, reference_count: 0, template_key: "paper", prompt_edited: true }],
      ["ai_panel_opened", { entry: "user", platform: "ios", has_ai_project: true }],
      ["ai_edit_target_selected", { target: "background", source: "slot_click", supported: true }],
      ["ai_edit_target_unsupported", { target: "direct" }],
      ["ai_revision_submitted", { target: "background", platform: "ios", has_references: false, revision_index: 2 }],
      ["ai_revision_result", { outcome: "ready", duration_ms: 1500 }],
      ["ai_compare_viewed", { kind: "initial" }],
      ["ai_compare_applied", { kind: "revision", applied_roles_count: 2, overwrite_count: 1 }],
      ["ai_compare_dismissed", { kind: "initial" }],
      ["ai_role_reset_to_default", { section: "chatroom", slot_role: "chat_background" }],
      ["ai_billing_popover_opened", { context: "template", revision: false, credits_remaining: 5 }],
      ["credit_purchase_viewed", { entry_point: "ai_popover", provider: "groble" }],
      ["export_blocked_daily_limit", { platform: "ios", export_mode: "ktheme" }],
      ["export_completed", { platform: "ios", export_mode: "ktheme", charge_kind: "free" }],
      ["theme_mode_changed", { mode: "dark", source: "settings_modal" }],
      ["ai_generation_started", { entry: "edit_panel", platform: "ios", has_references: false, reference_count: 0 }],
      ["ai_first_preview_ready", { entry: "template_prompt", platform: "ios", ttfp_ms: 123, outcome: "failed", failure_kind: "safety" }],
      ["ai_result_applied", { platform: "ios", applied_revision: 2, has_bubble_fallback: true }],
      ["ai_export_started", { platform: "ios", export_mode: "ktheme", applied_revision: 2 }],
      ["ai_failure_template_clicked", { failure_kind: "safety" }],
      ["install_guide_open", { platform: "ios", device_type: "mobile" }],
      ["install_answer", { answer: "blocked", platform: "android", device_type: "desktop", reason: "security_warning" }],
    ] as const;
    for (const [name, params] of events) trackAnalyticsEvent(name, params);
    expect(gtag).not.toHaveBeenCalled();
    saveAnalyticsConsent("granted");
    trackAnalyticsEvent("template_started", { template_key: "basic", template_source: "base", platform: "android" });
    for (const [name, params] of events) {
      trackAnalyticsEvent(name, params);
      expect(gtag).toHaveBeenLastCalledWith("event", name, expect.objectContaining(params));
    }
  });

  beforeEach(() => {
    document.getElementById("talktheme-ga4")?.remove();
    vi.stubEnv("NEXT_PUBLIC_GA_MEASUREMENT_ID", "G-TEST123");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", productionAnalyticsSiteUrl);
    (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM.setURL(productionAnalyticsSiteUrl);
    window.localStorage.clear();
    window.sessionStorage.clear();
    // 동의·내부 트래픽 플래그는 쿠키에도 남는다. 지우지 않으면 앞 테스트가 뒤 테스트에 샌다.
    for (const entry of document.cookie.split(";")) {
      const name = entry.split("=")[0]?.trim();
      if (name) document.cookie = `${name}=; Path=/; Max-Age=0`;
    }
    window.history.replaceState({}, "", "/template");
    window.gtag = gtag;
    gtag.mockClear();
  });

  it("initializes granted consent before config", () => {
    saveAnalyticsConsent("granted");
    initializeAnalytics();
    const consentIndex = gtag.mock.calls.findIndex((call) => call[0] === "consent");
    const configIndex = gtag.mock.calls.findIndex((call) => call[0] === "config");
    expect(consentIndex).toBeGreaterThanOrEqual(0);
    expect(configIndex).toBeGreaterThan(consentIndex);
    document.getElementById("talktheme-ga4")?.remove();
  });

  it("does not send product events before consent", () => {
    trackAnalyticsEvent("template_started", { template_key: "basic", template_source: "base", platform: "android" });

    expect(gtag).not.toHaveBeenCalled();
  });

  it("does not send analytics from a preview origin even if the build has production analytics settings", () => {
    (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM.setURL("https://preview-talktheme.workers.dev/template");
    saveAnalyticsConsent("granted");

    trackAnalyticsEvent("page_view", { page_path: "/template" });

    expect(gtag).not.toHaveBeenCalledWith("event", "page_view", expect.anything());
  });

  it("keeps candidate_selected backward compatible and forwards asset_key only when given", () => {
    saveAnalyticsConsent("granted");
    trackAnalyticsEvent("candidate_selected", { slot_role: "main_background", section: "main", asset_source: "template" });
    expect(gtag).toHaveBeenLastCalledWith("event", "candidate_selected", expect.not.objectContaining({ asset_key: expect.anything() }));

    trackAnalyticsEvent("candidate_selected", { slot_role: "main_background", section: "main", asset_source: "admin", asset_key: "abcdef01-2345-6789-abcd-ef0123456789" });
    expect(gtag).toHaveBeenLastCalledWith("event", "candidate_selected", expect.objectContaining({ asset_source: "admin", asset_key: "abcdef01-2345-6789-abcd-ef0123456789" }));
  });

  it("does not send candidate_selected with asset_key before consent", () => {
    trackAnalyticsEvent("candidate_selected", { slot_role: "main_background", section: "main", asset_source: "admin", asset_key: "abcdef01-2345-6789-abcd-ef0123456789" });

    expect(gtag).not.toHaveBeenCalled();
  });

  it("adds the saved template context to downstream events", () => {
    saveAnalyticsConsent("granted");
    trackAnalyticsEvent("template_started", { template_key: "basic", template_source: "base", platform: "android" });
    trackAnalyticsEvent("export_completed", { platform: "android", export_mode: "apk" });

    expect(gtag).toHaveBeenLastCalledWith("event", "export_completed", expect.objectContaining({
      landing_page: "/template",
      template_key: "basic",
      template_source: "base",
      platform: "android",
      export_mode: "apk",
    }));
  });

  it("allows only approved campaign values and strips referrer paths", () => {
    saveAnalyticsConsent("granted");
    window.history.replaceState({}, "", "/template?utm_source=instagram&utm_medium=social&utm_campaign=instagram_personal_launch&utm_content=private");

    expect(getAcquisitionContext("/template")).toEqual(expect.objectContaining({
      landing_page: "/template",
      utm_source: "instagram",
      utm_medium: "social",
      utm_campaign: "instagram_personal_launch",
    }));
    expect(getAcquisitionContext("/template")).not.toHaveProperty("utm_content");
  });

  it("keeps expanded UTM values on the allowlist and drops arbitrary values", () => {
    saveAnalyticsConsent("granted");
    window.history.replaceState({}, "", "/?utm_source=naver&utm_medium=search&utm_campaign=naver_search");
    // `search`로 들어와도 저장은 GA4가 자연 검색으로 읽는 `organic`으로 한다. 이미 뿌린 링크를
    // 회수할 수 없으므로 입력은 옛 값을 받되 전송 값만 옮긴다.
    expect(getAcquisitionContext("/")).toEqual(expect.objectContaining({ utm_source: "naver", utm_medium: "organic", utm_campaign: "naver_search" }));

    window.sessionStorage.clear();
    window.history.replaceState({}, "", "/?utm_source=untrusted&utm_medium=anything&utm_campaign=free-text");
    expect(getAcquisitionContext("/")).not.toEqual(expect.objectContaining({ utm_source: expect.anything(), utm_medium: expect.anything(), utm_campaign: expect.anything() }));
  });

  /**
   * GA4는 `page_location` 안의 `utm_*`를 읽어 세션 소스·매체·캠페인을 채우고, 그 값으로 채널
   * 그룹을 정한다. 예전에는 여기서 쿼리를 통째로 잘라 보내 캠페인 귀속이 끊겨 있었고,
   * 운영 속성에서 `Unassigned`가 최다 세션이었다. 그런데 이 파일에 `page_location` 검증이
   * 하나도 없어 결함이 그대로 통과했다.
   */
  it("carries approved campaign values in page_location so GA4 can attribute the session", () => {
    saveAnalyticsConsent("granted");
    window.history.replaceState({}, "", "/template?utm_source=instagram&utm_medium=social&utm_campaign=instagram_personal_launch");
    trackAnalyticsEvent("template_started", { template_key: "basic", template_source: "base", platform: "android" });

    const [, , params] = gtag.mock.calls.at(-1)!;
    expect(params.page_location).toContain("utm_source=instagram");
    expect(params.page_location).toContain("utm_medium=social");
    expect(params.page_location).toContain("utm_campaign=instagram_personal_launch");
  });

  it("rebuilds page_location instead of forwarding the original query", () => {
    // 원본 쿼리에는 로그인 returnTo·오류 코드처럼 무엇이든 들어올 수 있다. 그대로 보내면
    // 개인정보가 분석 도구로 샌다. 허용 목록을 통과한 값만 다시 조립해야 한다.
    saveAnalyticsConsent("granted");
    window.history.replaceState({}, "", "/template?utm_source=instagram&utm_medium=social&returnTo=%2Faccount&token=secret");
    trackAnalyticsEvent("template_started", { template_key: "basic", template_source: "base", platform: "android" });

    const [, , params] = gtag.mock.calls.at(-1)!;
    expect(params.page_location).toContain("utm_source=instagram");
    expect(params.page_location).not.toContain("returnTo");
    expect(params.page_location).not.toContain("token");
  });

  it("sends no campaign query when the visit has no approved UTM", () => {
    saveAnalyticsConsent("granted");
    window.history.replaceState({}, "", "/template");
    trackAnalyticsEvent("template_started", { template_key: "basic", template_source: "base", platform: "android" });

    const [, , params] = gtag.mock.calls.at(-1)!;
    expect(params.page_location).not.toContain("?");
  });

  it("rewrites the medium GA4 does not recognise", () => {
    // `search`는 GA4 채널 규칙에 없어 Unassigned 로 떨어진다. 자연 검색 규칙은 `organic`이다.
    saveAnalyticsConsent("granted");
    window.history.replaceState({}, "", "/?utm_source=naver&utm_medium=search&utm_campaign=naver_search");
    trackAnalyticsEvent("template_started", { template_key: "basic", template_source: "base", platform: "android" });

    const [, , params] = gtag.mock.calls.at(-1)!;
    expect(params.page_location).toContain("utm_medium=organic");
    expect(params.page_location).not.toContain("utm_medium=search");
  });

  it("tags events from a device marked as internal traffic", () => {
    window.localStorage.setItem(analyticsConsentStorageKey, "granted");
    markInternalTraffic();

    trackAnalyticsEvent("page_view", { page_path: "/template" });

    expect(gtag).toHaveBeenCalledWith("event", "page_view", expect.objectContaining({ traffic_type: "internal" }));
  });

  it("tags every admin path as internal before the session lookup completes", () => {
    saveAnalyticsConsent("granted");
    window.history.replaceState({}, "", "/admin/theme-assets");

    expect(isInternalAnalyticsPath(window.location.pathname)).toBe(true);
    trackAnalyticsEvent("page_view", { page_path: "/admin/theme-assets" });

    expect(gtag).toHaveBeenCalledWith("event", "page_view", expect.objectContaining({ traffic_type: "internal" }));
  });

  it("does not enable the production measurement ID on a non-production site URL", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");

    expect(getAnalyticsMeasurementId()).toBeNull();
  });

  it("leaves normal visitor events untagged", () => {
    window.localStorage.setItem(analyticsConsentStorageKey, "granted");

    trackAnalyticsEvent("page_view", { page_path: "/template" });

    expect(gtag).toHaveBeenCalledWith("event", "page_view", expect.not.objectContaining({ traffic_type: expect.anything() }));
  });

  it("keeps the internal mark when localStorage is unavailable, via the cookie fallback", () => {
    markInternalTraffic();
    window.localStorage.removeItem(analyticsInternalStorageKey);

    expect(isInternalTraffic()).toBe(true);
  });

  it("clears the device mark when the current session is not an admin", () => {
    markInternalTraffic();
    clearInternalTraffic();

    expect(isInternalTraffic()).toBe(false);
  });

  it("sends a purchase transaction only once per tab", () => {
    window.localStorage.setItem(analyticsConsentStorageKey, "granted");
    const params = { currency: "KRW", value: 1000, items: [{ item_id: "credit-1", item_name: "1 credit", price: 1000, quantity: 1 }] };

    trackPurchaseOnce("transaction-1", params);
    trackPurchaseOnce("transaction-1", params);

    expect(gtag.mock.calls.filter((call) => call[0] === "event" && call[1] === "purchase")).toHaveLength(1);
    expect(gtag).toHaveBeenCalledWith("event", "purchase", expect.objectContaining({ transaction_id: "transaction-1" }));
  });
});
