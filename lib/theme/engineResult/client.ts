import { openAiAssetCache } from "./assetCache";
import fixtureManifestJson from "@/lib/theme/engineResult/fixtures/fake-provider-result.json";
import {
  listBubbleMaterialPaths,
  listResultAssetPaths,
  listSlotAssetPaths,
  parseEngineResultManifest,
  readManifestChanges,
  type EngineResultManifest,
  type EngineResultAsset,
} from "@/lib/theme/engineResult/manifest";

export type EngineJobStep = {
  name: string;
  status: string;
};

export const editableKinds = ["character", "partner", "background", "tab-icons", "profile", "lock-screen"] as const;
export type EditableKind = (typeof editableKinds)[number];
export type UnsupportedTarget = "tab-icon" | "profile-icon" | "lock-screen" | "main-background" | "bubble" | "size";
import { readRevisionTargets, type RevisionTarget } from "./revisionBilling";

export type EngineRevisionState = "queued" | "running" | "succeeded" | "partial" | "failed";
export type EngineRevisionSummary = {
  perTarget?: RevisionTarget[]; id: string; state: EngineRevisionState; targets: EditableKind[]; preserved: EditableKind[];
  instruction?: string; createdAt: string; endedAt?: string; imageCalls: number;
  failures: { kind: EditableKind; whatKo: string }[]; noticesKo: string[];
  baseManifestRevision: number; resultManifestRevision?: number; links?: { manifest: string };
};
export type EngineRevisionResponse =
  | { status: "ready"; targets: EditableKind[]; preserved: EditableKind[]; wording: Partial<Record<EditableKind, string>> }
  | { status: "confirm"; reason: string; options: EditableKind[]; suggested: EditableKind[]; preserved: EditableKind[]; unsupported: UnsupportedTarget[]; wording: Partial<Record<EditableKind, string>> }
  | { status: "unsupported"; unsupported: UnsupportedTarget[] }
  | { status: "nothing"; preserved: EditableKind[] }
  | { status: "busy"; kinds: EditableKind[] }
  | { status: "queued"; chargedCredits?: number; targets: EditableKind[]; preserved: EditableKind[]; notQueued?: EditableKind[]; revision: EngineRevisionSummary };

export async function requestAiRevision(jobId: string, body: {
  baseManifestRevision?: number; instruction?: string; selectedKind?: EditableKind; confirmedKinds?: EditableKind[]; dryRun?: boolean; idempotencyKey?: string;
}): Promise<{ httpStatus: number; response: EngineRevisionResponse }> {
  const res = await fetch(`/api/ai/jobs/${encodeURIComponent(jobId)}/revisions`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  if (res.status !== 200 && res.status !== 202) throw await readErrorPayload(res, "수정 요청을 보내지 못했습니다.");
  const raw = await res.json().catch(() => null);
  if (!raw || !["ready", "confirm", "unsupported", "nothing", "busy", "queued"].includes(raw.status)) {
    throw new AiEngineClientError("수정 응답 형식이 올바르지 않습니다.", 502);
  }
  if (raw.status === "queued" && raw.revision) raw.revision.perTarget = readRevisionTargets(raw.revision.perTarget);
  return { httpStatus: res.status, response: raw as EngineRevisionResponse };
}

export type EngineJobIssue = {
  image: string;
  kind: string;
  whatKo: string;
};

export type EngineProgressReady = {
  group: "background" | "character" | "partner" | "kit";
  role?: string;
  slotIds: string[];
  assetPath: string;
  assetId: string;
  sha256: string;
  bytes: number;
  width: number;
  height: number;
};

/** Partial result of a running job (`?progress=1`). Mirrors the engine's `EngineProgress` contract; the manifest stays the source of truth. */
export type EngineProgress = {
  seq: number;
  planReady: boolean;
  aiBackground?: "pending" | "ready" | "failed";
  plan?: EngineResultManifest["plan"];
  ready: EngineProgressReady[];
  bubbles?: {
    characterPath?: string;
    /** null: the job has no partner (settled). Absent: not settled yet. */
    partnerPath?: string | null;
    compose?: unknown;
    final: boolean;
  };
};

export type EngineJobStatus = {
  brief?: { styleTemplateId?: string };
  snapshotReady?: boolean;
  errorCode?: string;
  progress?: EngineProgress;
  revisions?: EngineRevisionSummary[];
  activeRevisionId?: string;
  id: string;
  status: string;
  done: boolean;
  steps: EngineJobStep[];
  imageCalls?: number;
  issues: EngineJobIssue[];
  usage?: {
    images: number;
    costUsd: number;
    unpricedCalls: number;
  };
};

export type AiEngineConfig = {
  canRevise?: boolean;
  engineConfigured: boolean;
  engineHost: string | null;
  billing?: { generateCost: number; revisionCost: number; freeRevisionsPerJob: number; freeRevisionsRemaining: number | null; credits: number } | null;
};

export type AiBubbleStructureOption = "auto" | "separated" | "integrated";

export type CreateAiJobInput = {
  platform?: "ios" | "android";
  styleTemplateId?: string;
  concept: string;
  quality?: number;
  bubbleStructure?: AiBubbleStructureOption;
  references?: readonly File[];
  idempotencyKey?: string;
};

export type AiPipelinePhaseId = "plan" | "character" | "kit" | "compose";

export const AI_PIPELINE_PHASES: ReadonlyArray<{ id: AiPipelinePhaseId; label: string }> = [
  { id: "plan", label: "계획" },
  { id: "character", label: "캐릭터" },
  { id: "kit", label: "키트" },
  { id: "compose", label: "합성" },
];

export class AiEngineClientError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status = 500, code?: string) {
    super(message);
    this.name = "AiEngineClientError";
    this.status = status;
    this.code = code;
  }
}

export function mapStepNameToPhase(stepName: string): AiPipelinePhaseId {
  if (stepName === "planning" || stepName === "plan") return "plan";
  if (/^(?:mascot|character|partner|integrated)(?:-\d+)?$/.test(stepName)) return "character";
  if (/^(?:kit|background)(?:-\d+)?$/.test(stepName)) return "kit";
  if (stepName.includes("compose") || stepName.includes("composition") || stepName.includes("bubble")) {
    return "compose";
  }
  return "kit";
}

export function mapStepNameToKoreanLabel(stepName: string): string {
  if (stepName === "planning" || stepName === "plan") return "계획";
  if (stepName === "background") return "배경";
  if (stepName === "pipeline") return "작업 진행";
  if (stepName.includes("compose") || stepName.includes("composition")) return "합성";
  const mascot = /^mascot-(\d+)$/.exec(stepName);
  if (mascot) return `캐릭터 v${mascot[1]}`;
  const partner = /^partner-(\d+)$/.exec(stepName);
  if (partner) return `상대 캐릭터 v${partner[1]}`;
  const integrated = /^integrated-(\d+)$/.exec(stepName);
  if (integrated) return `통합 말풍선 v${integrated[1]}`;
  const kit = /^kit-(\d+)$/.exec(stepName);
  if (kit) return `키트 v${kit[1]}`;
  return "이미지 작업";
}

export function summarizeJobProgress(job: EngineJobStatus): { phase: AiPipelinePhaseId; text: string } {
  if (job.status === "failed") {
    return { phase: "plan", text: "생성 실패" };
  }
  if (job.done && ["awaiting-approval", "approved", "succeeded"].includes(job.status)) {
    return { phase: "compose", text: "생성 완료 · 결과 불러오는 중" };
  }
  const runningStep = [...job.steps].reverse().find((step) => step.status === "running");
  if (runningStep) {
    const phase = mapStepNameToPhase(runningStep.name);
    const label = mapStepNameToKoreanLabel(runningStep.name);
    return { phase, text: `${label} 진행 중` };
  }
  if (job.status === "created") {
    return { phase: "plan", text: "생성 대기 중" };
  }
  return { phase: "plan", text: job.status === "running" ? "다음 작업을 준비하고 있어요" : "다음 단계 준비 중" };
}

async function readErrorPayload(response: Response, fallback: string): Promise<AiEngineClientError> {
  const payload = (await response.json().catch(() => ({}))) as { error?: unknown; code?: unknown };
  const message = typeof payload.error === "string" && payload.error ? payload.error : fallback;
  const code = typeof payload.code === "string" ? payload.code : undefined;
  return new AiEngineClientError(message, response.status, code);
}

export async function fetchAiEngineConfig(jobId?: string): Promise<AiEngineConfig> {
  const response = await fetch(`/api/ai/config${jobId ? `?jobId=${encodeURIComponent(jobId)}` : ""}`, { cache: "no-store" });
  if (!response.ok) {
    throw await readErrorPayload(response, "엔진 설정 상태를 확인하지 못했습니다.");
  }
  return (await response.json()) as AiEngineConfig;
}

export async function fetchAiConsent(): Promise<{ consented: boolean; version: string }> {
  const response = await fetch("/api/ai/consent", { cache: "no-store" });
  if (!response.ok) throw await readErrorPayload(response, "동의 상태를 확인하지 못했습니다.");
  const payload = (await response.json()) as { consented?: unknown; version?: unknown };
  return { consented: payload.consented === true, version: typeof payload.version === "string" ? payload.version : "" };
}

export async function saveAiConsent(version: string): Promise<void> {
  const response = await fetch("/api/ai/consent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ transfer: true, version }),
  });
  if (!response.ok) throw await readErrorPayload(response, "동의를 저장하지 못했습니다.");
}

export async function createAiJob(input: CreateAiJobInput): Promise<{ jobId: string; created: boolean }> {
  const body = new FormData();
  body.set("concept", input.concept);
  if (input.platform) body.set("platform", input.platform);
  if (input.styleTemplateId) body.set("styleTemplateId", input.styleTemplateId);
  if (input.quality !== undefined) body.set("quality", String(input.quality));
  if (input.bubbleStructure && input.bubbleStructure !== "auto") {
    body.set("bubbleStructure", input.bubbleStructure);
  }
  if (input.idempotencyKey) {
    body.set("idempotencyKey", input.idempotencyKey);
  }
  for (const file of input.references ?? []) {
    body.append("references", file);
  }

  const response = await fetch("/api/ai/jobs", {
    method: "POST",
    body,
  });
  if (!response.ok) {
    throw await readErrorPayload(response, "AI 테마 생성 요청에 실패했습니다.");
  }
  const payload = (await response.json()) as { jobId?: unknown; created?: unknown };
  if (typeof payload.jobId !== "string" || !payload.jobId) {
    throw new AiEngineClientError("엔진 응답에 작업 ID가 없습니다.", 502);
  }
  return { jobId: payload.jobId, created: Boolean(payload.created) };
}

export async function getAiJobStatus(jobId: string, options?: { progress?: boolean; signal?: AbortSignal }): Promise<EngineJobStatus> {
  const response = await fetch(`/api/ai/jobs/${encodeURIComponent(jobId)}${options?.progress ? "?progress=1" : ""}`, {
    cache: "no-store",
    ...(options?.signal ? { signal: options.signal } : {}),
  });
  if (!response.ok) {
    throw await readErrorPayload(response, "작업 상태를 조회하지 못했습니다.");
  }
  const raw = await response.json();
  const job = { ...raw } as EngineJobStatus;
  if (Array.isArray(job.revisions)) job.revisions = job.revisions.map(r => ({ ...r, perTarget: readRevisionTargets(r.perTarget) }));
  if (typeof raw.snapshotReady !== "boolean") delete job.snapshotReady;
  if (typeof raw.errorCode !== "string") delete job.errorCode;
  if (job.progress && typeof job.progress === "object") {
    if (!["pending", "ready", "failed"].includes(job.progress.aiBackground ?? "")) delete job.progress.aiBackground;
  } else delete job.progress;
  return job;
}

/** `sha256` versions the URL so the browser's private cache never serves replaced content. */
const USER_JOBS_URL = "/api/ai/jobs";

function jobFileUrl(jobId: string, assetPath: string, sha256?: string, baseUrl = USER_JOBS_URL): string {
  const encodedPath = assetPath
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  const version = sha256 ? `?v=${encodeURIComponent(sha256)}` : "";
  return `${baseUrl}/${encodeURIComponent(jobId)}/files/${encodedPath}${version}`;
}

/** Without a content hash the URL cannot be versioned, so the HTTP cache is bypassed. */
function fetchJobFile(jobId: string, assetPath: string, sha256: string | undefined, signal?: AbortSignal, source?: { baseUrl?: string; cache?: boolean }) {
  return fetch(jobFileUrl(jobId, assetPath, sha256, source?.baseUrl), {
    ...(sha256 && source?.cache !== false ? {} : { cache: "no-store" as const }),
    ...(signal ? { signal } : {}),
  });
}

const FILE_CONCURRENCY = 4;

/** Signed capabilities stay transient; never expose their values in errors or project state. */
async function directAssetBlob(asset: EngineResultAsset | undefined, signal?: AbortSignal): Promise<Blob | undefined> {
  if (!asset?.signedUrl || !asset.signedUrlExpiresAt || Date.parse(asset.signedUrlExpiresAt) <= Date.now() + 15_000 || !Number.isFinite(Date.parse(asset.signedUrlExpiresAt))) return undefined;
  try {
    const url = new URL(asset.signedUrl);
    if (url.origin !== "https://storage.googleapis.com" || url.username || url.password) return undefined;
    const response = await fetch(url.href, { mode: "cors", credentials: "omit", redirect: "error", cache: "no-store", ...(signal ? { signal } : {}) });
    if (response.ok) return await response.blob();
    await response.body?.cancel();
  } catch { /* CORS, expiration and network errors all fall back without logging the URL. */ }
  signal?.throwIfAborted();
  return undefined;
}

function waitForRetry(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) { reject(signal.reason); return; }
    const onAbort = () => { clearTimeout(timer); reject(signal?.reason); };
    const timer = setTimeout(() => { signal?.removeEventListener("abort", onAbort); resolve(); }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Download the ready (final) files of a running job into `cache` (sha256 -> Blob).
 * Shas already cached are skipped; new shas are fetched once with bounded concurrency and transient retries.
 * Each fetched Blob is written to `cache` as soon as it arrives, so an abort keeps what was already received.
 * Returns the shas fetched by this call.
 */
export async function fetchReadyAssets(
  jobId: string,
  readyItems: readonly Pick<EngineProgressReady, "assetPath" | "sha256">[],
  cache: Map<string, Blob>,
  signal?: AbortSignal,
): Promise<string[]> {
  const pending = new Map<string, string>();
  for (const item of readyItems) if (!cache.has(item.sha256) && !pending.has(item.sha256)) pending.set(item.sha256, item.assetPath);
  const queue = [...pending.entries()];
  const assetCache = queue.length > 0 ? await openAiAssetCache() : undefined;
  const fetched: string[] = [];
  let next = 0;
  let stopped = false;
  async function worker() {
    while (!stopped && next < queue.length) {
      signal?.throwIfAborted();
      const [sha, assetPath] = queue[next++];
      const stored = await assetCache?.get(sha);
      signal?.throwIfAborted();
      if (stored) { cache.set(sha, stored); fetched.push(sha); continue; }
      for (let attempt = 0; ; attempt++) {
        try {
          const res = await fetchJobFile(jobId, assetPath, sha, signal);
          if (!res.ok) throw await readErrorPayload(res, `에셋 파일을 가져오지 못했습니다: ${assetPath}`);
          const blob = await res.blob();
          if (signal?.aborted) throw signal.reason;
          cache.set(sha, blob);
          fetched.push(sha);
          void assetCache?.put(sha, blob);
          break;
        } catch (error) {
          if (signal?.aborted) { stopped = true; throw signal.reason; }
          const transient = error instanceof AiEngineClientError ? [502, 503, 504].includes(error.status) : error instanceof TypeError;
          if (!transient || attempt >= 2) { stopped = true; throw error; }
          await waitForRetry(200 * 2 ** attempt, signal);
        }
      }
    }
  }
  const results = await Promise.allSettled(Array.from({ length: Math.min(FILE_CONCURRENCY, queue.length) }, () => worker()));
  const failure = results.find((result) => result.status === "rejected");
  if (failure?.status === "rejected") throw failure.reason;
  return fetched;
}

/** 파일 하나(같은 바이트를 쓰는 경로 묶음)가 준비될 때마다 알려 주는 값. */
export type AiJobFileArrival = { manifest: EngineResultManifest; paths: readonly string[]; blob: Blob };

/** 갤러리가 그리는 role. 먼저 받을 파일을 고르는 데만 쓴다. */
const GALLERY_ROLE_PATTERN = /^(bubble_|tab_icon_|passcode_indicator_)|^(chat_background|profile_image_1|theme_icon|main_background|passcode_background)$/;

/** 현재 플랫폼에서 갤러리에 바로 보이는 파일 → 그 플랫폼의 나머지 → 다른 플랫폼 순서. */
function downloadRanks(manifest: EngineResultManifest, platform: "ios" | "android") {
  const ranks = new Map<string, number>();
  for (const path of listSlotAssetPaths(manifest, platform)) ranks.set(path, 1);
  for (const slot of manifest.slots[platform]) if ("assetPath" in slot && GALLERY_ROLE_PATTERN.test(slot.role)) ranks.set(slot.assetPath, 0);
  for (const path of listBubbleMaterialPaths(manifest)) ranks.set(path, 0);
  for (const candidate of manifest.backgroundCandidates ?? []) if (candidate.status === "ready" && candidate.assetPath) ranks.set(candidate.assetPath, 0);
  return ranks;
}

export async function downloadAiJobResult(
  jobId: string,
  options?: {
    since?: number;
    reuse?: ReadonlyMap<string, Blob>;
    signal?: AbortSignal;
    onFile?: (arrival: AiJobFileArrival) => void;
    /** Background gallery previews must work on origins outside the bucket CORS policy. */
    proxyOnly?: boolean;
    /** 매니페스트·파일을 읽는 API 경로. 기본은 로그인한 본인의 작업 경로다. */
    baseUrl?: string;
    /** `false`면 받은 파일을 브라우저에 남기지 않는다(다른 사람의 결과를 볼 때). */
    cache?: boolean;
    priorityPlatform?: "ios" | "android";
    /** 매니페스트를 받은 뒤 파일을 받기 전에 기다린다. 거절되면 파일을 받지 않는다. */
    beforeFiles?: () => Promise<unknown>;
  },
): Promise<{ manifest: EngineResultManifest; files: Map<string, Blob>; changes: { since: number; slotIds: string[] } | null }> {
  const query = options?.since === undefined ? "" : `?since=${options.since}`;
  const manifestRes = await fetch(`${options?.baseUrl ?? USER_JOBS_URL}/${encodeURIComponent(jobId)}/manifest${query}`, { cache: "no-store", ...(options?.signal ? { signal: options.signal } : {}) });
  if (!manifestRes.ok) {
    throw await readErrorPayload(manifestRes, "결과 매니페스트를 가져오지 못했습니다.");
  }
  const rawManifest = (await manifestRes.json().catch(() => null)) as unknown;
  const parsed = parseEngineResultManifest(rawManifest);
  if (!parsed.ok) {
    throw new AiEngineClientError(`결과 매니페스트 형식이 올바르지 않습니다: ${parsed.issues[0] ?? ""}`, 502);
  }

  const assetPaths = listResultAssetPaths(parsed.manifest);

  const manifest = parsed.manifest;
  const files = new Map<string, Blob>();
  const assetByPath = new Map(manifest.assets.map((asset) => [asset.path, asset]));
  // Callbacks and returned manifests can become persisted editor state.
  manifest.assets = manifest.assets.map(asset => {
    const clean = { ...asset };
    delete clean.signedUrl;
    delete clean.signedUrlExpiresAt;
    return clean;
  });
  const groups = new Map<string, string[]>();
  for (const path of assetPaths) {
    const key = assetByPath.get(path)?.sha256 ?? `path:${path}`;
    const group = groups.get(key) ?? [];
    group.push(path);
    groups.set(key, group);
  }
  const paths = [...groups.entries()];
  if (options?.priorityPlatform) {
    const ranks = downloadRanks(manifest, options.priorityPlatform);
    const rankOf = (group: string[]) => Math.min(...group.map(path => ranks.get(path) ?? 2));
    paths.sort((a, b) => rankOf(a[1]) - rankOf(b[1]));
  }
  await options?.beforeFiles?.();
  options?.signal?.throwIfAborted();
  const assetCache = options?.cache === false ? undefined : await openAiAssetCache();
  const deliver = (group: string[], blob: Blob) => {
    group.forEach((path) => files.set(path, blob));
    // 화면 갱신 실패가 다운로드를 중단시키면 안 된다.
    try { options?.onFile?.({ manifest, paths: group, blob }); } catch (error) { console.error(error); }
  };
  let next = 0;
  let stopped = false;
  async function downloadNext() {
    while (!stopped && next < paths.length) {
      options?.signal?.throwIfAborted();
      const [sha, group] = paths[next++];
      const assetPath = group[0];
      const reused = options?.reuse?.get(sha);
      if (reused) { deliver(group, reused); continue; }
      const hash = assetByPath.get(assetPath)?.sha256;
      const stored = hash ? await assetCache?.get(hash) : undefined;
      options?.signal?.throwIfAborted();
      if (stored) { deliver(group, stored); continue; }
      for (let attempt = 0; ; attempt++) {
        try {
          let blob = attempt === 0 && !options?.proxyOnly ? await directAssetBlob(assetByPath.get(assetPath), options?.signal) : undefined;
          options?.signal?.throwIfAborted();
          if (!blob) {
            const fileRes = await fetchJobFile(jobId, assetPath, assetByPath.get(assetPath)?.sha256, options?.signal, options);
            if (!fileRes.ok) throw await readErrorPayload(fileRes, `에셋 파일을 가져오지 못했습니다: ${assetPath}`);
            blob = await fileRes.blob();
          }
          // 크기가 매니페스트와 다른 응답은 보관하지 않는다(깨진 응답이 계속 재사용되지 않게).
          if (hash && blob.size === assetByPath.get(assetPath)?.bytes) void assetCache?.put(hash, blob);
          deliver(group, blob);
          break;
        } catch (error) {
          if (options?.signal?.aborted) { stopped = true; throw options.signal.reason; }
          const transient = error instanceof AiEngineClientError
            ? [502, 503, 504].includes(error.status)
            : error instanceof TypeError;
          if (!transient || attempt >= 2) { stopped = true; throw error; }
          await new Promise<void>((resolve, reject) => {
            const signal = options?.signal;
            if (signal?.aborted) { reject(signal.reason); return; }
            const onAbort = () => { clearTimeout(timer); reject(signal?.reason); };
            const timer = setTimeout(() => { signal?.removeEventListener("abort", onAbort); resolve(); }, 200 * 2 ** attempt);
            signal?.addEventListener("abort", onAbort, { once: true });
          });
        }
      }
    }
  }
  const results = await Promise.allSettled(Array.from({ length: Math.min(4, paths.length) }, () => downloadNext()));
  const failure = results.find((result) => result.status === "rejected");
  if (failure?.status === "rejected") throw failure.reason;

  return { manifest: parsed.manifest, files, changes: readManifestChanges(rawManifest) };
}

export function loadFixtureEngineResult(): { manifest: EngineResultManifest; files: Map<string, Blob> } {
  const parsed = parseEngineResultManifest(structuredClone(fixtureManifestJson));
  if (!parsed.ok) {
    throw new AiEngineClientError(`내장 픽스처 매니페스트 오류: ${parsed.issues[0] ?? ""}`, 500);
  }
  const sizes = new Map(parsed.manifest.assets.map((asset) => [asset.path, asset.bytes]));
  const paths = new Set<string>([
    ...listSlotAssetPaths(parsed.manifest, "ios"),
    ...listSlotAssetPaths(parsed.manifest, "android"),
    ...listBubbleMaterialPaths(parsed.manifest),
  ]);
  const files = new Map<string, Blob>(
    [...paths].map((assetPath) => [
      assetPath,
      new Blob([new Uint8Array(sizes.get(assetPath) ?? 64)], { type: "image/png" }),
    ]),
  );
  return { manifest: parsed.manifest, files };
}
