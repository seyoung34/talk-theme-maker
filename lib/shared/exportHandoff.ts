import { publicSiteOrigin } from "@/lib/seo/site";

const DEFAULT_FALLBACK_ORIGIN = "https://talktheme.shop";
const SAFE_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function normalizeExportJobId(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return SAFE_UUID_PATTERN.test(trimmed) ? trimmed : null;
}

/**
 * PC→폰 핸드오프용 안전한 상대 경로를 만든다.
 * 파일 직접 URL, 서명 토큰, 사용자 PII, 파일명 원문은 절대 포함하지 않는다.
 */
export function buildExportHandoffPath(exportJobId?: string | null): string {
  const safeId = normalizeExportJobId(exportJobId);
  if (safeId) {
    return `/account?highlight=${encodeURIComponent(safeId)}#exports`;
  }
  return "/account#exports";
}

function resolveHandoffOrigin(originOverride?: string): string {
  if (originOverride) {
    try {
      const parsed = new URL(originOverride);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.origin;
      }
    } catch {
      // Fall through to browser/configured origin
    }
  }
  if (typeof window !== "undefined") {
    try {
      const parsed = new URL(window.location.origin);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.origin;
      }
    } catch {
      // Fall through
    }
  }
  return publicSiteOrigin ?? DEFAULT_FALLBACK_ORIGIN;
}

/**
 * QR 코드에 담을 안전한 절대 URL.
 * 오직 origin + `/account`(+ 선택적 UUID `highlight`) + `#exports`만 포함한다.
 */
export function buildExportHandoffUrl(options?: {
  exportJobId?: string | null;
  origin?: string;
}): string {
  const origin = resolveHandoffOrigin(options?.origin);
  const path = buildExportHandoffPath(options?.exportJobId);
  return new URL(path, origin).toString();
}
