import type { ThemePlatform } from "@/lib/theme/types";

const key = "kakaotalk-theme-maker:last-platform:v1";

export function readLastPlatform(): ThemePlatform {
  try {
    return localStorage.getItem(key) === "android" ? "android" : "ios";
  } catch {
    return "ios";
  }
}

export function saveLastPlatform(platform: ThemePlatform): void {
  try { localStorage.setItem(key, platform); } catch { /* Storage can be unavailable. */ }
}
