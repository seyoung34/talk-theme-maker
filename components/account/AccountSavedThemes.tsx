"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ExportHistoryPanel } from "@/components/account/ExportHistoryPanel";
import { usePendingExportPolling } from "@/components/account/usePendingExportPolling";
import type { AccountMeResponse } from "@/lib/billing/apiTypes";
import { readJsonResponse } from "@/lib/shared/api/http";

/** 앱의 내 테마 탭에서 계정에 저장한 테마를 읽기 전용으로 보여 준다. */
export function AccountSavedThemes() {
  const [me, setMe] = useState<AccountMeResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/me", { cache: "no-store" });
      if (!response.ok) throw new Error();
      setMe(await readJsonResponse<AccountMeResponse>(response));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  usePendingExportPolling(me?.user?.id ?? null, me?.exports, refresh);

  return (
    <section className="rounded-[18px] border border-tt-line bg-tt-surface p-4" aria-labelledby="account-saved-themes-title">
      <h2 id="account-saved-themes-title" className="mb-3 text-base font-bold">계정에 저장한 테마</h2>
      {failed && !me ? (
        <p role="alert" className="text-sm">저장한 테마를 불러오지 못했어요. <button type="button" className="min-h-11 font-semibold underline underline-offset-4" onClick={() => void refresh()}>다시 시도</button></p>
      ) : me && !me.user ? (
        <p className="flex items-center justify-between gap-3 text-sm text-tt-ink-soft">로그인하면 저장한 테마를 볼 수 있어요.<Link href={`/login?returnTo=${encodeURIComponent("/template?tab=personal")}`} className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-tt-ink px-5 font-semibold text-tt-surface">로그인</Link></p>
      ) : (
        <ExportHistoryPanel exports={me?.exports ?? []} isLoading={!me} readOnly />
      )}
    </section>
  );
}
