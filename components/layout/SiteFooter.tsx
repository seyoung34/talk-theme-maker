"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAppChannel } from "@/components/runtime/AppChannelProvider";
import { affiliationNotice, policyLinks } from "@/lib/policies/links";

const hiddenPrefixes = ["/edit", "/admin", "/project"];

export default function SiteFooter() {
  const { isAndroidPlayApp } = useAppChannel();
  const pathname = usePathname();
  // 앱에서는 같은 링크와 고지를 마이 화면 아래에 둔다(`AppAccountMenu`).
  if (isAndroidPlayApp) return null;
  if (hiddenPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) return null;

  return (
    <footer data-web-chrome="footer" className="border-t border-[var(--tt-line)] bg-[var(--tt-surface-faint)] text-[var(--tt-ink-muted)]">
      <div className="mx-auto grid max-w-7xl gap-5 px-5 py-10 md:grid-cols-[minmax(0,1fr)_auto] md:items-end md:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-black uppercase tracking-[0.16em] text-[var(--tt-link)]">Talk Theme</p>
          <p className="mt-2.5 text-[11px] font-semibold leading-relaxed text-[var(--tt-ink-muted)]">
            {affiliationNotice[0]}
            {affiliationNotice[1]}
          </p>
        </div>
        <nav className="flex flex-wrap gap-x-4 text-xs font-bold" aria-label="정책 및 고객지원">{policyLinks.map((item) => <Link key={item.href} href={item.href} className="inline-flex min-h-11 min-w-11 items-center underline-offset-4 transition hover:text-[var(--tt-ink)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-ink)]">{item.label}</Link>)}</nav>
      </div>
    </footer>
  );
}
