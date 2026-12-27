"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AdminInitialData } from "@/lib/admin/initialData";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, CheckCircle2, LoaderCircle, RefreshCw, Send } from "lucide-react";
import { InfoTip } from "@/components/common/InfoTip";
import AdminPageHeader, { adminPageClassName, adminPageNarrowClassName } from "@/components/admin/shell/AdminPageHeader";
import { InquiryHeader, InquiryMessageList, formatInquiryDate } from "@/components/inquiry/InquiryThread";
import { inquiryLimits, inquiryStatuses, inquiryStatusLabels, type Inquiry, type InquiryStatus } from "@/lib/inquiries/types";

export default function AdminInquiriesClient({ initialData, initialId }: { initialId?: string; initialData?: AdminInitialData<Inquiry[]> }) {
  const [inquiries, setInquiries] = useState<Inquiry[]>(initialData?.ok ? initialData.value : []);
  const [selected, setSelected] = useState<(Inquiry & { userId?: string }) | null>(null);
  const [filter, setFilter] = useState<InquiryStatus | "all">("open");
  const [isLoading, setIsLoading] = useState(!initialData);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(initialData && !initialData.ok ? initialData.error : null);
  const notice = detailError ?? (!selected ? listError : null);
  const initialFilter = useRef(initialData ? "open" : null);
  const [draftsById, setDraftsById] = useState<Record<string, string>>({});
  const answer = selected ? draftsById[selected.id] ?? "" : "";
  const listRequest = useRef(0);
  const detailRequest = useRef(0);
  const [changing, setChanging] = useState<InquiryStatus | null>(null);
  const [isSending, setIsSending] = useState(false);
  const busy = isSending || changing !== null;
  const router = useRouter();

  /**
   * 사이드바 "답변 대기" 배지를 다시 센다.
   *
   * 배지는 콘솔 layout이 서버에서 세는데, layout은 화면 이동 사이에 유지돼 이 화면의 목록만
   * 새로 받아서는 바뀌지 않는다. 문의 상태가 바뀔 수 있는 동작 뒤에만 서버 컴포넌트를 다시
   * 받는다. 첫 진입은 layout이 이미 같은 시점에 셌으므로 부르지 않는다.
   */
  const refreshShellBadges = useCallback(() => router.refresh(), [router]);

  const load = useCallback(async () => {
    const request = ++listRequest.current;
    setIsLoading(true);
    setDetailError(null);
    setListError(null);
    try {
      const query = filter === "all" ? "" : `?status=${filter}`;
      const response = await fetch(`/api/admin/inquiries${query}`, { cache: "no-store" });
      const payload = (await response.json()) as { inquiries?: Inquiry[]; error?: string };
      if (!response.ok) throw new Error(payload.error);
      if (request !== listRequest.current) return;
      setInquiries(payload.inquiries ?? []);
    } catch (error) {
      if (request !== listRequest.current) return;
      setInquiries([]);
      setListError(error instanceof Error && error.message ? error.message : "문의 목록을 불러오지 못했습니다.");
    } finally {
      if (request === listRequest.current) setIsLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    if (filter === initialFilter.current) return;
    initialFilter.current = null;
    void load();
  }, [filter, load]);

  const summary = useMemo(() => ({ total: inquiries.length }), [inquiries]);

  const open = useCallback(async (id: string) => {
    const request = ++detailRequest.current;
    setDetailError(null);
    try {
      const response = await fetch(`/api/admin/inquiries/${encodeURIComponent(id)}`, { cache: "no-store" });
      const payload = (await response.json()) as { inquiry?: Inquiry; userId?: string; error?: string };
      if (!response.ok) throw new Error(payload.error);
      if (request !== detailRequest.current) return;
      setSelected(payload.inquiry ? { ...payload.inquiry, userId: payload.userId } : null);
    } catch (error) {
      if (request !== detailRequest.current) return;
      setSelected(null);
      setDetailError(error instanceof Error && error.message ? error.message : "문의를 불러오지 못했습니다.");
    }
  }, []);

  useEffect(() => {
    setSelected(null);
    if (initialId) void open(initialId);
    return () => { detailRequest.current++; };
  }, [initialId, open]);

  const close = () => {
    detailRequest.current++;
    setSelected(null);
    setDetailError(null);
    if (initialId) router.replace("/admin/inquiries");
  };

  const reply = async () => {
    if (!selected || busy || !answer.trim()) return;
    setDetailError(null);
    setIsSending(true);
    try {
      const response = await fetch(`/api/admin/inquiries/${selected.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: answer }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error);
      setDraftsById((prev) => ({ ...prev, [selected.id]: "" }));
      await load();
      await open(selected.id);
      refreshShellBadges();
    } catch (error) {
      setDetailError(error instanceof Error && error.message ? error.message : "답변을 저장하지 못했습니다.");
    } finally {
      setIsSending(false);
    }
  };

  const changeStatus = async (status: InquiryStatus) => {
    if (!selected || busy) return;
    setDetailError(null);
    setChanging(status);
    try {
      const response = await fetch(`/api/admin/inquiries/${selected.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error);
      await load();
      await open(selected.id);
      refreshShellBadges();
    } catch (error) {
      setDetailError(error instanceof Error && error.message ? error.message : "상태를 변경하지 못했습니다.");
    } finally {
      setChanging(null);
    }
  };

  return (
    <main className={adminPageClassName}>
      <div className={adminPageNarrowClassName}>
        <AdminPageHeader
          eyebrow="Inquiries"
          title="문의 관리"
          info={(
            <InfoTip label="문의 관리 안내">
              답변을 등록해도 사용자에게 알림이 가지 않습니다. 사용자가 서비스에 들어와 확인합니다. 종료로 바꾸면 사용자는 더 이상 답신할 수 없습니다.
            </InfoTip>
          )}
        >
          <div className="flex flex-wrap gap-2">
            {(["open", "answered", "closed", "all"] as const).map((value) => (
              <button
                key={value}
                type="button"
                disabled={busy}
                onClick={() => { close(); setFilter(value); }}
                className={`rounded-full px-3 py-2 text-xs font-bold transition ${filter === value ? "bg-tt-ink text-white" : "border border-tt-line bg-tt-surface-faint text-tt-ink-soft hover:bg-tt-surface-quiet"}`}
              >
                {value === "all" ? "전체" : inquiryStatusLabels[value]}
              </button>
            ))}
            <button type="button" disabled={busy} onClick={() => { void (selected ? open(selected.id) : load()); refreshShellBadges(); }} className="inline-flex items-center gap-1.5 rounded-full border border-tt-line px-3 py-2 text-xs font-bold text-tt-ink-soft transition hover:bg-tt-surface-quiet">
              <RefreshCw size={13} aria-hidden="true" />
              새로고침
            </button>
          </div>
        </AdminPageHeader>

        {notice ? (
          <p role="alert" className="mt-4 flex items-center gap-2 rounded-xl bg-[#fff1f0] px-4 py-3 text-xs font-bold text-[#c0392b]">
            <AlertCircle size={14} aria-hidden="true" />
            {notice}
          </p>
        ) : null}

        {selected ? (
          <section className="mt-6 rounded-[28px] border border-tt-line bg-white/92 px-6 py-7 shadow-[0_22px_62px_rgba(0,0,0,0.09)]">
            <button type="button" disabled={busy} onClick={close} className="inline-flex items-center gap-1 rounded-full border border-tt-line px-3 py-1.5 text-xs font-bold text-tt-ink-soft transition hover:bg-tt-surface-quiet">
              <ArrowLeft size={13} aria-hidden="true" />
              목록으로
            </button>
            <div className="mt-4">
              <InquiryHeader inquiry={selected} />
              <h2 className="mt-2 text-xl font-extrabold text-[var(--color-on-surface)]">{selected.title}</h2>
              {selected.exportJobId ? (
                <p className="mt-1.5 text-xs font-bold text-tt-ink-soft">내보내기 작업 {selected.exportJobId}</p>
              ) : null}
              {selected.userId ? (
                <Link href={`/admin/customers?id=${selected.userId}`} className="mt-2 inline-block text-xs font-bold underline underline-offset-4">
                  고객 정보 보기
                </Link>
              ) : null}
            </div>
            <div className="mt-5">
              <InquiryMessageList messages={selected.messages ?? []} />
            </div>
            <div className="mt-5 grid gap-2">
              <textarea value={answer} disabled={busy} onChange={(event) => {
                const value = event.currentTarget.value;
                setDraftsById((prev) => ({ ...prev, [selected.id]: value }));
              }} maxLength={inquiryLimits.bodyMax} rows={5} className="rounded-xl border border-tt-line bg-white p-3 text-sm font-semibold leading-6 outline-none focus-visible:border-tt-focus-ring" placeholder="답변 내용" />
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void reply()} disabled={busy || !answer.trim()} className="inline-flex h-11 items-center gap-2 rounded-xl bg-tt-ink px-4 text-sm font-extrabold text-white transition hover:bg-tt-ink-soft disabled:opacity-60">
                  {isSending ? <LoaderCircle size={15} className="animate-spin" aria-hidden="true" /> : <Send size={15} aria-hidden="true" />}
                  답변 등록
                </button>
                {inquiryStatuses.filter((status) => status !== selected.status).map((status) => (
                  <button key={status} type="button" disabled={busy} onClick={() => void changeStatus(status)} className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-tt-line px-4 text-sm font-bold text-tt-ink-soft transition hover:bg-tt-surface-quiet">
                    <CheckCircle2 size={14} aria-hidden="true" />
                    {changing === status ? "변경 중…" : `${inquiryStatusLabels[status]}로`}
                  </button>
                ))}
              </div>
            </div>
          </section>
        ) : (
          <section className="mt-6 overflow-hidden rounded-[28px] border border-tt-line bg-white/92 shadow-[0_22px_62px_rgba(0,0,0,0.09)]">
            {isLoading ? (
              <p className="px-5 py-12 text-center text-sm font-bold text-tt-ink-soft">불러오는 중입니다.</p>
            ) : inquiries.length < 1 ? (
              <p className="px-5 py-12 text-center text-sm font-bold text-tt-ink-soft">해당하는 문의가 없습니다. (전체 {summary.total}건)</p>
            ) : (
              <ul>
                {inquiries.map((inquiry) => (
                  <li key={inquiry.id} className="border-b border-tt-line last:border-b-0">
                    <button type="button" onClick={() => void open(inquiry.id)} className="flex w-full items-center gap-3 px-5 py-4 text-left transition hover:bg-tt-surface-faint sm:px-7">
                      <span className="min-w-0 flex-1">
                        <InquiryHeader inquiry={inquiry} />
                        <strong className="mt-1.5 block truncate text-sm font-extrabold text-[var(--color-on-surface)]">{inquiry.title}</strong>
                      </span>
                      <span className="shrink-0 text-[11px] font-bold text-tt-ink-muted">{formatInquiryDate(inquiry.updatedAt)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
