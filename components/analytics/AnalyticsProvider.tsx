"use client";

import { consumeKakaoCompletion } from "@/lib/auth/loginHistory";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Cookie } from "lucide-react";
import { PolicyLink } from "@/components/policy/PolicyLink";
import { useAppChannel } from "@/components/runtime/AppChannelProvider";
import { useAppBack } from "@/components/runtime/useAppBack";
import { openAnalyticsSettingsEvent } from "./openAnalyticsSettings";
import { initializeAnalytics, getAcquisitionContext, getAnalyticsConsent, isAnalyticsEnabledForOrigin, saveAnalyticsConsent, trackAnalyticsEvent, updateAnalyticsConsent, type AnalyticsConsent } from "@/lib/analytics/ga4";

export const landingConsentDelayMs = 3000;
export const editorConsentDelayMs = 5000;

function AnalyticsPageTracker({ consent }: { consent: AnalyticsConsent | null }) {
  const pathname = usePathname();

  useEffect(() => {
    // Also re-fires when consent flips to "granted" (component stays mounted across the consent
    // transition now), since that's the point at which the pending page_view should actually send.
    if (consent !== "granted") return;
    initializeAnalytics();
    trackAnalyticsEvent("page_view", { page_path: pathname, ...getAcquisitionContext(pathname) });
  }, [pathname, consent]);

  return null;
}

export default function AnalyticsProvider() {
  const { isAndroidPlayApp } = useAppChannel();
  const pathname = usePathname();
  const [isAnalyticsEnabled, setIsAnalyticsEnabled] = useState(false);
  const [consent, setConsent] = useState<AnalyticsConsent | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isConsentPromptReady, setIsConsentPromptReady] = useState(pathname !== "/" && pathname !== "/edit");
  const isEditor = pathname === "/edit";
  const editorPosition = "fixed inset-x-3 top-[calc(env(safe-area-inset-top)+72px)] z-30 mx-auto max-w-sm rounded-xl border border-neutral-200 bg-white p-3 shadow-sm md:inset-x-auto md:left-36 md:top-auto md:bottom-4";

  useEffect(() => {
    consumeKakaoCompletion();
    setIsAnalyticsEnabled(isAnalyticsEnabledForOrigin(window.location.origin));
    const initialConsent = getAnalyticsConsent();
    setConsent(initialConsent);
  }, []);

  useEffect(() => {
    if (pathname !== "/" && pathname !== "/edit") {
      setIsConsentPromptReady(true);
      return;
    }

    setIsConsentPromptReady(false);
    const timer = window.setTimeout(() => setIsConsentPromptReady(true), pathname === "/edit" ? editorConsentDelayMs : landingConsentDelayMs);
    return () => window.clearTimeout(timer);
  }, [pathname]);

  useEffect(() => {
    const openSettings = () => setIsSettingsOpen(true);
    window.addEventListener(openAnalyticsSettingsEvent, openSettings);
    return () => window.removeEventListener(openAnalyticsSettingsEvent, openSettings);
  }, []);
  useAppBack(isAndroidPlayApp && isAnalyticsEnabled && isSettingsOpen, () => setIsSettingsOpen(false));

  const chooseConsent = (nextConsent: AnalyticsConsent) => {
    saveAnalyticsConsent(nextConsent);
    updateAnalyticsConsent(nextConsent);
    setConsent(nextConsent);
    setIsSettingsOpen(false);
  };

  if (!isAnalyticsEnabled) return null;

  if (isAndroidPlayApp) {
    const isPrompt = isConsentPromptReady && consent === null;
    return (
      <>
        <AnalyticsPageTracker consent={consent} />
        {isPrompt || isSettingsOpen ? (
          <aside data-analytics-dialog className={isEditor ? editorPosition : "fixed inset-x-3 bottom-[calc(var(--app-tab-bar-height,0px)+12px)] z-[45] mx-auto max-w-xl rounded-2xl border border-tt-line bg-tt-surface p-4 shadow-tt-dialog"} role="dialog" aria-label="이용 분석 설정">
            <p className="text-sm font-medium leading-5 text-tt-ink-soft">{isPrompt ? "이용 분석을 허용할까요?" : consent === "granted" ? "이용 분석을 허용하고 있어요." : "이용 분석을 허용하지 않고 있어요."} <PolicyLink slug="privacy" className="font-semibold underline underline-offset-2">개인정보 처리방침</PolicyLink></p>
            <div className="mt-3 flex justify-end gap-2">
              <button type="button" className="min-h-11 rounded-xl border border-tt-line-strong px-4 text-sm font-semibold text-tt-ink-soft" onClick={() => (isPrompt ? chooseConsent("denied") : setIsSettingsOpen(false))}>{isPrompt ? "허용 안 함" : "닫기"}</button>
              <button type="button" className="min-h-11 rounded-xl bg-tt-ink px-4 text-sm font-semibold text-tt-surface" onClick={() => chooseConsent(consent === "granted" ? "denied" : "granted")}>{consent === "granted" ? "허용 안 함으로 바꾸기" : "허용"}</button>
            </div>
          </aside>
        ) : null}
      </>
    );
  }

  return (
    <>
      <AnalyticsPageTracker consent={consent} />
      {isConsentPromptReady && consent === null ? (
        <aside data-analytics-dialog className={isEditor ? editorPosition : "fixed inset-x-4 bottom-4 z-[200] mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-4 shadow-xl sm:flex sm:items-center sm:gap-4"} role="dialog" aria-label="분석 쿠키 동의">
          <p className="text-sm font-medium leading-5 text-slate-700">{isEditor ? "이용 분석 쿠키를 허용할까요? 거부해도 편집할 수 있어요." : "서비스 이용 흐름을 분석하기 위해 분석 쿠키를 사용합니다. 동의 전에는 분석 쿠키와 사용자 행동 이벤트를 수집하지 않습니다."} <Link href="/privacy" className="font-semibold underline underline-offset-2">개인정보 처리방침</Link></p>
          <div className="mt-3 flex shrink-0 justify-end gap-2 sm:mt-0">
            <button type="button" className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700" onClick={() => chooseConsent("denied")}>거부</button>
            <button type="button" className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white" onClick={() => chooseConsent("granted")}>동의</button>
          </div>
        </aside>
      ) : null}
      {!isEditor && consent !== null ? (
        <button
          type="button"
          className="fixed bottom-3 left-3 z-[200] grid size-10 place-items-center rounded-full bg-white/90 text-slate-600 shadow-sm ring-1 ring-slate-200 transition hover:bg-white hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-700"
          aria-label="분석 쿠키 설정"
          data-cookie-settings=""
          title="분석 쿠키 설정"
          onClick={() => setIsSettingsOpen(true)}
        >
          <Cookie size={18} aria-hidden="true" />
        </button>
      ) : null}
      {isSettingsOpen ? (
        <aside data-analytics-dialog className={isEditor ? editorPosition : "fixed inset-x-4 bottom-4 z-[201] mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-4 shadow-xl"} role="dialog" aria-label="분석 쿠키 설정">
          <p className="text-sm font-medium leading-5 text-slate-700">{consent === "granted" ? "분석 쿠키를 끄면 이 브라우저에서 이후 분석 이벤트를 전송하지 않습니다." : "분석 쿠키를 켜면 동의 이후의 서비스 이용 흐름을 분석합니다."} <Link href="/privacy" className="font-semibold underline underline-offset-2">개인정보 처리방침</Link></p>
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700" onClick={() => setIsSettingsOpen(false)}>{consent === "granted" ? "유지" : "닫기"}</button>
            <button type="button" className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white" onClick={() => chooseConsent(consent === "granted" ? "denied" : "granted")}>{consent === "granted" ? "분석 쿠키 끄기" : "분석 쿠키 켜기"}</button>
          </div>
        </aside>
      ) : null}
    </>
  );
}
