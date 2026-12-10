import { isEngineStyleTemplateId } from "@/lib/theme/engineResult/styleTemplates";
import type { ThemePlatform } from "@/lib/theme/types";

export const aiStartHandoffKey = "kakaotalk-theme-maker:ai-start:v1";
export const aiActiveJobStorageKey = "kakaotalk-theme-maker:ai-active-job:v1";

export type AiStartHandoff = {
  v: 1;
  jobId: string;
  concept: string;
  platform: ThemePlatform;
  quality?: number;
  styleTemplateId?: string;
  createdAt: number;
  nonce: string;
};

function createNonce(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function writeAiStartHandoff(
  value: Omit<AiStartHandoff, "v" | "nonce" | "createdAt">,
  now = Date.now(),
): void {
  if (typeof window === "undefined") return;
  try {
    const payload: AiStartHandoff = {
      v: 1,
      jobId: value.jobId,
      concept: value.concept,
      platform: value.platform,
      quality: value.quality,
      styleTemplateId: value.styleTemplateId,
      createdAt: now,
      nonce: createNonce(),
    };
    window.sessionStorage.setItem(aiStartHandoffKey, JSON.stringify(payload));
  } catch {
    // sessionStorage가 차단된 환경에서도 편집기 이동은 계속 진행한다.
  }
}

export function takeAiStartHandoff(now = Date.now(), ttlMs = 30 * 60_000): AiStartHandoff | null {
  if (typeof window === "undefined") return null;
  let raw: string | null = null;
  try {
    raw = window.sessionStorage.getItem(aiStartHandoffKey);
    if (raw !== null) {
      window.sessionStorage.removeItem(aiStartHandoffKey);
    }
  } catch {
    return null;
  }
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<AiStartHandoff> | null;
    if (!parsed || typeof parsed !== "object") return null;
    if (parsed.v !== 1) return null;
    if (typeof parsed.jobId !== "string" || !parsed.jobId.trim()) return null;
    if (typeof parsed.concept !== "string") return null;
    if (parsed.platform !== "android" && parsed.platform !== "ios") return null;
    if (typeof parsed.createdAt !== "number" || !Number.isFinite(parsed.createdAt)) return null;
    if (typeof parsed.nonce !== "string" || !parsed.nonce) return null;
    if (now - parsed.createdAt > ttlMs || parsed.createdAt - now > 60_000) return null;

    return {
      v: 1,
      jobId: parsed.jobId,
      concept: parsed.concept,
      platform: parsed.platform,
      quality: [1, 2, 3, 4].includes(parsed.quality ?? 0) ? parsed.quality : undefined,
      styleTemplateId: isEngineStyleTemplateId(parsed.styleTemplateId) ? parsed.styleTemplateId : undefined,
      createdAt: parsed.createdAt,
      nonce: parsed.nonce,
    };
  } catch {
    return null;
  }
}
