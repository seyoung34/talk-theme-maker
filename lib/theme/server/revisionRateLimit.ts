// Best-effort per-isolate protection, bounded memory and injectable clock.
const windows = new Map<string, { start: number; count: number }>();
export function allowRevisionDryRun(user: string, now = Date.now()): boolean {
  for (const [key, value] of windows) if (now - value.start >= 60_000) windows.delete(key);
  const value = windows.get(user);
  if (value) return ++value.count <= 10;
  if (windows.size >= 10_000) { const oldest = windows.keys().next().value; if (oldest !== undefined) windows.delete(oldest); }
  windows.set(user, { start: now, count: 1 });
  return true;
}
