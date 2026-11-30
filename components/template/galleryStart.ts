import type { ThemePlatform } from "@/lib/theme/types";

export function selectStartVariant<T>(variants: Partial<Record<ThemePlatform, T>>, platform: ThemePlatform, fallback: T, roleStart: boolean): T | undefined {
  return variants[platform] ?? (roleStart ? fallback : undefined);
}
