"use client";

import { useEffect, useState } from "react";

/**
 * 현재 세션이 관리자인가. `enabled`가 꺼져 있으면 `/api/session`을 부르지 않아 기존 요청 흐름이 그대로다.
 * 응답이 없거나 실패하면 관리자가 아닌 것으로 본다(토글을 숨기는 쪽이 안전하다).
 * 편집기는 `SiteHeader`를 그리지 않아 세션을 이미 들고 있는 곳이 없다. 값은 노출 판정에만 쓴다 — 관리자 권한 자체는 서버가 따로 검사한다.
 */
export function useAdminSession(enabled: boolean): boolean {
  const [isAdmin, setIsAdmin] = useState(false);
  const devPreview = process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_DEV_ADMIN_PREVIEW === "1";

  useEffect(() => {
    if (!enabled || devPreview) {
      setIsAdmin(false);
      return;
    }
    let active = true;
    fetch("/api/session", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("session request failed");
        return (await response.json()) as { isAdmin?: unknown };
      })
      .then((payload) => {
        if (active) setIsAdmin(payload.isAdmin === true);
      })
      .catch(() => {
        if (active) setIsAdmin(false);
      });
    return () => {
      active = false;
    };
  }, [enabled, devPreview]);

  return enabled && (devPreview || isAdmin);
}
