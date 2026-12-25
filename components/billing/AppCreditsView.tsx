"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import SiteHeader from "@/components/layout/SiteHeader";
import type { AccountMeResponse } from "@/lib/billing/apiTypes";
import { readJsonResponse } from "@/lib/shared/api/http";

/** 앱의 크레딧 화면. 잔액만 읽고 결제·이벤트 코드 경로는 부르지 않는다. */
export function AppCreditsView() {
  const [me, setMe] = useState<AccountMeResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    try {
      const response = await fetch("/api/me", { cache: "no-store" });
      if (!response.ok) throw new Error();
      setMe(await readJsonResponse<AccountMeResponse>(response));
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const quota = me?.exportQuota;

  return (
    <main className="min-h-screen bg-tt-canvas text-tt-ink">
      <SiteHeader currentPath="/credits" />
      <div className="mx-auto grid max-w-xl gap-3 px-4 py-5">
        <h1 className="sr-only">크레딧</h1>
        <section className="rounded-[18px] border border-tt-line bg-tt-surface p-5" aria-labelledby="app-credit-title">
          <h2 id="app-credit-title" className="text-sm font-semibold text-tt-ink-soft">보유 크레딧</h2>
          {failed ? (
            <p role="alert" className="mt-2 text-sm">크레딧을 불러오지 못했어요. <button type="button" className="min-h-11 font-semibold underline underline-offset-4" onClick={() => void load()}>다시 시도</button></p>
          ) : me && !me.user ? (
            <div className="mt-2 flex items-center justify-between gap-3 text-sm"><p>로그인하면 볼 수 있어요.</p><Link href="/login?returnTo=%2Fcredits" className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-tt-ink px-5 font-semibold text-tt-surface">로그인</Link></div>
          ) : (
            <p className="mt-1 flex items-baseline gap-1.5" role="status"><strong className="tt-numeric text-4xl font-bold">{me ? me.credits : "—"}</strong><span className="text-sm font-semibold">크레딧</span></p>
          )}
          {quota ? <p className="mt-4 border-t border-tt-line pt-4 text-sm">오늘 무료 저장 <strong>{quota.remaining}/{quota.limit}회</strong> 남음</p> : null}
        </section>
        <p className="px-1 text-sm leading-6 text-tt-ink-muted">크레딧 충전은 준비 중이에요.</p>
      </div>
    </main>
  );
}
