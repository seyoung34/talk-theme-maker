import { downloadAiJobResult } from "./client";
import { assembleEngineResultForEditor } from "./applyToEditor";
import { captureBaseline, readAiThread, type AiProjectState } from "./aiProject";
import type { ThemePlatform } from "../types";
import type { ThemeTemplateId } from "../templates";

/** Builds panel state in isolation. Never receives or mutates the saved editor draft. */
export async function restoreTemplateAiProject(id: string, platform: ThemePlatform, templateId: ThemeTemplateId): Promise<AiProjectState | undefined> {
  try {
    const response = await fetch(`/api/ai/jobs/${encodeURIComponent(id)}/detail`, { cache: "no-store" });
    if (!response.ok) return;
    const detail = await response.json();
    if (detail.engineJobId !== id || detail.cleanupState === "deleted") return;
    const result = await downloadAiJobResult(id);
    const assembled = await assembleEngineResultForEditor(result.manifest, result.files, { activePlatform: platform, templateId });
    if (!assembled.ok || assembled.manifest.jobId !== id) return;
    const thread = readAiThread(detail.thread);
    return { schema: 1, jobId: id, appliedRevision: assembled.manifest.revision, appliedAt: new Date().toISOString(), baseline: captureBaseline(assembled.roleDraft), prompt: detail.concept, ...(thread.length ? { thread } : {}) };
  } catch { return; }
}
