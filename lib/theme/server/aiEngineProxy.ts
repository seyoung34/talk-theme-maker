import { NextResponse } from "next/server";
import { getCurrentAdmin } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { hasSupabaseBrowserConfig } from "@/lib/supabase/config";
import { requestEnvironment } from "@/lib/cloudflare/workerRequestEnvironment";
import { getImpersonatedIdToken, invalidateImpersonatedIdToken, readGcpOidcConfig } from "@/lib/theme/export/buildJobClient";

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
 * - 프로덕션에서는 빌드 플래그(`NEXT_PUBLIC_AI_SETTINGS_ENABLED=1`)와 로그인 세션이 필요하다. 관리자 권한은 필요 없다.
 * - 비프로덕션에서는 로그인 세션 또는 개발 미리보기 플래그(`NEXT_PUBLIC_DEV_ADMIN_PREVIEW=1` / `ADMIN_QA_BYPASS=1`)를 허용한다.
 * - 검토(review) 경로처럼 `adminOnly`를 지정한 호출은 로그인 사용자 중 admin_profiles 관리자만 통과한다.
 * - 사용자별 허용 여부·한도는 DB `generation_limits`(enabled/allowlist 등)가 예약 단계에서 계속 적용한다.
 */
export async function requireAiPilotAccess(options: { adminOnly?: boolean } = {}): Promise<AiPilotAccess> {
  const gate = checkAiPilotGate();
  if (gate) return gate;

  const admin = await getCurrentAdmin();
  if (!admin.configured) return authNotConfigured();
  if (!admin.user) return loginRequired();
  if (options.adminOnly && !admin.profile) {
    return {
      ok: false,
      response: NextResponse.json({ error: "관리자 권한이 필요합니다." }, { status: 403 }),
    };
  }
  return { ok: true, ownerRef: admin.user.id };
}

/**
 * 파일처럼 요청이 몰리는 소유자 전용 조회용. `getClaims()` 한 번으로 세션을 확인하고
 * `getUser()`·`admin_profiles`는 조회하지 않는다. 호출자는 반드시 `ownerRef`로 소유권을 확인해야 하며,
 * 관리자 권한이 필요한 경로에는 쓰지 않는다.
 */
export async function requireAiPilotSession(): Promise<AiPilotAccess> {
  const gate = checkAiPilotGate();
  if (gate) return gate;
  if (!hasSupabaseBrowserConfig()) return authNotConfigured();

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (error || !userId) return loginRequired();
  return { ok: true, ownerRef: userId };
}

function checkAiPilotGate(): AiPilotAccess | null {
  if (process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_AI_SETTINGS_ENABLED?.trim() !== "1") {
    return {
      ok: false,
      response: NextResponse.json({ error: "AI 파일럿 기능이 비활성화되어 있습니다." }, { status: 403 }),
    };
  }
  return isDevPreviewBypassEnabled() ? { ok: true, ownerRef: "dev-preview" } : null;
}

function authNotConfigured(): AiPilotAccess {
  return { ok: false, response: NextResponse.json({ error: "인증 설정이 구성되지 않았습니다." }, { status: 503 }) };
}

function loginRequired(): AiPilotAccess {
  return { ok: false, response: NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 }) };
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

export async function getEngineHeaders(ownerRef: string): Promise<Record<string, string>> {
  const env = requestEnvironment();
  const { baseUrl, token } = getEngineConfig();
  const headers: Record<string, string> = {
    "X-Owner-Ref": ownerRef,
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const serviceAccount = env.ENGINE_INVOKER_SA_EMAIL?.trim();
  if (!serviceAccount) {
    if (process.env.NODE_ENV === "production") throw new EngineAuthError(503, "ENGINE_AUTH_NOT_CONFIGURED");
    return headers;
  }
  try {
    const audience = env.ENGINE_OIDC_AUDIENCE?.trim() || new URL(baseUrl!).origin;
    headers["X-Serverless-Authorization"] = `Bearer ${await getImpersonatedIdToken(serviceAccount, readGcpOidcConfig(), audience)}`;
  } catch {
    throw new EngineAuthError(502, "ENGINE_AUTH_FAILED");
  }
  return headers;
}

class EngineAuthError extends Error {
  constructor(readonly status: number, readonly code: string) { super("Engine authentication unavailable"); }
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
  let timedOut = false;
  const abort = () => controller.abort();
  const cleanup = () => { clearTimeout(timer); init.signal?.removeEventListener("abort", abort); };
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, 30_000);
  if (init.signal?.aborted) abort();
  else init.signal?.addEventListener("abort", abort, { once: true });
  try {
    const response = await fetch(input, { ...init, signal: controller.signal });
    if (response.status === 401 || response.status === 403) {
      const authorization = new Headers(init.headers).get("X-Serverless-Authorization");
      if (authorization?.startsWith("Bearer ")) invalidateImpersonatedIdToken(authorization.slice(7));
    }
    if (!response.body) { cleanup(); return response; }
    const reader = response.body.getReader();
    const stream = new ReadableStream<Uint8Array>({
      async pull(target) {
        let onAbort: (() => void) | undefined;
        try {
          const aborted = new Promise<never>((_, reject) => {
            onAbort = () => reject(timedOut ? new EngineTimeoutError() : new Error("Request aborted"));
            if (controller.signal.aborted) onAbort();
            else controller.signal.addEventListener("abort", onAbort, { once: true });
          });
          const result = await Promise.race([reader.read(), aborted]);
          if (result.done) { cleanup(); target.close(); }
          else target.enqueue(result.value);
        } catch (error) {
          cleanup();
          void reader.cancel().catch(() => {});
          target.error(timedOut ? new EngineTimeoutError() : error);
        } finally {
          if (onAbort) controller.signal.removeEventListener("abort", onAbort);
        }
      },
      async cancel(reason) { cleanup(); controller.abort(); await reader.cancel(reason); },
    });
    return new Response(stream, { status: response.status, statusText: response.statusText, headers: response.headers });
  } catch (error) {
    cleanup();
    if (timedOut) throw new EngineTimeoutError();
    throw error;
  }
}

export async function readEngineJson(response: Response): Promise<unknown> {
  if (!response.body) return {};
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let data = "";
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    data += decoder.decode(chunk.value, { stream: true });
  }
  return JSON.parse(data + decoder.decode());
}

/** Reads the machine-readable errorCode from a small engine error body; null when absent or unreadable. */
export async function readEngineErrorCode(response: Response): Promise<string | null> {
  try {
    const text = (await response.clone().text()).slice(0, 4096);
    const code = (JSON.parse(text) as { errorCode?: unknown } | null)?.errorCode;
    return typeof code === "string" ? code : null;
  } catch {
    return null;
  }
}

/** Reads the machine-readable `reason` for logs. Only a short snake_case word passes, so request text can never reach a log. */
export async function readEngineErrorReason(response: Response): Promise<string | null> {
  try {
    const reason = (JSON.parse((await response.clone().text()).slice(0, 65536)) as { reason?: unknown } | null)?.reason;
    return typeof reason === "string" && /^[a-z_]{1,60}$/.test(reason) ? reason : null;
  } catch {
    return null;
  }
}

export const AI_INTAKE_PAUSED_CODE = "AI_INTAKE_PAUSED";

export function engineStatus(status: number): number {
  return status === 401 || status === 403 ? 502 : status;
}

export function safeEngineFile(response: Response, options: { cacheControl?: string } = {}): Response {
  const maxBytes = 32 * 1024 * 1024;
  const length = Number(response.headers.get("content-length"));
  if (length > maxBytes) {
    void response.body?.cancel();
    return NextResponse.json({ error: "결과 파일이 너무 큽니다." }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
  const type = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const safe = ["image/png", "image/jpeg", "image/webp", "application/json"].includes(type);
  let total = 0;
  const stream = response.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      total += chunk.byteLength;
      if (total > maxBytes) throw new Error("File size limit exceeded");
      controller.enqueue(chunk);
    },
  })) ?? null;
  const headers = new Headers({ "Content-Type": safe ? type : "application/octet-stream", "Cache-Control": options.cacheControl ?? "private, no-store", "X-Content-Type-Options": "nosniff" });
  if (!safe) headers.set("Content-Disposition", "attachment");
  // 브라우저 캐시를 허용할 때는 로그아웃·계정 전환 뒤에 이전 세션의 응답을 재사용하지 않게 한다.
  if (options.cacheControl) headers.set("Vary", "Cookie");
  return new Response(stream, { status: 200, headers });
}

class EngineTimeoutError extends Error {}

export function engineFetchError(error: unknown): NextResponse {
  if (error instanceof EngineAuthError) {
    return NextResponse.json({ error: "엔진 인증을 사용할 수 없습니다.", code: error.code }, { status: error.status, headers: { "Cache-Control": "no-store" } });
  }
  const timeout = error instanceof EngineTimeoutError;
  return NextResponse.json(
    { error: timeout ? "엔진 서버 응답 시간이 초과되었습니다." : "엔진 서버에 연결하지 못했습니다." },
    { status: timeout ? 504 : 502, headers: { "Cache-Control": "no-store" } },
  );
}
