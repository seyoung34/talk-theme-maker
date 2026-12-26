import { aiActiveJobStorageKey } from "@/components/project/aiStartHandoff";

const ACTIVE_JOB_TTL_MS = 30 * 60_000;

type ActiveJobRecord = {
  jobId: string;
  concept: string;
  startedAt: number;
};

export function writeActiveJob(record: ActiveJobRecord): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(aiActiveJobStorageKey, JSON.stringify(record));
  } catch {
    // ignore storage errors
  }
}

export function clearActiveJob(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(aiActiveJobStorageKey);
  } catch {
    // ignore storage errors
  }
}

export function readActiveJob(now = Date.now()): ActiveJobRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(aiActiveJobStorageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveJobRecord> | null;
    if (
      !parsed ||
      typeof parsed.jobId !== "string" ||
      !parsed.jobId.trim() ||
      typeof parsed.concept !== "string" ||
      typeof parsed.startedAt !== "number" ||
      !Number.isFinite(parsed.startedAt) ||
      now - parsed.startedAt > ACTIVE_JOB_TTL_MS
    ) {
      window.sessionStorage.removeItem(aiActiveJobStorageKey);
      return null;
    }
    return { jobId: parsed.jobId, concept: parsed.concept, startedAt: parsed.startedAt };
  } catch {
    return null;
  }
}
