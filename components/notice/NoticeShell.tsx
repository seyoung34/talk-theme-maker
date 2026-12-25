import Link from "next/link";
import { ArrowLeft, Pin } from "lucide-react";
import SiteHeader from "@/components/layout/SiteHeader";
import { noticeCategoryLabels, type Notice } from "@/lib/notices/types";
import { formatKoreanDate } from "@/lib/shared/koreanDate";
import type { ReactNode } from "react";

/** 공지 목록·상세가 공유하는 껍데기. 정책 문서 페이지와 같은 표면을 쓴다. */
export function NoticeShell({ title, backHref, backLabel, children }: {
  title: string;
  backHref: string;
  backLabel: string;
  children: ReactNode;
}) {
  return (
    <main className="min-h-screen bg-[var(--tt-canvas)] text-[var(--tt-ink)]">
      <SiteHeader currentPath="/notice" />
      <div className="mx-auto w-full max-w-5xl px-5 py-8 md:px-8 md:py-12">
        <Link
          href={backHref}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--tt-line)] bg-tt-surface px-3.5 py-2 text-xs font-black text-[var(--tt-link)] transition hover:bg-[var(--tt-surface-faint)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]"
        >
          <ArrowLeft size={15} aria-hidden="true" />
          {backLabel}
        </Link>

        <header className="mt-6">
          <h1 className="font-[var(--font-display)] text-2xl font-semibold tracking-[-0.04em] text-[var(--tt-ink)] sm:text-[28px]">
            {title}
          </h1>
        </header>

        {children}
      </div>
    </main>
  );
}

export function NoticeMeta({ notice }: { notice: Notice }) {
  return (
    <span className="flex flex-wrap items-center gap-2 text-xs font-bold">
      {notice.pinned ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--tt-surface-quiet)] px-2.5 py-1 text-[var(--tt-ink-soft)]">
          <Pin size={12} aria-hidden="true" />
          고정
        </span>
      ) : null}
      <span className="rounded-full border border-[var(--tt-line)] bg-[var(--tt-surface-faint)] px-2.5 py-1 text-[var(--tt-ink-soft)]">{noticeCategoryLabels[notice.category]}</span>
      <span className="text-[var(--tt-ink-muted)]">{formatKoreanDate(notice.publishedAt ?? notice.createdAt)}</span>
    </span>
  );
}
