import { downloadAiJobResult, type AiJobFileArrival } from "./client";
import { assembleEngineResultForEditor } from "./applyToEditor";
import { captureBaseline, readAiThread, type AiProjectState } from "./aiProject";
import type { EngineResultManifest } from "./manifest";
import type { ThemePlatform } from "../types";
import type { ThemeTemplateId } from "../templates";
import { readAiOrigin, type AiOrigin } from "./aiOrigin";

/** 패널이 그대로 쓸 수 있게 받은 매니페스트와 파일도 함께 돌려준다(다시 내려받지 않는다). */
export type RestoredTemplateAi = { project: AiProjectState; manifest: EngineResultManifest; files: Map<string, Blob> };

/** Builds panel state in isolation. Never receives or mutates the saved editor draft. Throws when the job cannot be restored. */
export async function restoreTemplateAiProject(id: string, platform: ThemePlatform, templateId: ThemeTemplateId, options?: { signal?: AbortSignal; onFile?: (arrival: AiJobFileArrival) => void; aiOrigin?: AiOrigin }): Promise<RestoredTemplateAi> {
  const response = await fetch(`/api/ai/jobs/${encodeURIComponent(id)}/detail`, { cache: "no-store", ...(options?.signal ? { signal: options.signal } : {}) });
  if (!response.ok) throw new Error("AI job detail unavailable");
  const detail = await response.json();
  if (detail.engineJobId !== id || detail.cleanupState === "deleted") throw new Error("AI job is no longer available");
  const result = await downloadAiJobResult(id, { priorityPlatform: platform, signal: options?.signal, onFile: options?.onFile });
  const assembled = await assembleEngineResultForEditor(result.manifest, result.files, { activePlatform: platform, templateId });
  if (!assembled.ok || assembled.manifest.jobId !== id) throw new Error("AI result could not be assembled");
  const thread = readAiThread(detail.thread);
  const origin = readAiOrigin(options?.aiOrigin);
  const savedOrigin = origin?.jobId === id ? origin : undefined;
  return {
    project: { schema: 1, jobId: id, appliedRevision: savedOrigin?.appliedManifestRevision ?? assembled.manifest.revision, appliedAt: new Date().toISOString(), baseline: savedOrigin?.baseline ?? captureBaseline(assembled.roleDraft), ...(!savedOrigin ? { revisionDisabled: true } : {}), ...(savedOrigin?.acceptedBackgroundId !== undefined ? { applied: { background: savedOrigin.acceptedBackgroundId } } : {}), prompt: detail.concept, ...(thread.length ? { thread } : {}) },
    manifest: result.manifest,
    files: result.files,
  };
}
