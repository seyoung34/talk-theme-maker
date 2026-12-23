const storageKey = "talktheme:recent-colors";
export const recentColorLimit = 6;

/** `#RRGGBB` 대문자 목록으로 정리한다. 형식이 다른 값과 중복은 버린다. */
export function uniqueRgbColors(values: readonly unknown[]): string[] {
  const colors = values.flatMap((value) => (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? [value.toUpperCase()] : []));
  return Array.from(new Set(colors));
}

export function readRecentColors(): string[] {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? "[]");
    return Array.isArray(stored) ? uniqueRgbColors(stored).slice(0, recentColorLimit) : [];
  } catch {
    return [];
  }
}

/** 확정된 색만 넘긴다. 드래그 중간값을 여기에 기록하지 않는다. */
export function addRecentColor(color: string) {
  const next = uniqueRgbColors([color, ...readRecentColors()]).slice(0, recentColorLimit);
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(next));
  } catch {
    // 저장 공간이 막힌 환경에서는 최근 색 없이 동작한다.
  }
}
