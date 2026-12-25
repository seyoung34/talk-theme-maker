"use client";

import { useEffect } from "react";
import type { AccountExportDto } from "@/lib/billing/apiTypes";

/**
 * 만드는 중인 파일이 있으면 10초마다 상태를 확인하고 목록을 새로 읽는다.
 *
 * status 조회는 멈춘 작업을 정산하는 역할도 한다. 응답 내용은 쓰지 않는다.
 */
export function usePendingExportPolling(accountId: string | null, exports: readonly AccountExportDto[] | undefined, refresh: () => Promise<void>) {
  const pendingExportKey = (exports ?? [])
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
        await refresh();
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
  }, [accountId, pendingExportKey, refresh]);

  return pendingExportKey;
}
