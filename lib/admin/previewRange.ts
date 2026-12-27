export const maxBytes = 64 * 1024 * 1024;

export function byteRange(header: string, total = maxBytes) {
  const m = /^bytes=(\d*)-(\d+)$/.exec(header);
  if (!m || total <= 0 || total > maxBytes) return;
  const n = Number(m[2]);
  if (!m[1]) {
    if (n > 0 && n <= maxBytes) return { start: Math.max(0, total - n), end: total - 1 };
    return;
  }
  const start = Number(m[1]);
  if (start < total && start <= n && n < maxBytes) return { start, end: Math.min(n, total - 1) };
}

export function partialInfo(headers: Headers, range: string) {
  const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(headers.get("content-range") ?? "");
  if (!m) return;
  const total = Number(m[3]);
  const expected = byteRange(range, total);
  if (!expected || expected.start !== Number(m[1]) || expected.end !== Number(m[2])) return;
  const length = expected.end - expected.start + 1;
  if (headers.has("content-length") && Number(headers.get("content-length")) !== length) return;
  return { ...expected, total, length };
}
