"use client";
import { BillingLink } from "@/components/runtime/BillingLink";
import { useAppChannel } from "@/components/runtime/AppChannelProvider";

import { clearAiAssetCache } from "@/lib/theme/engineResult/assetCache";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, ArrowRight, LoaderCircle, RefreshCw } from "lucide-react";
import SiteHeader from "@/components/layout/SiteHeader";
import AccountCarousel from "@/components/account/AccountCarousel";
import { AppAccountMenu } from "@/components/account/AppAccountMenu";
import { EmptyPanel, ExportHistoryPanel, ListSkeleton } from "@/components/account/ExportHistoryPanel";
import { usePendingExportPolling } from "@/components/account/usePendingExportPolling";
import { PlatformSetting } from "./PlatformPreference";
import type { AccountMeResponse, CreditLedgerEntryDto } from "@/lib/billing/apiTypes";
import { creditLedgerFetchLimit, creditLedgerPageSize, describeCreditLedgerEntry, formatCreditLedgerAmount } from "@/lib/billing/creditLedger";
import { chunkIntoPages } from "@/lib/shared/paging";
import { readJsonResponse } from "@/lib/shared/api/http";
import { buildExportHandoffPath, normalizeExportJobId } from "@/lib/shared/exportHandoff";
import { createClient } from "@/lib/supabase/client";
import { markInternalTraffic, trackAnalyticsEvent } from "@/lib/analytics/ga4";
import { claimSignupBonusFromClient } from "@/lib/billing/signupBonusClient";
import { deleteLocalUserThemeData } from "@/lib/theme/project/deleteLocalUserData";
import { getPersistenceNotice } from "@/lib/theme/project/persistenceNotice";
import InAppBrowserNotice from "@/components/common/InAppBrowserNotice";

export default function AccountClient() {
  const { channel, isAndroidPlayApp } = useAppChannel();
  const persistenceNotice = getPersistenceNotice(channel);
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

  // 웹은 헤더가 하는 일이다. 앱에는 그 헤더가 없다.
  useEffect(() => { if (isAndroidPlayApp && me?.isAdmin) markInternalTraffic(); }, [isAndroidPlayApp, me?.isAdmin]);

  const ledgerTotal = me?.ledger?.length ?? 0;
  const accountId = me?.user?.id ?? null;
  const pendingExportKey = usePendingExportPolling(accountId, me?.exports, refreshMe);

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
        <header className="mb-4 sm:mb-6">
          <h1 className="app:sr-only tt-h1 text-tt-ink">마이페이지</h1>
          <p className="mt-1 text-sm leading-6 text-[var(--color-on-surface-variant)]">{persistenceNotice.accountSplit}</p>
          {isLoading ? <p className="mt-3 inline-flex items-center gap-1.5 tt-caption font-bold text-[var(--tt-ink-soft)]" role="status"><LoaderCircle className="animate-spin" size={15} aria-hidden="true" />불러오는 중</p> : null}
        </header>

        {accountError ? (
          <div className="mb-5 flex items-center justify-between gap-3 rounded-[18px] border border-[#f1b7b1] bg-[var(--color-error-container)] px-4 py-3 text-sm font-semibold text-[var(--color-on-error-container)]" role="alert">
            <span className="flex items-center gap-2"><AlertCircle size={17} aria-hidden="true" />{accountError}</span>
            <button type="button" className="shrink-0 underline underline-offset-2" onClick={() => void refreshMe()}>다시 시도</button>
          </div>
        ) : null}


        {/* 모바일에서는 계정과 크레딧을 하나의 요약 카드로 묶고, 데스크톱에서는 기존 2열로 펼친다. */}
        <div className="grid items-start content-start gap-3 sm:gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.65fr)]">
          <div className="grid overflow-hidden rounded-[18px] border border-[var(--tt-line)] bg-[var(--tt-surface)] lg:contents">
            <section className="p-4 sm:p-6 lg:col-start-1 lg:row-start-1 lg:rounded-[18px] lg:border lg:border-[var(--tt-line)] lg:bg-[var(--tt-surface)]" aria-labelledby="account-info-title">
              <h2 id="account-info-title" className="sr-only">사용자 정보</h2>
              {isLoading ? <div className="h-16 animate-pulse rounded-xl bg-[var(--color-surface-low)] sm:h-20" aria-label="계정 정보 불러오는 중" /> : me?.user ? (
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                  <div className="min-w-0"><dt className="mb-1 tt-caption font-bold text-[var(--tt-ink-soft)]">이름</dt><dd className="truncate text-sm font-semibold sm:text-[15px]">{me.profile?.display_name || "이름 미설정"}</dd></div>
                  <div className="min-w-0"><dt className="mb-1 tt-caption font-bold text-[var(--tt-ink-soft)]">로그인 방식</dt><dd className="flex items-center gap-1.5 truncate text-sm font-semibold sm:text-[15px]">{provider} 계정</dd></div>
                  <div className="col-span-2 min-w-0"><dt className="mb-1 tt-caption font-bold text-[var(--tt-ink-soft)]">이메일</dt><dd className="tt-wrap text-sm font-semibold sm:text-[15px]" title={me.user.email || me.profile?.email || undefined}>{me.user.email || me.profile?.email || "등록된 이메일 없음"}</dd></div>
                  <PlatformSetting key={me.user.id} />
                </dl>
              ) : (
                <div className="flex items-center justify-between gap-3"><p className="text-sm font-semibold leading-5 text-[var(--color-on-surface-variant)]">{isAndroidPlayApp ? "로그인하면 크레딧과 저장한 테마를 볼 수 있어요." : "로그인하면 크레딧과 받은 파일을 볼 수 있어요."}</p><Link href={`/login?returnTo=${encodeURIComponent(loginReturnTo)}`} className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-[var(--tt-link)] px-5 py-2.5 text-sm font-semibold text-[var(--tt-on-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]">로그인</Link></div>
              )}
            </section>

            {/*
              데스크톱에서는 세로 flex다. 이 카드는 왼쪽 "사용자 정보"와 같은 grid 행이라 그쪽
              높이만큼 늘어나는데, 내용을 위에서부터 쌓으면 아래가 그냥 빈 채로 남는다. 충전
              버튼을 `lg:mt-auto`로 바닥에 붙여 남는 공간이 잔액과 버튼 사이로 가게 한다.
            */}
            <section className="border-t border-[var(--tt-line)] lg:col-start-2 lg:row-start-1 lg:flex lg:flex-col lg:overflow-hidden lg:rounded-[18px] lg:border lg:border-[var(--tt-line)] lg:bg-[var(--tt-surface)]" aria-labelledby="credit-balance-title">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-4 sm:p-6 lg:block lg:pb-4">
                <div>
                  {/* 라벨과 숫자의 baseline을 맞춰 한 줄의 활자처럼 읽히게 한다. */}
                  <div className="lg:flex lg:items-baseline lg:justify-between lg:gap-3">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-on-surface-variant)]"><h2 id="credit-balance-title">보유 크레딧</h2></div>
                    <div className="mt-1.5 flex items-end gap-2 sm:mt-3 lg:mt-0"><strong className="tt-numeric text-3xl font-bold text-[var(--tt-ink)]">{isLoading ? "—" : me?.credits ?? 0}</strong><span className="pb-1 text-sm font-bold text-[var(--color-on-surface-variant)] sm:pb-1.5">크레딧</span></div>
                  </div>
                </div>
                {isAndroidPlayApp ? <Link href="/credits" className="inline-flex min-h-11 items-center px-1 text-sm font-semibold underline underline-offset-4">자세히</Link> : <BillingLink href={me?.user ? "/credits" : "/login?returnTo=%2Fcredits&reason=billing"} className="flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-[var(--tt-ink)] px-4 py-2.5 text-sm font-semibold text-[var(--tt-on-ink)] transition hover:bg-[var(--tt-ink-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)] lg:hidden">
                  충전<ArrowRight size={16} aria-hidden="true" />
                </BillingLink>}
              </div>
              <div className="hidden px-6 pb-6 lg:block lg:mt-auto">
                {isAndroidPlayApp ? <Link href="/credits" className="inline-flex min-h-11 items-center px-1 text-sm font-semibold underline underline-offset-4">자세히</Link> : <BillingLink href={me?.user ? "/credits" : "/login?returnTo=%2Fcredits&reason=billing"} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--tt-ink)] px-4 py-3 text-sm font-semibold text-[var(--tt-on-ink)] transition hover:bg-[var(--tt-ink-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]">
                  충전하기<ArrowRight size={17} aria-hidden="true" />
                </BillingLink>}
              </div>
            </section>
          </div>

          {/* 좁은 화면에서는 잔액 다음에 최근 파일이 먼저 온다. 넓은 화면은 grid 위치를 직접 지정해 2열로 놓는다. */}
          <section id="exports" ref={exportsSectionRef} className="scroll-mt-24 rounded-[18px] border border-[var(--tt-line)] bg-[var(--tt-surface)] p-4 sm:p-6 lg:col-start-1 lg:row-start-2" aria-labelledby="export-history-title">
            <div className="mb-3 sm:mb-4">
              <h2 id="export-history-title" className="text-base font-bold">{isAndroidPlayApp ? "저장한 테마" : "최근 테마 파일"}</h2>
              <p className="mt-0.5 tt-caption leading-5 text-[var(--color-on-surface-variant)]">{isAndroidPlayApp ? "내 계정에 저장한 테마예요." : "완료 후 최대 7일간 다시 받기"}</p>
            </div>
            {pendingExportKey ? <div className="mb-3 flex items-start gap-2 rounded-2xl border border-[var(--tt-line)] bg-[var(--tt-surface-faint)] px-3.5 py-3 tt-caption font-semibold leading-5 text-[var(--tt-ink-soft)]" role="status" aria-live="polite"><RefreshCw className="mt-0.5 shrink-0 text-[var(--tt-link)]" size={15} aria-hidden="true" /><span>{isAndroidPlayApp ? "테마를 저장하고 있어요. 화면을 닫아도 계속 저장해요." : "파일을 만들고 있어요. 창을 닫아도 계속 만들어요."}</span></div> : null}
            <ExportHistoryPanel exports={me?.exports ?? []} isLoading={isLoading} highlightedExportId={highlightedExportId} onRefreshed={() => void refreshMe()} readOnly={isAndroidPlayApp} />
          </section>

          {/* 두 카드를 한 칸에 넣어 왼쪽 파일 목록이 길어져도 늘어나거나 벌어지지 않게 한다. */}
          <div className="grid gap-3 sm:gap-6 lg:col-start-2 lg:row-start-2 lg:self-start">
            <section className="rounded-[18px] border border-[var(--tt-line)] bg-[var(--tt-surface)] p-4 sm:p-6" aria-labelledby="credit-ledger-title">
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <h2 id="credit-ledger-title" className="text-base font-bold">크레딧 내역</h2>
                {ledgerTotal > 0 ? <span className="tt-caption text-[var(--color-on-surface-variant)]">최근 {ledgerTotal}건</span> : null}
              </div>
              <CreditLedgerPanel entries={me?.ledger ?? []} signupBonus={me?.signupBonus} isLoading={isLoading} />
            </section>

            {me?.user && !isAndroidPlayApp ? (
              <section className="rounded-[18px] border border-[var(--tt-line)] bg-[var(--tt-surface)] p-4 sm:p-6" aria-labelledby="support-entry-title">
                <h2 id="support-entry-title" className="text-base font-bold">공지·문의</h2>
                <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-1">
                  <Link href="/account/inquiries" className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full border border-[var(--tt-line)] bg-[var(--tt-surface)] px-3 py-2.5 text-sm font-semibold text-[var(--tt-link)] transition hover:bg-[var(--tt-surface-faint)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)] lg:min-h-12">
                    문의·답변 보기
                  </Link>
                  <Link href="/notice" className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full border border-[var(--tt-line)] bg-[var(--tt-surface)] px-3 py-2.5 text-sm font-bold text-[var(--tt-ink-muted)] transition hover:bg-[var(--tt-surface-faint)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)] lg:min-h-12">
                    공지사항
                  </Link>
                </div>
              </section>
            ) : null}
          </div>

            {isAndroidPlayApp ? <AppAccountMenu isLoggedIn={Boolean(me?.user)} /> : null}

            {me?.user ? (
              <section className="border-t border-[var(--tt-line)] pt-5 text-right lg:col-start-1 lg:row-start-3 lg:self-start" aria-labelledby="account-deletion-title">
                {!isDeletionOpen ? (
                  <button id="account-deletion-title" type="button" className="min-h-11 text-sm font-medium text-[var(--color-on-surface-variant)] underline underline-offset-4 transition hover:text-[var(--color-error)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-error)]" onClick={() => { setIsDeletionOpen(true); setDeletionError(null); }}>회원탈퇴</button>
                ) : (
                  <form className="ml-auto grid max-w-md gap-3 text-left" onSubmit={deleteAccount} noValidate>
                    <h2 id="account-deletion-title" className="text-base font-bold">회원탈퇴</h2>
                    <div className="grid gap-2 text-sm leading-6 text-[var(--color-on-surface-variant)]">
                      <p>{persistenceNotice.deletionScope} 계속하려면 <strong className="text-[var(--color-error)]">탈퇴</strong>를 입력해 주세요.</p>
                      <p>관계 법령에 따라 결제·환불 기록과 문의 내역의 최소 항목은 일반 회원정보와 분리해 일정 기간 보관합니다.</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <input className="h-11 min-w-0 flex-1 rounded-xl border border-[var(--color-outline-variant)] bg-[var(--tt-surface)] px-3 text-base font-medium outline-none focus:border-[var(--color-error)] sm:text-sm focus:ring-2 focus:ring-[var(--color-error-container)]" value={deletionConfirmation} onChange={(event) => setDeletionConfirmation(event.currentTarget.value)} autoComplete="off" disabled={isDeleting} aria-label="회원탈퇴 확인 문구" />
                      <button type="submit" className="h-11 rounded-xl bg-[var(--color-error)] px-5 text-sm font-semibold text-[var(--color-on-error)] disabled:opacity-50" disabled={isDeleting}>{isDeleting ? "처리 중" : "탈퇴"}</button>
                    </div>
                    {deletionError ? <p className="rounded-xl bg-[var(--color-error-container)] px-3.5 py-3 text-sm font-semibold text-[var(--color-on-error-container)]" role="alert">{deletionError}</p> : null}
                    <button type="button" className="min-h-11 justify-self-end px-2 text-sm font-medium text-[var(--color-on-surface-variant)] underline underline-offset-2" onClick={() => { setIsDeletionOpen(false); setDeletionConfirmation(""); setDeletionError(null); }} disabled={isDeleting}>취소</button>
                  </form>
                )}
              </section>
            ) : null}
        </div>
      </div>
    </main>
  );
}

/**
 * 크레딧 내역 목록과 페이지 이동.
 *
 * 캐러셀이 아니라 세로 목록 + 페이지 이동이다. 금액·날짜가 세로로 정렬돼야 훑어보기 쉽고,
 * 가로로 밀어 넘기면 "지금 몇 번째를 보고 있나"를 잃는다. 페이지가 하나뿐이면 이동 컨트롤을
 * 아예 그리지 않는다.
 */
function CreditLedgerPanel({ entries, signupBonus, isLoading }: { entries: readonly CreditLedgerEntryDto[]; signupBonus?: AccountMeResponse["signupBonus"]; isLoading: boolean }) {
  if (isLoading) return <ListSkeleton rows={3} />;
  if (entries.length === 0) {
    return <EmptyPanel>아직 내역이 없어요</EmptyPanel>;
  }

  const pages = chunkIntoPages(entries, creditLedgerPageSize).map((page, index) => (
    <ul key={index} className="divide-y divide-tt-line border-t border-tt-line">
      {page.map((entry) => <CreditLedgerRow key={entry.id} entry={entry} signupBonus={signupBonus} />)}
    </ul>
  ));

  return (
    <div className="grid gap-3">
      <AccountCarousel pages={pages} label="크레딧 내역" />
      {entries.length >= creditLedgerFetchLimit ? (
        <p className="text-center tt-caption font-semibold text-[var(--color-outline)]">최근 {creditLedgerFetchLimit}건까지 표시합니다.</p>
      ) : null}
    </div>
  );
}

/**
 * 한 줄.
 *
 * 모바일에서는 라벨과 금액을 한 줄에, 날짜를 그 아래에 둔다. 셋을 한 줄에 밀어 넣으면 좁은
 * 폭에서 라벨이 잘리는데, 잘려도 되는 건 날짜가 아니라 없는 편이 나은 정보다.
 */
function CreditLedgerRow({ entry, signupBonus }: { entry: CreditLedgerEntryDto; signupBonus?: AccountMeResponse["signupBonus"] }) {
  const { label, tone } = describeCreditLedgerEntry(entry, signupBonus);
  return (
    <li className="flex items-center justify-between gap-3 bg-[var(--tt-surface)] px-3.5 py-3 sm:px-4">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-[var(--color-on-surface)]">{label}</p>
        <time className="mt-0.5 block tt-caption font-semibold text-[var(--color-on-surface-variant)]" dateTime={entry.created_at}>
          {new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(entry.created_at))}
        </time>
      </div>
      <span className={`shrink-0 text-sm font-semibold tabular-nums ${tone === "debit" ? "text-[var(--color-on-surface-variant)]" : "text-[var(--tt-link)]"}`}>
        {formatCreditLedgerAmount(entry.amount)}
      </span>
    </li>
  );
}
