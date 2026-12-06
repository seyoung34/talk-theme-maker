import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Compass } from "lucide-react";
import SiteHeader from "@/components/layout/SiteHeader";

export const metadata: Metadata = {
  // 루트 layout의 `%s | TalkTheme` 템플릿이 접미사를 붙인다.
  title: "페이지를 찾을 수 없어요",
  // 없는 주소는 검색 결과에 남을 이유가 없다. 다만 링크는 따라가게 둔다.
  robots: { index: false, follow: true },
};

export default function NotFound() {
  return (
    <main className="min-h-screen bg-[var(--tt-canvas)] text-[var(--color-on-background)]">
      <SiteHeader />
      <div className="grid place-items-center px-5 py-16 md:py-24">
        <section className="grid w-full max-w-xl gap-6 text-center">
          <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-[var(--tt-surface-quiet)] text-[var(--tt-link)]">
            <Compass className="size-7" aria-hidden="true" />
          </span>
          <div>
            <p className="text-xs font-black uppercase tracking-[0.16em] text-[var(--tt-ink-soft)]">404</p>
            <h1 className="mt-2 text-[28px] font-black leading-tight tracking-[-0.02em] sm:text-[38px]">
              찾으시는 페이지가 없어요
            </h1>
            <p className="mt-3 text-sm font-semibold leading-7 text-[var(--color-on-surface-variant)] sm:text-[15px]">
              주소가 바뀌었거나 삭제된 페이지일 수 있어요. 아래에서 다시 시작해 보세요.
            </p>
          </div>

          <div className="flex flex-wrap justify-center gap-2.5">
            <Link
              href="/template"
              className="group inline-flex min-h-12 items-center gap-2 rounded-full bg-[var(--tt-ink)] px-6 text-sm font-black text-[#ffffff] shadow-[0_14px_30px_rgba(0,0,0,0.4)] transition hover:-translate-y-0.5 hover:bg-[var(--tt-ink-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]"
            >
              내 테마 만들기
              <ArrowRight className="size-4 transition group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>
            <Link
              href="/guide"
              className="inline-flex min-h-12 items-center rounded-full border border-[var(--tt-line)] bg-white/85 px-6 text-sm font-black text-[var(--tt-link)] backdrop-blur transition hover:-translate-y-0.5 hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]"
            >
              만드는 법 보기
            </Link>
            <Link
              href="/"
              className="inline-flex min-h-12 items-center rounded-full px-4 text-sm font-black text-[var(--tt-ink-muted)] underline-offset-4 transition hover:text-[var(--tt-link)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]"
            >
              홈으로
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
