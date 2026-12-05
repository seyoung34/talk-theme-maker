import { NextResponse } from "next/server";
import { getCurrentAdmin } from "@/lib/supabase/auth";

export type AiPilotAccess =
  | { ok: true; ownerRef: string }
  | { ok: false; response: NextResponse };

const SAFE_JOB_ID = /^[A-Za-z0-9._-]{1,100}$/;

function isDevPreviewBypassEnabled(): boolean {
  return (
    process.env.NODE_ENV !== "production" &&
    (process.env.NEXT_PUBLIC_DEV_ADMIN_PREVIEW?.trim() === "1" || process.env.ADMIN_QA_BYPASS?.trim() === "1")
  );
}

/**
 * AI 파일럿 기능의 서버 측 접근 제어.
 * - 프로덕션에서는 빌드 플래그(`NEXT_PUBLIC_AI_SETTINGS_ENABLED=1`)와 관리자 세션이 모두 필요하다.
 * - 비프로덕션에서는 관리자 세션 또는 개발 미리보기 플래그(`NEXT_PUBLIC_DEV_ADMIN_PREVIEW=1` / `ADMIN_QA_BYPASS=1`)를 허용한다.
 */
export async function requireAiPilotAccess(): Promise<AiPilotAccess> {
  if (process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_AI_SETTINGS_ENABLED?.trim() !== "1") {
    return {
      ok: false,
      response: NextResponse.json({ error: "AI 파일럿 기능이 비활성화되어 있습니다." }, { status: 403 }),
    };
  }

  if (isDevPreviewBypassEnabled()) {
    return { ok: true, ownerRef: "dev-preview" };
  }

  const admin = await getCurrentAdmin();
  if (!admin.configured) {
    return {
      ok: false,
      response: NextResponse.json({ error: "인증 설정이 구성되지 않았습니다." }, { status: 503 }),
    };
  }
  if (!admin.user) {
    return {
      ok: false,
      response: NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 }),
    };
  }
  if (!admin.profile) {
    return {
      ok: false,
      response: NextResponse.json({ error: "관리자 권한이 필요합니다." }, { status: 403 }),
    };
  }
  return { ok: true, ownerRef: admin.user.id };
}

export function getEngineConfig(): { baseUrl: string | null; host: string | null; token: string | null } {
  const rawUrl = process.env.TALKTHEME_ENGINE_URL?.trim() ?? "";
  const token = process.env.ENGINE_API_TOKEN?.trim() || null;
  if (!rawUrl) {
    return { baseUrl: null, host: null, token };
  }
  try {
    const parsed = new URL(rawUrl);
    const normalized = rawUrl.replace(/\/+$/, "");
    return { baseUrl: normalized, host: parsed.host, token };
  } catch {
    return { baseUrl: null, host: null, token };
  }
}

export function buildEngineHeaders(ownerRef: string, token: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "X-Owner-Ref": ownerRef,
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export function engineNotConfiguredResponse(): NextResponse {
  return NextResponse.json(
    {
      error: "엔진 서버(TALKTHEME_ENGINE_URL)가 설정되지 않았습니다.",
      code: "ENGINE_NOT_CONFIGURED",
    },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}

export function isValidJobId(id: string): boolean {
  return SAFE_JOB_ID.test(id) && !id.includes("..");
}

export function sanitizeFileSegments(segments: string[]): string[] | null {
  if (segments.length === 0) return null;
  const decoded: string[] = [];
  for (const segment of segments) {
    let value: string;
    try {
      value = decodeURIComponent(segment);
    } catch {
      return null;
    }
    if (!value || value === "." || value === ".." || value.includes("/") || value.includes("\\")) {
      return null;
    }
    decoded.push(value);
  }
  return decoded;
}

export async function fetchEngine(input: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) throw new EngineTimeoutError();
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

class EngineTimeoutError extends Error {}

export function engineFetchError(error: unknown): NextResponse {
  const timeout = error instanceof EngineTimeoutError;
  return NextResponse.json(
    { error: timeout ? "엔진 서버 응답 시간이 초과되었습니다." : "엔진 서버에 연결하지 못했습니다." },
    { status: timeout ? 504 : 502, headers: { "Cache-Control": "no-store" } },
  );
}
