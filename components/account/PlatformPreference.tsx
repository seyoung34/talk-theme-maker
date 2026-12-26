"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { hasSupabaseBrowserConfig } from "@/lib/supabase/config";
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

type PlatformState = {
  platform: ThemePlatform | null | undefined;
  save: (next: ThemePlatform) => Promise<void>;
  learn: (next: ThemePlatform) => void;
};

const PlatformContext = createContext<PlatformState>({
  platform: null,
  save: async () => { throw new Error("Missing preference provider"); },
  learn: () => {},
});
export const usePreferredPlatform = () => useContext(PlatformContext).platform;
export const useLearnExportPlatform = () => useContext(PlatformContext).learn;

export function PlatformPreferenceProvider({ children }: { children: React.ReactNode }) {
  const { isAndroidPlayApp } = useAppChannel();
  const [userId, setUserId] = useState<string | null>();
  const [platform, setPlatform] = useState<ThemePlatform | null>();
  const revision = useRef(0);

  useEffect(() => {
    if (!hasSupabaseBrowserConfig()) {
      setUserId(null);
      return;
    }
    const { data } = createClient().auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user.id ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const current = ++revision.current;
    setPlatform(userId === null ? null : undefined);
    if (userId) {
      const mobile = mobilePlatform(isAndroidPlayApp, navigator.userAgent);
      void preference(mobile).catch(() => null).then(result => {
        if (current === revision.current) setPlatform(result);
      });
    }
    return () => { revision.current++; };
  }, [userId, isAndroidPlayApp]);

  async function save(next: ThemePlatform) {
    const current = ++revision.current;
    if (await preference(next, false) !== next) throw new Error("Preference not saved");
    if (current === revision.current) setPlatform(next);
  }

  function learn(next: ThemePlatform) {
    if (!userId || platform) return;
    const current = ++revision.current;
    void preference(mobilePlatform(isAndroidPlayApp, navigator.userAgent) ?? next).catch(() => null).then(result => {
      if (current === revision.current) setPlatform(result);
    });
  }

  return <PlatformContext.Provider value={{ platform, save, learn }}>{children}</PlatformContext.Provider>;
}

export function PlatformSetting() {
  const { platform: stored, save: persist } = useContext(PlatformContext);
  const [choice, setChoice] = useState<ThemePlatform | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  async function save(next: ThemePlatform) {
    setChoice(next);
    setSaving(true);
    setFailed(false);
    try {
      await persist(next);
    } catch {
      setFailed(true);
    } finally {
      setChoice(null);
      setSaving(false);
    }
  }
  return <div className="col-span-2 border-t border-[var(--tt-line)] pt-3">
    <dt className="text-sm font-bold">기본 테마 기기</dt>
    <dd>
      <div className="my-2 flex rounded-xl bg-[var(--tt-surface-quiet)] p-1">
        {(["android", "ios"] as const).map(os => <button key={os} type="button" disabled={saving || stored === undefined}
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
