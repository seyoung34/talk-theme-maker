import { watchAuthChange } from "@/components/project/templateStartHandoff";
import { downloadAiJobResult, type AiJobFileArrival } from "@/lib/theme/engineResult/client";
import type { ThemePlatform } from "@/lib/theme/types";

type AiJobDetail = { engineJobId: string; concept: string; titleKo?: string | null; thread?: unknown; cleanupState?: string | null };
type AiResumeResult = { detail: AiJobDetail; result: Awaited<ReturnType<typeof downloadAiJobResult>> };
type LoadOptions = { signal: AbortSignal; platform?: ThemePlatform; onFile?: (arrival: AiJobFileArrival) => void };

/** 저장된 AI 결과를 다시 여는 데 필요한 것을 받는다. 상세 확인과 매니페스트를 함께 시작하고, 파일은 상세 확인을 통과한 뒤에만 받는다. */
export async function loadAiResume(jobId: string, { signal, platform, onFile }: LoadOptions): Promise<AiResumeResult> {
  const gate = (async () => {
    const response = await fetch(`/api/ai/jobs/${encodeURIComponent(jobId)}/detail`, { cache: "no-store", signal });
    if (!response.ok) throw new Error("AI job detail unavailable");
    const detail = await response.json() as AiJobDetail;
    if (signal.aborted || detail.cleanupState === "deleted" || detail.engineJobId !== jobId) throw new Error("AI job is no longer available");
    return detail;
  })();
  const download = downloadAiJobResult(jobId, {
    signal,
    beforeFiles: () => gate,
    ...(onFile ? { onFile } : {}),
    ...(platform ? { priorityPlatform: platform } : {}),
  });
  download.catch(() => { /* 상세 확인이 먼저 실패하면 아래에서 그 오류를 던진다. */ });
  const detail = await gate;
  return { detail, result: await download };
}

/** 시작을 누르고 편집기가 가져가기까지의 최대 시간. 넘기면 편집기가 처음부터 다시 받는다. */
export const aiResumePreloadTtlMs = 30_000;

type Preload = {
  jobId: string;
  platform: ThemePlatform;
  loaded: Promise<AiResumeResult>;
  controller: AbortController;
  arrivals: AiJobFileArrival[];
  onFile?: (arrival: AiJobFileArrival) => void;
  release: () => void;
};

let current: Preload | null = null;

/**
 * 갤러리에서 시작을 누른 순간 편집기가 받을 것을 먼저 받는다. 이 탭의 메모리에 1건만 두고, 편집기가 한 번만 가져간다.
 * 로그아웃하거나 계정이 바뀌면 버린다. 실패해도 알리지 않는다 — 편집기가 처음부터 다시 받고 안내한다.
 */
export function preloadAiResume(jobId: string, platform: ThemePlatform): void {
  if (current?.jobId === jobId && current.platform === platform) return;
  discardAiResumePreload();
  const controller = new AbortController();
  const arrivals: AiJobFileArrival[] = [];
  const entry: Preload = {
    jobId, platform, controller, arrivals,
    loaded: loadAiResume(jobId, { signal: controller.signal, platform, onFile: (arrival) => { if (entry.onFile) entry.onFile(arrival); else arrivals.push(arrival); } }),
    release: () => { clearTimeout(timer); stopAuthWatch?.(); },
  };
  const timer = setTimeout(() => { if (current === entry) discardAiResumePreload(); }, aiResumePreloadTtlMs);
  const stopAuthWatch = watchAuthChange(() => { if (current === entry) discardAiResumePreload(); else controller.abort(); });
  current = entry;
  entry.loaded.catch(() => { if (current === entry) discardAiResumePreload(); });
}

/** 시작하지 않고 떠났거나 다른 것을 열기로 했다. 편집기가 이미 가져간 것은 건드리지 않는다. */
export function discardAiResumePreload(): void {
  const entry = current;
  if (!entry) return;
  current = null;
  entry.release();
  entry.controller.abort();
}

/** 먼저 받던 것이 있으면 이어받고, 없거나 실패하면 처음부터 받는다. */
export async function openAiResume(jobId: string, options: LoadOptions): Promise<AiResumeResult> {
  const { signal, platform, onFile } = options;
  const entry = current;
  if (!entry || entry.jobId !== jobId || (platform && entry.platform !== platform)) return loadAiResume(jobId, options);
  current = null;
  const abort = () => entry.controller.abort();
  signal.addEventListener("abort", abort, { once: true });
  if (signal.aborted) abort();
  entry.onFile = onFile;
  for (const arrival of entry.arrivals.splice(0)) onFile?.(arrival);
  try {
    return await entry.loaded;
  } catch (error) {
    if (signal.aborted) throw error;
    return loadAiResume(jobId, options);
  } finally {
    entry.release();
    signal.removeEventListener("abort", abort);
  }
}
