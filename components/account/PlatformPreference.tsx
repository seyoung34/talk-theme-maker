"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useAppChannel } from "@/components/runtime/AppChannelProvider";
import type { ThemePlatform } from "@/lib/theme/types";

export function mobilePlatform(app: boolean, ua: string): ThemePlatform | null {
  if (app || /Android/i.test(ua)) return "android";
  return /iPhone/i.test(ua) ? "ios" : null;
}

async function preference(platform?: ThemePlatform | null, ifNull = true): Promise<ThemePlatform | null> {
  const signal = AbortSignal.timeout(6000);
  const response = await fetch("/api/account/platform", platform ? {
    signal,
    method: "PATCH", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ platform, if_null: ifNull }), keepalive: true,
  } : { signal, cache: "no-store" });
  if (!response.ok) throw new Error("Platform preference unavailable");
  return (await response.json()).platform;
}

export function learnExportPlatform(platform: ThemePlatform, app: boolean) {
  void preference(mobilePlatform(app, navigator.userAgent) ?? platform).catch(() => {});
}

const PlatformContext = createContext<ThemePlatform | null | undefined>(null);
export const usePreferredPlatform = () => useContext(PlatformContext);

export function PlatformPreferenceProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { isAndroidPlayApp } = useAppChannel();
  const [loaded, setLoaded] = useState<{ path: string; platform: ThemePlatform | null }>();
  useEffect(() => {
    let active = true;
    setLoaded(undefined);
    const mobile = mobilePlatform(isAndroidPlayApp, navigator.userAgent);
    if (mobile || pathname === "/template" || pathname === "/account") {
      void preference(mobile).catch(() => null).then(platform => {
        if (active) setLoaded({ path: pathname, platform });
      });
    }
    return () => { active = false; };
  }, [pathname, isAndroidPlayApp]);
  return <PlatformContext.Provider value={loaded?.path === pathname ? loaded.platform : undefined}>{children}</PlatformContext.Provider>;
}

export function PlatformSetting() {
  const stored = usePreferredPlatform();
  const [choice, setChoice] = useState<ThemePlatform | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  async function save(next: ThemePlatform) {
    const previous = choice;
    setChoice(next);
    setSaving(true);
    setFailed(false);
    try {
      if (await preference(next, false) !== next) throw new Error();
    } catch {
      setChoice(previous);
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }
  return <div className="col-span-2 border-t border-[var(--tt-line)] pt-3">
    <dt className="text-sm font-bold">기본 테마 기기</dt>
    <dd>
      <div className="my-2 flex rounded-xl bg-[var(--tt-surface-quiet)] p-1">
        {(["android", "ios"] as const).map(os => <button key={os} type="button" disabled={saving}
          aria-pressed={(choice ?? stored) === os} onClick={() => void save(os)}
          className="min-h-11 flex-1 rounded-lg text-sm font-bold aria-pressed:bg-[var(--tt-ink)] aria-pressed:text-[var(--tt-on-ink)]">
          {os === "android" ? "Android" : "iPhone"}
        </button>)}
      </div>
      <p className="tt-caption">새 테마를 시작할 때 기본으로 열려요. 편집 중 언제든 바꿀 수 있어요.</p>
      {failed && <p role="alert">기기 설정을 저장하지 못했어요. 다시 시도해 주세요.</p>}
    </dd>
  </div>;
}
