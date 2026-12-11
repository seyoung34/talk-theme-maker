"use client";

import { useEffect, useState } from "react";

/**
 * 현재 세션이 로그인 상태인가. `enabled`가 꺼져 있으면 `/api/session`을 부르지 않는다.
 * 응답이 없거나 실패하면 로그인하지 않은 것으로 본다. 실제 접근 권한은 서버가 따로 검사한다.
 */
export function useSignedInSession(enabled: boolean): boolean {
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    if (!enabled) {
      setSignedIn(false);
      return;
    }
    let active = true;
    fetch("/api/session", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("session request failed");
        return (await response.json()) as { user?: unknown };
      })
      .then((payload) => {
        if (active) setSignedIn(Boolean(payload.user));
      })
      .catch(() => {
        if (active) setSignedIn(false);
      });
    return () => {
      active = false;
    };
  }, [enabled]);

  return enabled && signedIn;
}
