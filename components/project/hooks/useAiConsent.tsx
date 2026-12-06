"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AiConsentDialog } from "@/components/project/AiConsentDialog";
import { fetchAiConsent, saveAiConsent } from "@/lib/theme/engineResult/client";

/**
 * AI 생성 직전에 계정 동의 여부를 확인한다. 미동의 사용자에게만 확인창을 띄우고,
 * `ensureConsent()`는 동의가 확인되거나 저장된 경우에만 true를 돌려준다.
 * 서버(`/api/ai/jobs`)가 최종 게이트이므로, 조회 자체가 실패하면 서버 판단에 맡긴다.
 */
export function useAiConsent(): { ensureConsent: () => Promise<boolean>; consentDialog: ReactNode } {
  const consentedRef = useRef(false);
  const resolverRef = useRef<((accepted: boolean) => void) | null>(null);
  const versionRef = useRef("");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const settle = useCallback((accepted: boolean) => {
    resolverRef.current?.(accepted);
    resolverRef.current = null;
    setOpen(false);
    setSaving(false);
    setError(null);
  }, []);

  useEffect(() => () => { resolverRef.current?.(false); resolverRef.current = null; }, []);

  const ensureConsent = useCallback(async () => {
    if (consentedRef.current) return true;
    try {
      const status = await fetchAiConsent();
      if (status.consented) {
        consentedRef.current = true;
        return true;
      }
      versionRef.current = status.version;
    } catch {
      return true;
    }
    resolverRef.current?.(false);
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
      setOpen(true);
    });
  }, []);

  const accept = useCallback(async () => {
    setSaving(true);
    setError(null);
    try {
      await saveAiConsent(versionRef.current);
      consentedRef.current = true;
      settle(true);
    } catch (cause) {
      setSaving(false);
      setError(cause instanceof Error ? cause.message : "동의를 저장하지 못했습니다.");
    }
  }, [settle]);

  const consentDialog = open ? <AiConsentDialog saving={saving} error={error} onAccept={() => void accept()} onCancel={() => settle(false)} /> : null;
  return { ensureConsent, consentDialog };
}
