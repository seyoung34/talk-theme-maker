"use client";

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, RefreshCw, Search } from "lucide-react";
import AdminPageHeader, { adminPageClassName } from "@/components/admin/shell/AdminPageHeader";
import type { AdminCustomerDetail, AdminCustomerSearch, AdminRefundReviewList } from "@/lib/admin/customerTypes";
import { inquiryCategoryLabels, inquiryStatusLabels, isInquiryCategory, isInquiryStatus } from "@/lib/inquiries/types";

const dateTime = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "short" });
const formatTime = (value: string | null) => (value ? dateTime.format(new Date(value)) : "—");
const formatMoney = (amount: number, currency = "KRW") =>
  currency === "KRW" ? `${amount.toLocaleString("ko-KR")}원` : `${amount.toLocaleString("ko-KR")} ${currency}`;

const ledgerTypeLabels: Record<string, string> = { purchase: "구매", export: "내보내기", promotion: "프로모션", refund: "환불", generation: "AI 생성" };
const refundStatusLabels: Record<string, string> = { none: "환불 없음", requested: "환불 요청", refunded: "환불 완료", review_required: "환불 검토 필요" };
const generationKindLabels: Record<string, string> = { generate: "새 생성", revision: "수정" };

type Loaded<T> = { data: T | null; error: string | null; isLoading: boolean; reload: () => void };

/** 주소가 바뀌면 이전 응답을 버리고 다시 읽는다. `url`이 없으면 읽지 않는다. */
function useAdminJson<T>(url: string | null, fallback: string): Loaded<T> {
  const [state, setState] = useState<{ url: string | null; data: T | null; error: string | null }>({ url: null, data: null, error: null });
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => {
    setState({ url: null, data: null, error: null });
    setVersion((current) => current + 1);
  }, []);

  useEffect(() => {
    if (!url) return;
    let active = true;
    void (async () => {
      try {
        const response = await fetch(url, { cache: "no-store" });
        const payload = (await response.json()) as T & { error?: string };
        if (!response.ok) throw new Error(payload.error);
        if (active) setState({ url, data: payload, error: null });
      } catch (error) {
        if (active) setState({ url, data: null, error: error instanceof Error && error.message ? error.message : fallback });
      }
    })();
    return () => { active = false; };
  }, [url, fallback, version]);

  const current = url !== null && state.url === url;
  return { data: current ? state.data : null, error: current ? state.error : null, isLoading: url !== null && !current, reload };
}

export default function AdminCustomersClient({ id }: { id?: string }) {
  const [tab, setTab] = useState<"review" | "search">("review");
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");

  const reviews = useAdminJson<AdminRefundReviewList>(!id && tab === "review" ? "/api/admin/customers?view=review" : null, "환불 검토 목록을 불러오지 못했습니다.");
  const search = useAdminJson<AdminCustomerSearch>(!id && tab === "search" && query ? `/api/admin/customers?q=${encodeURIComponent(query)}` : null, "고객을 검색하지 못했습니다.");
  const detail = useAdminJson<{ customer: AdminCustomerDetail }>(id ? `/api/admin/customers/${encodeURIComponent(id)}` : null, "고객 정보를 불러오지 못했습니다.");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const next = input.trim();
    if (!next) return;
    if (next === query) search.reload();
    else setQuery(next);
  };

  return (
    <main className={adminPageClassName}>
      <AdminPageHeader
        eyebrow="Customers"
        title={id ? "고객 상세" : "고객"}
        description="읽기 전용입니다. 크레딧 지급과 환불 처리는 이 화면에서 할 수 없습니다."
        actions={id ? (
          <>
            <Link href="/admin/customers" className={buttonClassName}><ArrowLeft size={15} aria-hidden="true" />목록으로</Link>
            <button type="button" className={buttonClassName} onClick={detail.reload}><RefreshCw size={15} aria-hidden="true" />새로고침</button>
          </>
        ) : null}
      >
        {id ? null : (
          <div className="flex flex-wrap gap-2">
            {(["review", "search"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={tab === value}
                onClick={() => setTab(value)}
                className={`rounded-full px-3 py-2 text-xs font-bold transition ${tab === value ? "bg-tt-ink text-white" : "border border-tt-line bg-tt-surface-faint text-tt-ink-soft hover:bg-tt-surface-quiet"}`}
              >
                {value === "review" ? "환불 검토 필요" : "고객 검색"}
              </button>
            ))}
          </div>
        )}
      </AdminPageHeader>

      {id ? (
        <>
          <Status loaded={detail} />
          {detail.data ? <CustomerDetail customer={detail.data.customer} /> : null}
        </>
      ) : tab === "review" ? (
        <>
          <Status loaded={reviews} />
          {reviews.data ? <ReviewList list={reviews.data} /> : null}
        </>
      ) : (
        <>
          <form onSubmit={submit} className="flex max-w-xl gap-2" role="search">
            <input
              value={input}
              onChange={(event) => setInput(event.currentTarget.value)}
              aria-label="이메일 또는 사용자 UUID"
              placeholder="이메일(일부 가능) 또는 사용자 UUID"
              className="h-10 min-w-0 flex-1 rounded-lg border border-[var(--color-outline-variant)] bg-white px-3 text-sm font-semibold outline-none focus:border-[var(--color-info)]"
            />
            <button type="submit" className={buttonClassName} disabled={!input.trim()}><Search size={15} aria-hidden="true" />검색</button>
          </form>
          <Status loaded={search} />
          {search.data ? <SearchResults result={search.data} /> : null}
        </>
      )}
    </main>
  );
}

function Status({ loaded }: { loaded: Loaded<unknown> }) {
  if (loaded.isLoading) return <p className="text-sm font-bold text-tt-ink-soft">불러오는 중입니다.</p>;
  if (!loaded.error) return null;
  return (
    <p role="alert" className="flex flex-wrap items-center gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
      <AlertCircle size={15} aria-hidden="true" />
      {loaded.error}
      <button type="button" className="underline" onClick={loaded.reload}>다시 시도</button>
    </p>
  );
}

function ReviewList({ list }: { list: AdminRefundReviewList }) {
  return (
    <Section title={`환불 검토 필요 ${list.total}건`} note={list.total > list.reviews.length ? `최근 ${list.reviews.length}건만 표시합니다.` : undefined}>
      <Rows empty="검토를 기다리는 환불이 없습니다.">
        {list.reviews.map((review) => (
          <Row
            key={review.id}
            href={`/admin/customers?id=${review.userId}`}
            title={review.email ?? review.userId}
            meta={`주문 ${review.orderId} · ${review.provider} · ${formatTime(review.updatedAt)}`}
            value={formatMoney(review.amount)}
            detail={`환불 ${formatMoney(review.refundAmount)} · 크레딧 ${review.credits}`}
          />
        ))}
      </Rows>
    </Section>
  );
}

function SearchResults({ result }: { result: AdminCustomerSearch }) {
  return (
    <Section title={`검색 결과 ${result.customers.length}명`} note={result.truncated ? "결과가 더 있습니다. 검색어를 좁혀 주세요." : undefined}>
      <Rows empty="일치하는 고객이 없습니다.">
        {result.customers.map((customer) => (
          <Row key={customer.userId} href={`/admin/customers?id=${customer.userId}`} title={customer.email || "이메일 없음"} meta={customer.userId} detail={`가입 ${formatTime(customer.createdAt)}`} />
        ))}
      </Rows>
    </Section>
  );
}

function CustomerDetail({ customer }: { customer: AdminCustomerDetail }) {
  const { profile, balance } = customer;
  return (
    <div className="grid gap-4">
      <section className="grid gap-3 rounded-2xl border border-[var(--color-outline-variant)] bg-white p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <div className="min-w-0">
          <h2 className="break-all text-lg font-bold text-[var(--color-on-surface)]">{profile.email || "이메일 없음"}</h2>
          <p className="mt-1 break-all text-xs font-semibold text-[var(--color-on-surface-variant)]">{profile.userId}</p>
          <p className="mt-1 text-xs font-semibold text-[var(--color-on-surface-variant)]">가입 {formatTime(profile.createdAt)} · {profile.provider ?? "email"}</p>
        </div>
        <div className="sm:text-right">
          <p className="text-xs font-bold text-[var(--color-on-surface-variant)]">크레딧 잔액</p>
          <p className="text-3xl font-black text-[var(--color-on-surface)]">{balance.balance.toLocaleString("ko-KR")}</p>
          {balance.billingHold ? <p className="text-xs font-black text-red-700">결제 보류 · {balance.billingHoldReason ?? "사유 없음"}</p> : null}
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <Section title="크레딧 원장" note="최근 20건">
          <Rows empty="원장 기록이 없습니다.">
            {customer.ledger.map((entry) => (
              <Row key={entry.id} title={ledgerTypeLabels[entry.type] ?? entry.type} meta={`${entry.reason} · ${formatTime(entry.createdAt)}`} value={`${entry.amount > 0 ? "+" : ""}${entry.amount}`} />
            ))}
          </Rows>
        </Section>
        <Section title="결제·환불" note="최근 20건">
          <Rows empty="결제 내역이 없습니다.">
            {customer.payments.map((payment) => (
              <Row
                key={payment.id}
                title={`${payment.provider} · ${payment.status}`}
                meta={`주문 ${payment.orderId} · ${formatTime(payment.createdAt)}`}
                value={formatMoney(payment.amount, payment.currency)}
                detail={`${refundStatusLabels[payment.refundStatus] ?? payment.refundStatus}${payment.refundAmount > 0 ? ` ${formatMoney(payment.refundAmount, payment.currency)}` : ""} · 크레딧 ${payment.credits}`}
                alert={payment.refundStatus === "review_required"}
              />
            ))}
          </Rows>
        </Section>
        <Section title="AI 생성 작업" note="최근 20건">
          <Rows empty="AI 생성 작업이 없습니다.">
            {customer.generationJobs.map((job) => (
              <Row
                key={job.id}
                title={`${generationKindLabels[job.kind] ?? job.kind} · ${job.status}`}
                meta={`${formatTime(job.createdAt)}${job.errorCode ? ` · ${job.errorCode}` : ""}`}
                value={job.isFreeRevision ? "무료 수정" : `크레딧 ${job.creditCost}`}
                alert={job.status === "failed"}
              />
            ))}
          </Rows>
        </Section>
        <Section title="Export" note="최근 20건">
          <Rows empty="Export 내역이 없습니다.">
            {customer.exportJobs.map((job) => (
              <Row
                key={job.id}
                title={`${job.platform === "ios" ? "iOS" : "Android"} · ${job.status}`}
                meta={`${formatTime(job.createdAt)}${job.stage ? ` · ${job.stage}` : ""}${job.errorCode ? ` · ${job.errorCode}` : ""}`}
                value={`크레딧 ${job.creditCost}`}
                detail={job.id}
                alert={job.status === "failed"}
              />
            ))}
          </Rows>
        </Section>
        <Section title="문의" note="최근 20건">
          <Rows empty="문의 내역이 없습니다.">
            {customer.inquiries.map((inquiry) => (
              <Row
                key={inquiry.id}
                href={`/admin/inquiries?id=${inquiry.id}`}
                title={inquiry.title}
                meta={`${isInquiryCategory(inquiry.category) ? inquiryCategoryLabels[inquiry.category] : inquiry.category} · ${formatTime(inquiry.createdAt)}`}
                value={isInquiryStatus(inquiry.status) ? inquiryStatusLabels[inquiry.status] : inquiry.status}
              />
            ))}
          </Rows>
        </Section>
      </div>
    </div>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="min-w-0 content-start overflow-hidden rounded-2xl border border-[var(--color-outline-variant)] bg-white">
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--color-outline-variant)] px-4 py-3">
        <h2 className="text-sm font-black text-[var(--color-on-surface)]">{title}</h2>
        {note ? <span className="text-xs font-semibold text-[var(--color-on-surface-variant)]">{note}</span> : null}
      </header>
      {children}
    </section>
  );
}

function Rows({ empty, children }: { empty: string; children: ReactNode[] }) {
  if (children.length === 0) return <p className="px-4 py-6 text-sm font-semibold text-[var(--color-on-surface-variant)]">{empty}</p>;
  return <ul className="divide-y divide-[var(--color-outline-variant)]">{children}</ul>;
}

function Row({ title, meta, value, detail, href, alert = false }: { title: string; meta: string; value?: string; detail?: string; href?: string; alert?: boolean }) {
  const body = (
    <div className="flex items-start justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <p className={`break-all text-sm font-bold ${alert ? "text-red-700" : "text-[var(--color-on-surface)]"}`}>{title}</p>
        <p className="mt-0.5 break-all text-xs font-semibold text-[var(--color-on-surface-variant)]">{meta}</p>
        {detail ? <p className={`mt-0.5 break-all text-xs font-semibold ${alert ? "text-red-700" : "text-[var(--color-on-surface-variant)]"}`}>{detail}</p> : null}
      </div>
      {value ? <span className="shrink-0 text-sm font-bold text-[var(--color-on-surface)]">{value}</span> : null}
    </div>
  );
  return <li>{href ? <Link href={href} className="block transition hover:bg-[var(--color-surface-low)]">{body}</Link> : body}</li>;
}

const buttonClassName = "inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--color-outline-variant)] bg-white px-3 text-sm font-semibold text-[var(--color-on-surface)] transition hover:bg-[var(--color-surface-container)] disabled:cursor-not-allowed disabled:opacity-50";
