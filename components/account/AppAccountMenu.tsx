"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { openAnalyticsSettings } from "@/components/analytics/openAnalyticsSettings";
import SignOutDialog from "@/components/auth/SignOutDialog";
import { isAnalyticsEnabledForOrigin } from "@/lib/analytics/ga4";
import { affiliationNotice, policyLinks } from "@/lib/policies/links";

const labels: Record<string, string> = { "/account/inquiries": "문의하기", "/support": "고객지원·사업자 정보" };
const rowClassName = "flex min-h-12 w-full items-center justify-between gap-3 px-4 text-left text-[15px] font-medium text-tt-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-tt-focus-ring";

/** 앱에는 푸터가 없다. 정책·고객지원·사업자 정보와 비제휴 고지를 로그인하지 않아도 여기서 볼 수 있어야 한다. */
export function AppAccountMenu({ isLoggedIn }: { isLoggedIn: boolean }) {
  const [hasAnalytics, setHasAnalytics] = useState(false);
  const [isSignOutOpen, setIsSignOutOpen] = useState(false);
  useEffect(() => setHasAnalytics(isAnalyticsEnabledForOrigin(window.location.origin)), []);
  const links = [{ href: "/notice", label: "공지사항" }, { href: "/guide", label: "이용 방법" }, ...policyLinks];

  return (
    <div className="grid gap-4">
      <nav aria-label="고객지원 및 정책" className="divide-y divide-tt-line overflow-hidden rounded-[18px] border border-tt-line bg-tt-surface">
        {links.map((item) => <Link key={item.href} href={item.href} className={rowClassName}>{labels[item.href] ?? item.label}<ChevronRight size={18} className="shrink-0 text-tt-ink-muted" aria-hidden="true" /></Link>)}
        {hasAnalytics ? <button type="button" className={rowClassName} onClick={openAnalyticsSettings}>이용 분석 설정<ChevronRight size={18} className="shrink-0 text-tt-ink-muted" aria-hidden="true" /></button> : null}
        {isLoggedIn ? <button type="button" className={rowClassName} onClick={() => setIsSignOutOpen(true)}>로그아웃</button> : null}
      </nav>
      <p className="px-1 text-xs leading-5 text-tt-ink-muted">{affiliationNotice.join(" ")}</p>
      <SignOutDialog open={isSignOutOpen} onOpenChange={setIsSignOutOpen} />
    </div>
  );
}
