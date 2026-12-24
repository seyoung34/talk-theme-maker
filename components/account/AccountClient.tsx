"use client";
import { BillingLink } from "@/components/runtime/BillingLink";
import { useAppChannel } from "@/components/runtime/AppChannelProvider";

import { clearAiAssetCache } from "@/lib/theme/engineResult/assetCache";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, ArrowRight, Coins, Download, LoaderCircle, Megaphone, MessageSquare, Receipt, RefreshCw, ShieldCheck, Sparkles, Star } from "lucide-react";
import SiteHeader from "@/components/layout/SiteHeader";
import AccountCarousel from "@/components/account/AccountCarousel";
import type { AccountExportDto, AccountMeResponse, CreditLedgerEntryDto, ExportDownloadLinkResponse } from "@/lib/billing/apiTypes";
import { creditLedgerFetchLimit, creditLedgerPageSize, describeCreditLedgerEntry, formatCreditLedgerAmount } from "@/lib/billing/creditLedger";
import { chunkIntoPages } from "@/lib/shared/paging";
import { getExportDownloadState } from "@/lib/theme/android/outputRetention";
import { cancelAsyncExport } from "@/components/project/exportClient";
import { readJsonResponse } from "@/lib/shared/api/http";
import { buildExportHandoffPath, normalizeExportJobId } from "@/lib/shared/exportHandoff";
import { createClient } from "@/lib/supabase/client";
import { trackAnalyticsEvent } from "@/lib/analytics/ga4";
import { claimSignupBonusFromClient } from "@/lib/billing/signupBonusClient";
import { deleteLocalUserThemeData } from "@/lib/theme/project/deleteLocalUserData";
import InAppBrowserNotice from "@/components/common/InAppBrowserNotice";

export default function AccountClient() {
  const { isAndroidPlayApp } = useAppChannel();
  const searchParams = useSearchParams();
  const highlightedExportId = useMemo(
    () => normalizeExportJobId(searchParams.get("highlight")),
    [searchParams],
  );
  const exportsSectionRef = useRef<HTMLElement | null>(null);
  const didScrollToExportsRef = useRef(false);
  const [me, setMe] = useState<AccountMeResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [isDeletionOpen, setIsDeletionOpen] = useState(false);
  const [deletionConfirmation, setDeletionConfirmation] = useState("");
  const [deletionError, setDeletionError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const refreshMe = useCallback(async () => {
    setAccountError(null);
    try {
      const bonusClaim = await claimSignupBonusFromClient().catch(() => null);
      if (bonusClaim?.granted && bonusClaim.campaignKey) {
        trackAnalyticsEvent("signup_bonus_granted", { campaign_key: bonusClaim.campaignKey, credits_granted: bonusClaim.creditsGranted ?? 0 });
      }
      const response = await fetch("/api/me", { cache: "no-store" });
      const payload = await readJsonResponse<AccountMeResponse>(response);
      if (!response.ok) throw new Error(payload.error);
      setMe(payload);
    } catch {
      setAccountError("계정 정보를 불러오지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { void refreshMe(); }, [refreshMe]);

  const ledgerTotal = me?.ledger?.length ?? 0;
  const accountId = me?.user?.id ?? null;
  const pendingExportKey = (me?.exports ?? [])
    .filter((item) => (item.platform === "android" || item.platform === "ios") && item.status === "pending")
    .map((item) => `${item.id}:${item.platform}`)
    .join("|");

  useEffect(() => {
    if (!accountId || !pendingExportKey) return;
    let isChecking = false;
    const checkPendingExports = async () => {
      if (isChecking || document.visibilityState !== "visible") return;
      isChecking = true;
      try {
        const pendingJobs = pendingExportKey.split("|").map((value) => {
          const [id, platform] = value.split(":");
          return { id, platform: platform === "ios" ? "ios" : "android" } as const;
        });
        await Promise.all(pendingJobs.map(({ id, platform }) => fetch(`/api/export/${platform}/status?jobId=${encodeURIComponent(id)}`, { cache: "no-store" }).catch(() => undefined)));
        await refreshMe();
      } finally {
        isChecking = false;
      }
    };
    void checkPendingExports();
    const interval = window.setInterval(() => { void checkPendingExports(); }, 10_000);
    const handleVisibilityChange = () => { if (document.visibilityState === "visible") void checkPendingExports(); };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [accountId, pendingExportKey, refreshMe]);

  const deleteAccount = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isDeleting) return;
    if (deletionConfirmation !== "탈퇴") {
      setDeletionError("확인 문구로 '탈퇴'를 정확히 입력해 주세요.");
      return;
    }

    setIsDeleting(true);
    setDeletionError(null);
    try {
      const response = await fetch("/api/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation: deletionConfirmation }),
      });
      const payload = await readJsonResponse<{ deleted?: boolean; error?: string }>(response);
      if (!response.ok || !payload.deleted) throw new Error(payload.error);
      await deleteLocalUserThemeData().catch((error) => {
        console.error("Failed to clear local user theme data after account deletion", error);
      });
      await clearAiAssetCache();
      await createClient().auth.signOut().catch(() => undefined);
      window.location.assign("/login?accountDeleted=1");
    } catch (error) {
      setDeletionError(error instanceof Error && error.message ? error.message : "회원탈퇴를 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.");
      setIsDeleting(false);
    }
  };

  useEffect(() => {
    if (isLoading || didScrollToExportsRef.current) return;
    const hasExportsHash = typeof window !== "undefined" && window.location.hash === "#exports";
    if (!hasExportsHash && !highlightedExportId) return;
    didScrollToExportsRef.current = true;
    const target =
      (highlightedExportId
        ? document.getElementById(`export-row-${highlightedExportId}`)
        : null) ?? exportsSectionRef.current;
    target?.scrollIntoView?.({ behavior: "smooth", block: "center" });
  }, [highlightedExportId, isLoading, me?.exports]);

  const loginReturnTo = useMemo(() => {
    if (highlightedExportId) {
      return buildExportHandoffPath(highlightedExportId);
    }
    if (typeof window !== "undefined" && window.location.hash === "#exports") {
      return "/account#exports";
    }
    return "/account";
  }, [highlightedExportId]);

  const provider = me?.profile?.provider === "kakao" ? "카카오" : "이메일";

  return (
    <main className="min-h-screen overflow-x-clip bg-[var(--tt-canvas)] text-[var(--color-on-background)]">
      <SiteHeader currentPath="/account" />
      <InAppBrowserNotice ready hasRecentWork={false} />
      <div className="relative mx-auto w-full max-w-7xl px-4 py-5 sm:px-5 sm:py-8 md:px-8 md:py-11">
        <Star className="pointer-events-none absolute left-[2%] top-10 hidden h-7 w-7 rotate-12 text-[var(--tt-ink)] lg:block" />
        <Sparkles className="pointer-events-none absolute right-[8%] top-16 hidden h-7 w-7 text-[#fbbf24] lg:block" />

        {/* 이 페이지는 h2 세 개로만 시작해 최상위 제목이 없었다. 제목 탐색으로 화면을 파악할 수 있게 h1을 둔다. */}
        <header className="mb-4 sm:mb-6">
          <p className="text-[11px] font-black uppercase tracking-[0.2em] text-[var(--tt-ink-soft)]">My Page</p>
          <h1 className="mt-1.5 font-[var(--font-display)] text-[28px] font-semibold tracking-[-0.04em] text-[var(--color-on-surface)] sm:mt-2 sm:text-[38px]">
            마이페이지
          </h1>
          <p className="mt-1.5 text-sm font-semibold leading-6 text-[var(--color-on-surface-variant)] sm:hidden">
            계정·크레딧·테마 파일을 한곳에서 관리합니다.
          </p>
          <p className="mt-2 hidden text-sm font-semibold leading-7 text-[var(--color-on-surface-variant)] sm:block">
            계정 정보와 보유 크레딧, 최근 테마 파일을 한곳에서 확인합니다. 편집 프로젝트는 계정이 아니라 현재 브라우저에 저장되며, AI 생성을 요청한 사진·문장과 결과는 서버에도 보관됩니다.
          </p>
          {isLoading ? <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-[var(--tt-ink-soft)]" role="status"><LoaderCircle className="animate-spin" size={15} aria-hidden="true" />계정 정보를 불러오는 중입니다.</p> : null}
        </header>

        {accountError ? (
          <div className="mb-5 flex items-center justify-between gap-3 rounded-[18px] border border-[#f1b7b1] bg-[var(--color-error-container)] px-4 py-3 text-sm font-semibold text-[var(--color-on-error-container)]" role="alert">
            <span className="flex items-center gap-2"><AlertCircle size={17} aria-hidden="true" />{accountError}</span>
            <button type="button" className="shrink-0 underline underline-offset-2" onClick={() => void refreshMe()}>다시 시도</button>
          </div>
        ) : null}


        {/* 모바일에서는 계정과 크레딧을 하나의 요약 카드로 묶고, 데스크톱에서는 기존 2열로 펼친다. */}
        <div className="grid content-start gap-3 sm:gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.65fr)]">
          <div className="grid overflow-hidden rounded-[18px] border border-[var(--tt-line)] bg-white/90 shadow-[0_14px_38px_rgba(0,0,0,0.08)] backdrop-blur lg:contents">
            <section className="p-4 sm:p-6 lg:col-start-1 lg:row-start-1 lg:rounded-[18px] lg:border lg:border-[var(--tt-line)] lg:bg-white/86 lg:shadow-[0_18px_48px_rgba(0,0,0,0.08)]" aria-labelledby="account-info-title">
              <h2 id="account-info-title" className="sr-only">사용자 정보</h2>
              {isLoading ? <div className="h-16 animate-pulse rounded-xl bg-[var(--color-surface-low)] sm:h-20" aria-label="계정 정보 불러오는 중" /> : me?.user ? (
                <dl className="grid grid-cols-2 gap-2 text-sm sm:gap-3">
                  <div className="min-w-0 rounded-2xl border border-[var(--tt-line)] bg-[var(--tt-surface-faint)] p-3 sm:rounded-[18px] sm:p-4"><dt className="mb-1 text-[11px] font-bold uppercase tracking-[0.1em] text-[var(--tt-ink-soft)] sm:text-xs">이름</dt><dd className="truncate text-sm font-extrabold sm:text-[15px]">{me.profile?.display_name || "이름 미설정"}</dd></div>
                  <div className="min-w-0 rounded-2xl border border-[var(--tt-line)] bg-[var(--tt-surface-faint)] p-3 sm:rounded-[18px] sm:p-4"><dt className="mb-1 text-[11px] font-bold uppercase tracking-[0.1em] text-[var(--tt-ink-soft)] sm:text-xs">로그인 방식</dt><dd className="flex items-center gap-1.5 truncate text-sm font-extrabold sm:text-[15px]"><ShieldCheck size={15} className="shrink-0 text-[var(--tt-focus-ring)]" aria-hidden="true" />{provider} 계정</dd></div>
                  <div className="col-span-2 min-w-0 rounded-2xl border border-[var(--tt-line)] bg-[var(--tt-surface-faint)] p-3 sm:rounded-[18px] sm:p-4"><dt className="mb-1 text-[11px] font-bold uppercase tracking-[0.1em] text-[var(--tt-ink-soft)] sm:text-xs">이메일</dt><dd className="truncate text-sm font-extrabold sm:text-[15px]" title={me.user.email || me.profile?.email || undefined}>{me.user.email || me.profile?.email || "등록된 이메일 없음"}</dd></div>
                </dl>
              ) : (
                <div className="flex items-center justify-between gap-3"><p className="text-sm font-semibold leading-5 text-[var(--color-on-surface-variant)]">로그인하고 계정과 테마 파일 기록을 확인하세요.</p><Link href={`/login?returnTo=${encodeURIComponent(loginReturnTo)}`} className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-[var(--tt-link)] px-5 py-2.5 text-sm font-extrabold text-white shadow-[0_12px_24px_rgba(0,0,0,0.2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]">로그인</Link></div>
              )}
            </section>

            {/*
              데스크톱에서는 세로 flex다. 이 카드는 왼쪽 "사용자 정보"와 같은 grid 행이라 그쪽
              높이만큼 늘어나는데, 내용을 위에서부터 쌓으면 아래가 그냥 빈 채로 남는다. 충전
              버튼을 `lg:mt-auto`로 바닥에 붙여 남는 공간이 잔액과 버튼 사이로 가게 한다.
            */}
            <section className="border-t border-[var(--tt-line)] lg:col-start-2 lg:row-start-1 lg:flex lg:flex-col lg:overflow-hidden lg:rounded-[18px] lg:border lg:border-[var(--tt-line)] lg:bg-white/86 lg:shadow-[0_14px_38px_rgba(0,0,0,0.07)] lg:backdrop-blur" aria-labelledby="credit-balance-title">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-4 sm:p-6 lg:block lg:pb-4">
                <div>
                  {/* 라벨과 숫자의 baseline을 맞춰 한 줄의 활자처럼 읽히게 한다. */}
                  <div className="lg:flex lg:items-baseline lg:justify-between lg:gap-3">
                    <div className="flex items-center gap-2 text-sm font-extrabold text-[var(--color-on-surface-variant)]"><Coins size={18} aria-hidden="true" /><h2 id="credit-balance-title">보유 크레딧</h2></div>
                    <div className="mt-1.5 flex items-end gap-2 sm:mt-3 lg:mt-0"><strong className="font-[var(--font-display)] text-4xl font-semibold tracking-[-0.05em] text-[var(--tt-link)] sm:text-5xl">{isLoading ? "—" : me?.credits ?? 0}</strong><span className="pb-1 text-sm font-bold text-[var(--color-on-surface-variant)] sm:pb-1.5">크레딧</span></div>
                  </div>
                  {me?.signupBonus ? <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-[var(--tt-line)] bg-[var(--tt-surface-quiet)] px-2.5 py-1.5 text-[11px] font-extrabold leading-4 text-[var(--tt-ink-soft)]"><Sparkles size={13} aria-hidden="true" />가입 혜택 크레딧 {me.signupBonus.creditsGranted}개를 받았어요.</p> : null}
                </div>
                <BillingLink href={isAndroidPlayApp ? "/credits" : me?.user ? "/credits" : "/login?returnTo=%2Fcredits&reason=billing"} className="flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-[var(--tt-ink)] px-4 py-2.5 text-sm font-extrabold text-[#ffffff] transition hover:-translate-y-0.5 hover:bg-[var(--tt-ink-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)] lg:hidden">
                  충전<ArrowRight size={16} aria-hidden="true" />
                </BillingLink>
              </div>
              <div className="hidden px-6 pb-6 lg:block lg:mt-auto">
                <BillingLink href={isAndroidPlayApp ? "/credits" : me?.user ? "/credits" : "/login?returnTo=%2Fcredits&reason=billing"} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--tt-ink)] px-4 py-3 text-sm font-extrabold text-[#ffffff] transition hover:-translate-y-0.5 hover:bg-[var(--tt-ink-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]">
                  충전하기<ArrowRight size={17} aria-hidden="true" />
                </BillingLink>
              </div>
            </section>
          </div>

          {/*
            크레딧 내역.

            `reason`은 서버에서 내려보내지 않는다 — 캠페인 키·결제 사유가 들어가는 내부 슬러그라
            사용자에게 보여 줄 값이 아니고, 라벨은 `type`과 금액 부호로 정한다.
          */}
          {/*
            우측 열의 2행은 카드 두 장을 쌓는다.

            둘을 각자 grid 행에 두면 두 가지가 어긋난다. 행 높이는 왼쪽 "최근 테마 파일"이
            정하는데 grid 기본값이 `stretch`라 크레딧 내역 카드가 그 높이까지 늘어나 아래가
            비고, 공지·문의는 다음 행으로 밀려 그 빈 공간만큼 멀어진다.

            한 칸에 넣고 `self-start`를 주면 카드는 제 내용만큼만 차지하고 공지·문의가 바로
            아래에 붙는다. 모바일에서는 래퍼가 그냥 세로 흐름이라 순서가 그대로다.
          */}
          <div className="grid gap-3 sm:gap-6 lg:col-start-2 lg:row-start-2 lg:self-start">
            <section className="rounded-[18px] border border-[var(--tt-line)] bg-white/86 p-4 shadow-[0_14px_38px_rgba(0,0,0,0.07)] backdrop-blur sm:rounded-[18px] sm:p-6" aria-labelledby="credit-ledger-title">
              <div className="mb-3 flex items-center gap-3 sm:mb-4">
                <span className="grid size-10 place-items-center rounded-[14px] bg-[var(--tt-surface-quiet)] text-[var(--tt-link)] sm:size-11 sm:rounded-2xl"><Receipt size={20} aria-hidden="true" /></span>
                <div className="min-w-0">
                  <h2 id="credit-ledger-title" className="text-base font-extrabold">크레딧 내역</h2>
                  <p className="text-[11px] font-semibold leading-4 text-[var(--color-on-surface-variant)] sm:text-xs">
                    {ledgerTotal > 0 ? `최근 ${ledgerTotal}건` : "충전과 사용 기록이 여기에 쌓입니다."}
                  </p>
                </div>
              </div>
              <CreditLedgerPanel entries={me?.ledger ?? []} isLoading={isLoading} />
            </section>

            {me?.user ? (
              <section className="rounded-[18px] border border-[var(--tt-line)] bg-white/86 p-4 shadow-[0_14px_38px_rgba(0,0,0,0.07)] backdrop-blur sm:rounded-[18px] sm:p-6" aria-labelledby="support-entry-title">
                <div className="flex items-center gap-3">
                  <span className="grid size-10 place-items-center rounded-[14px] bg-[var(--tt-surface-quiet)] text-[var(--tt-link)] sm:size-11 sm:rounded-2xl"><MessageSquare size={19} aria-hidden="true" /></span>
                  <div>
                    <h2 id="support-entry-title" className="text-base font-extrabold">공지·문의</h2>
                    <p className="text-[11px] font-semibold leading-4 text-[var(--color-on-surface-variant)] sm:text-xs">문의 답변은 이 페이지에서 확인할 수 있습니다.</p>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-1">
                  <Link href="/account/inquiries" className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full border border-[var(--tt-line)] bg-white px-3 py-2.5 text-sm font-extrabold text-[var(--tt-link)] transition hover:bg-[var(--tt-surface-faint)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)] lg:min-h-12">
                    문의·답변<ArrowRight size={16} aria-hidden="true" />
                  </Link>
                  <Link href="/notice" className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full border border-[var(--tt-line)] bg-white px-3 py-2.5 text-sm font-bold text-[var(--tt-ink-muted)] transition hover:bg-[var(--tt-surface-faint)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)] lg:min-h-12">
                    <Megaphone size={16} aria-hidden="true" />공지사항
                  </Link>
                </div>
              </section>
            ) : null}
          </div>

          <section id="exports" ref={exportsSectionRef} className="scroll-mt-24 rounded-[18px] border border-[var(--tt-line)] bg-white/86 p-4 shadow-[0_14px_38px_rgba(0,0,0,0.07)] backdrop-blur sm:rounded-[18px] sm:p-6 lg:col-start-1 lg:row-start-2" aria-labelledby="export-history-title">
            <div className="mb-3 flex items-center gap-3 sm:mb-5">
              <span className="grid size-10 place-items-center rounded-[14px] bg-[#eafaf1] text-[#34c98a] sm:size-11 sm:rounded-2xl"><Download size={20} aria-hidden="true" /></span>
              <div><h2 id="export-history-title" className="text-base font-extrabold">최근 테마 파일</h2><p className="text-[11px] font-semibold leading-4 text-[var(--color-on-surface-variant)] sm:text-xs">{isAndroidPlayApp ? "테마 저장 결과는 웹 마이페이지에서 확인해 주세요." : "완료된 Android·iOS 파일은 최대 7일간 다시 받을 수 있습니다."}</p></div>
            </div>
            {pendingExportKey ? <div className="mb-3 flex items-start gap-2 rounded-2xl border border-[var(--tt-line)] bg-[var(--tt-surface-faint)] px-3.5 py-3 text-[11px] font-semibold leading-5 text-[var(--tt-ink-soft)]" role="status" aria-live="polite"><RefreshCw className="mt-0.5 shrink-0 text-[var(--tt-link)]" size={15} aria-hidden="true" /><span><strong className="font-extrabold text-[var(--tt-link)]">백그라운드에서 생성 중입니다.</strong> 이 페이지는 10초마다 상태를 확인하며, 창을 닫아도 작업은 계속됩니다.</span></div> : null}
            {isAndroidPlayApp ? <p>완성된 Android 테마 파일은 모바일 브라우저(talktheme.shop) 마이페이지에서 받을 수 있어요.</p> : <ExportHistoryPanel exports={me?.exports ?? []} isLoading={isLoading} highlightedExportId={highlightedExportId} onRefreshed={() => void refreshMe()} />}
          </section>

            {me?.user ? (
              <section className="border-t border-[var(--tt-line)] pt-5 text-right lg:col-start-1 lg:row-start-3 lg:self-start" aria-labelledby="account-deletion-title">
                {!isDeletionOpen ? (
                  <p className="text-xs font-semibold text-[var(--color-outline)]"><span id="account-deletion-title">계정을 더 이상 사용하지 않으시나요?</span> <button type="button" className="ml-1 font-bold text-[var(--color-on-surface-variant)] underline underline-offset-2 transition hover:text-[var(--color-error)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-error)]" onClick={() => { setIsDeletionOpen(true); setDeletionError(null); }}>회원탈퇴</button></p>
                ) : (
                  <form className="ml-auto grid max-w-md gap-2 rounded-2xl border border-[#f3d4d0] bg-[#fffaf9] p-3 text-left" onSubmit={deleteAccount} noValidate>
                    <p id="account-deletion-title" className="text-xs font-bold leading-5 text-[var(--color-on-surface-variant)]">
                      계정 정보·업로드 이미지·브라우저 프로젝트·테마 파일 기록과 남은 크레딧은 모두 삭제되며 복구할 수 없습니다. 관계 법령에 따라 결제·환불 기록과 문의 내역의 최소 항목은 일반 회원정보와 분리해 일정 기간 보관합니다. 계속하려면 <strong className="text-[var(--color-error)]">탈퇴</strong>를 입력해 주세요.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <input className="h-9 min-w-0 flex-1 rounded-lg border border-[var(--color-outline-variant)] bg-white px-3 text-sm font-semibold outline-none focus:border-[var(--color-error)] focus:ring-2 focus:ring-[var(--color-error-container)]" value={deletionConfirmation} onChange={(event) => setDeletionConfirmation(event.currentTarget.value)} autoComplete="off" disabled={isDeleting} aria-label="회원탈퇴 확인 문구" />
                      <button type="submit" className="h-9 rounded-full bg-[var(--color-error)] px-3.5 text-xs font-extrabold text-white disabled:opacity-50" disabled={isDeleting}>{isDeleting ? "처리 중" : "탈퇴"}</button>
                    </div>
                    {deletionError ? <p className="rounded-xl bg-[var(--color-error-container)] px-3.5 py-3 text-sm font-semibold text-[var(--color-on-error-container)]" role="alert">{deletionError}</p> : null}
                    <button type="button" className="justify-self-end text-xs font-bold text-[var(--color-on-surface-variant)] underline underline-offset-2" onClick={() => { setIsDeletionOpen(false); setDeletionConfirmation(""); setDeletionError(null); }} disabled={isDeleting}>취소</button>
                  </form>
                )}
              </section>
            ) : null}
        </div>
      </div>
    </main>
  );
}

function ExportRow({ item, highlighted, onRefreshed }: { item: AccountExportDto; highlighted?: boolean; onRefreshed: () => void }) {
  const creditLabel = item.status === "failed" ? "차감 없음" : item.credit_cost === 0 ? "무료" : `크레딧 ${item.credit_cost}개`;
  const title = item.export_name || item.file_name || "이름 없는 테마";
  const identifier = item.application_id ?? item.theme_identifier;
  return <div id={`export-row-${item.id}`} data-highlighted={highlighted ? "true" : undefined} className={`grid gap-2 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center ${highlighted ? "bg-[var(--tt-surface-faint)] ring-1 ring-inset ring-[var(--tt-ink)]" : "bg-white/75"}`}><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><StatusBadge status={item.status} /><strong className="text-sm font-extrabold">{item.export_number ? `#${item.export_number} · ` : ""}{title}</strong>{item.status === "pending" && item.stage ? <span className="rounded-full bg-[var(--tt-surface-quiet)] px-2 py-1 text-[11px] font-bold text-[var(--tt-link)]">{getExportStageLabel(item.stage, item.platform)}</span> : null}</div><p className="mt-1 truncate text-xs font-semibold text-[var(--color-on-surface-variant)]">{getPlatformLabel(item.platform)} · {getExportModeLabel(item.export_mode)}{item.file_name ? ` · ${item.file_name}` : ""}</p>{identifier ? <p className="mt-1 truncate font-mono text-[11px] text-[var(--color-outline)]" title={identifier}>{identifier}</p> : null}<ExportRowAction item={item} onRefreshed={onRefreshed} /></div><div className="flex items-center justify-between gap-4 text-xs font-bold text-[var(--color-on-surface-variant)] sm:block sm:text-right"><span className="sm:block">{creditLabel}</span>{item.duration_ms != null ? <span className="sm:mt-1 sm:block">{formatDuration(item.duration_ms)}</span> : null}<time className="sm:mt-1 sm:block" dateTime={item.created_at}>{new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(item.created_at))}</time></div></div>;
}

/**
 * 내보내기 결과를 다시 받거나, 멈춘 것처럼 보이는 작업의 상태를 확인한다.
 *
 * 비동기 빌드는 최대 12분 폴링인데 그동안 탭이 닫히면 크레딧만 차감된 채 결과를 받을 방법이 없었다.
 * 결과 파일은 보관 기간 동안 남아 있으므로 여기서 서명 URL을 새로 발급받는다.
 */
function ExportRowAction({ item, onRefreshed }: { item: AccountExportDto; onRefreshed: () => void }) {
  const [isWorking, setIsWorking] = useState(false);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const downloadState = getExportDownloadState({
    platform: item.platform,
    backend: item.export_backend,
    status: item.status,
    completedAt: item.completed_at,
    createdAt: item.created_at,
  });

  const download = async () => {
    if (isWorking) return;
    setIsWorking(true);
    setError(null);
    try {
      const response = await fetch(`/api/export/${getExportApiPlatform(item.platform)}/download?jobId=${encodeURIComponent(item.id)}`, { cache: "no-store" });
      const payload = await readJsonResponse<ExportDownloadLinkResponse>(response);
      if (!response.ok || !payload.downloadUrl) {
        setError(payload.error ?? "다운로드 링크를 발급하지 못했습니다.");
        // 만료처럼 상태가 실제로 바뀐 경우 목록을 새로 읽어 표시를 맞춘다.
        if (payload.reason === "expired") onRefreshed();
        return;
      }
      window.location.href = payload.downloadUrl;
    } catch {
      setError("네트워크 상태를 확인한 뒤 다시 시도해 주세요.");
    } finally {
      setIsWorking(false);
    }
  };

  const refreshStatus = async () => {
    if (isWorking) return;
    setIsWorking(true);
    setError(null);
    try {
      // status 엔드포인트는 조회하면서 멈춘 작업을 정산한다. 오래 진행 중인 작업의 크레딧이 여기서 반환된다.
      const response = await fetch(`/api/export/${getExportApiPlatform(item.platform)}/status?jobId=${encodeURIComponent(item.id)}`, { cache: "no-store" });
      if (!response.ok) {
        setError("상태를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.");
        return;
      }
      onRefreshed();
    } catch {
      setError("네트워크 상태를 확인한 뒤 다시 시도해 주세요.");
    } finally {
      setIsWorking(false);
    }
  };

  const cancel = async () => {
    if (isWorking) return;
    if (!cancelConfirmOpen) {
      setCancelConfirmOpen(true);
      return;
    }
    setIsWorking(true);
    setError(null);
    try {
      const result = await cancelAsyncExport(getExportApiPlatform(item.platform), item.id);
      if (result.cancelled) {
        onRefreshed();
      } else {
        setError(result.error ?? "이미 종료된 내보내기라 취소할 수 없습니다.");
      }
    } catch (cancelError) {
      setError(cancelError instanceof Error ? cancelError.message : "내보내기 취소를 처리하지 못했습니다.");
    } finally {
      setIsWorking(false);
      setCancelConfirmOpen(false);
    }
  };

  if (item.status === "pending" && (item.platform === "android" || item.platform === "ios")) {
    return (
      <div className="mt-2">
        {cancelConfirmOpen ? <>
          <span className="mr-1 text-[11px] font-bold text-[var(--color-outline)]">{item.credit_cost === 0 ? "취소하고 무료 횟수를 되돌릴까요?" : "취소하고 크레딧을 환불할까요?"}</span>
          <button type="button" className="inline-flex min-h-9 items-center rounded-full border border-[var(--tt-line)] bg-white px-3 text-xs font-extrabold text-[var(--color-on-surface-variant)] disabled:opacity-55" onClick={() => setCancelConfirmOpen(false)} disabled={isWorking}>돌아가기</button>
          <button type="button" className="ml-1 inline-flex min-h-9 items-center rounded-full bg-[#dc2626] px-3 text-xs font-extrabold text-white disabled:opacity-55" onClick={() => void cancel()} disabled={isWorking}>{isWorking ? "취소 중" : "작업 취소"}</button>
        </> : <>
          <button type="button" className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--tt-line)] bg-white px-3 text-xs font-extrabold text-[var(--tt-link)] transition hover:bg-[var(--tt-surface-faint)] disabled:opacity-55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]" onClick={() => void refreshStatus()} disabled={isWorking}>
            <RefreshCw size={14} className={isWorking ? "animate-spin" : undefined} aria-hidden="true" />
            {isWorking ? "확인 중" : "상태 확인"}
          </button>
          <button type="button" className="ml-1 inline-flex min-h-9 items-center rounded-full border border-[#fecaca] bg-[#fff7f7] px-3 text-xs font-extrabold text-[#b91c1c] disabled:opacity-55" onClick={() => void cancel()} disabled={isWorking}>내보내기 취소</button>
        </>}
        {error ? <p className="mt-1.5 text-[11px] font-bold text-[var(--color-error)]" role="alert">{error}</p> : null}
      </div>
    );
  }

  if (downloadState === "available") {
    return (
      <div className="mt-2">
        <button type="button" className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[var(--tt-link)] px-3.5 text-xs font-extrabold text-white transition hover:bg-[var(--tt-ink-soft)] disabled:opacity-55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]" onClick={() => void download()} disabled={isWorking}>
          <Download size={14} aria-hidden="true" />
          {isWorking ? "준비 중" : "다시 받기"}
        </button>
        {error ? <p className="mt-1.5 text-[11px] font-bold text-[var(--color-error)]" role="alert">{error}</p> : null}
      </div>
    );
  }

  if (downloadState === "expired") {
    return <p className="mt-2 text-[11px] font-bold text-[var(--color-outline)]">보관 기간이 지나 결과 파일이 삭제됐습니다. 편집 화면에서 다시 내보내 주세요.</p>;
  }

  if (downloadState === "unsupported") {
    return <p className="mt-2 text-[11px] font-bold text-[var(--color-outline)]">iOS 결과 파일은 서버에 보관하지 않습니다. 내려받은 파일을 기기에 보관해 주세요.</p>;
  }

  return null;
}

/**
 * 크레딧 내역 목록과 페이지 이동.
 *
 * 캐러셀이 아니라 세로 목록 + 페이지 이동이다. 금액·날짜가 세로로 정렬돼야 훑어보기 쉽고,
 * 가로로 밀어 넘기면 "지금 몇 번째를 보고 있나"를 잃는다. 페이지가 하나뿐이면 이동 컨트롤을
 * 아예 그리지 않는다.
 */
function CreditLedgerPanel({ entries, isLoading }: { entries: readonly CreditLedgerEntryDto[]; isLoading: boolean }) {
  if (isLoading) return <ListSkeleton rows={3} />;
  if (entries.length === 0) {
    return <EmptyPanel>아직 크레딧 내역이 없습니다.</EmptyPanel>;
  }

  const pages = chunkIntoPages(entries, creditLedgerPageSize).map((page, index) => (
    <ul key={index} className="divide-y divide-[var(--color-outline-variant)] overflow-hidden rounded-[18px] border border-[var(--tt-line)] bg-[var(--tt-surface)] sm:rounded-[18px]">
      {page.map((entry) => <CreditLedgerRow key={entry.id} entry={entry} />)}
    </ul>
  ));

  return (
    <div className="grid gap-3">
      <AccountCarousel pages={pages} label="크레딧 내역" />
      {entries.length >= creditLedgerFetchLimit ? (
        <p className="text-center text-[11px] font-semibold text-[var(--color-outline)]">최근 {creditLedgerFetchLimit}건까지 표시합니다.</p>
      ) : null}
    </div>
  );
}

/**
 * 최근 테마 파일.
 *
 * 크레딧 내역과 같은 캐러셀·같은 장 크기를 쓴다. 두 목록이 나란히 놓이는 화면이라 넘기는
 * 방식이 다르면 같은 페이지에서 두 가지를 배워야 한다.
 */
function ExportHistoryPanel({
  exports,
  isLoading,
  highlightedExportId,
  onRefreshed,
}: {
  exports: readonly AccountExportDto[];
  isLoading: boolean;
  highlightedExportId?: string | null;
  onRefreshed: () => void;
}) {
  if (isLoading) return <ListSkeleton rows={2} />;
  if (exports.length === 0) return <EmptyPanel>아직 받은 테마 파일이 없습니다.</EmptyPanel>;

  const pages = chunkIntoPages(exports, creditLedgerPageSize).map((page, index) => (
    <div key={index} className="divide-y divide-[var(--color-outline-variant)] overflow-hidden rounded-[18px] border border-[var(--tt-line)] bg-[var(--tt-surface)] sm:rounded-[18px]">
      {page.map((item) => (
        <ExportRow
          key={item.id}
          item={item}
          highlighted={Boolean(highlightedExportId && item.id === highlightedExportId)}
          onRefreshed={onRefreshed}
        />
      ))}
    </div>
  ));

  return <AccountCarousel pages={pages} label="최근 테마 파일" />;
}

/** 두 목록이 같은 빈 상태·로딩 모양을 쓰도록 모아 둔다. */
function EmptyPanel({ children }: { children: ReactNode }) {
  return <div className="rounded-[18px] bg-[var(--tt-surface-faint)] px-4 py-5 text-center text-sm font-semibold text-[var(--color-on-surface-variant)] sm:rounded-[18px] sm:py-8">{children}</div>;
}

function ListSkeleton({ rows }: { rows: number }) {
  return (
    <div className="grid gap-2" aria-busy="true">
      {Array.from({ length: rows }).map((_, index) => <span key={index} className="h-12 animate-pulse rounded-2xl bg-[var(--tt-surface-faint)]" />)}
    </div>
  );
}

/**
 * 한 줄.
 *
 * 모바일에서는 라벨과 금액을 한 줄에, 날짜를 그 아래에 둔다. 셋을 한 줄에 밀어 넣으면 좁은
 * 폭에서 라벨이 잘리는데, 잘려도 되는 건 날짜가 아니라 없는 편이 나은 정보다.
 */
function CreditLedgerRow({ entry }: { entry: CreditLedgerEntryDto }) {
  const { label, tone } = describeCreditLedgerEntry(entry);
  return (
    <li className="flex items-center justify-between gap-3 bg-white/75 px-3.5 py-3 sm:px-4">
      <div className="min-w-0">
        <p className="truncate text-sm font-extrabold text-[var(--color-on-surface)]">{label}</p>
        <time className="mt-0.5 block text-[11px] font-semibold text-[var(--color-on-surface-variant)]" dateTime={entry.created_at}>
          {new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(entry.created_at))}
        </time>
      </div>
      <span className={`shrink-0 text-sm font-extrabold tabular-nums ${tone === "debit" ? "text-[var(--color-on-surface-variant)]" : "text-[var(--tt-link)]"}`}>
        {formatCreditLedgerAmount(entry.amount)}
      </span>
    </li>
  );
}

function StatusBadge({ status }: { status: string }) {
  const label = getExportStatusLabel(status);
  const className = status === "succeeded" ? "bg-[#e4f6ee] text-[#155d45]" : status === "failed" ? "bg-[var(--color-error-container)] text-[var(--color-on-error-container)]" : "bg-[#fff2bd] text-[#665300]";
  return <span className={`rounded-full px-2 py-1 text-[10px] font-extrabold ${className}`}>{label}</span>;
}

function getPlatformLabel(platform: string) { return platform === "android" ? "Android" : platform === "ios" ? "iOS" : platform; }
function getExportApiPlatform(platform: string) { return platform === "ios" ? "ios" : "android"; }
function getExportModeLabel(mode: string) { return ({ project: "프로젝트", apk: "APK", "apk-zip": "APK ZIP", "theme-zip": "테마 ZIP", ktheme: "KTheme" } as Record<string, string>)[mode] ?? mode; }
function getExportStatusLabel(status: string) { return ({ pending: "처리 중", succeeded: "완료", failed: "실패" } as Record<string, string>)[status] ?? status; }
function getExportStageLabel(stage: string, platform: string) {
  if (stage === "building") return platform === "ios" ? "iOS 파일 생성" : "APK 빌드";
  if (stage === "packaging") return platform === "ios" ? "KTheme 압축" : "APK 압축";
  return ({ queued: "대기 중", preparing: "리소스 준비", finalizing: "결과 정리" } as Record<string, string>)[stage] ?? stage;
}
function formatDuration(durationMs: number) { return durationMs >= 60_000 ? `${Math.floor(durationMs / 60_000)}분 ${Math.round((durationMs % 60_000) / 1000)}초` : `${Math.max(1, Math.round(durationMs / 1000))}초`; }
