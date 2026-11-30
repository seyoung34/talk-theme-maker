import type { ThemePlatform } from "@/lib/theme/types";
import { saveLastPlatform } from "@/components/project/lastPlatform";

export function selectStartVariant<T>(variants: Partial<Record<ThemePlatform, T>>, platform: ThemePlatform, fallback: T, roleStart: boolean): T | undefined {
  return variants[platform] ?? (roleStart ? fallback : undefined);
}

/** Remember a normal start, but keep the preference when a missing variant forces a fallback. */
export function rememberSystemStartPlatform(preferred: ThemePlatform, started: ThemePlatform): void {
  if (preferred === started) saveLastPlatform(started);
}
