/** 서명 주소는 10분이면 만료된다. 그보다 한참 짧게 잡아, 미리 받아 둔 저장본으로 죽은 주소를 그리지 않는다. */
export const preloadTtlMs = 60_000;
const limit = 3;

/** 카드에서 미리 읽은 저장본을 모달이 이어받게 한다. 직전 몇 개만 들고 있고, 실패는 남기지 않는다. */
export function createRecordPreloader<T>() {
  const entries = new Map<string, { startedAt: number; value: Promise<T> }>();
  return {
    load(key: string, read: () => Promise<T>): Promise<T> {
      const cached = entries.get(key);
      if (cached && Date.now() - cached.startedAt < preloadTtlMs) return cached.value;
      const value = read();
      entries.delete(key);
      entries.set(key, { startedAt: Date.now(), value });
      while (entries.size > limit) entries.delete(entries.keys().next().value!);
      value.catch(() => { if (entries.get(key)?.value === value) entries.delete(key); });
      return value;
    },
  };
}
