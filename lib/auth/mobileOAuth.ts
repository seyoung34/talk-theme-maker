import { getSafeReturnTarget } from "./redirectTarget";

export const mobileCookie = "__Host-tt-oauth";
export const mobileCookieOptions = {
  secure: true, httpOnly: true, sameSite: "lax", path: "/", maxAge: 600,
} as const;

export function mobileTarget(input: string | null) {
  const target = getSafeReturnTarget(input);
  try {
    const decoded = decodeURIComponent(target.split(/[?#]/)[0]);
    if (/[\s%\\]/.test(decoded) || decoded.startsWith("//")) return "/account";
    const path = new URL(decoded, "https://talktheme.shop").pathname;
    if (/^\/(?:\/|(?:credits|admin|api|auth|mobile|checkout|billing|payment|download)(?:\/|$))/i.test(path)) return "/account";
    return target;
  } catch {
    return "/account";
  }
}
