import { trackAnalyticsEvent } from "./ga4";
import type { AiFailureKind } from "@/lib/theme/engineResult/failureKind";
export type AiEntry = "template_prompt" | "edit_panel";
const appliedJobs = new Set<string>();
export function trackAiGenerationStarted(params: { entry: AiEntry; platform: string; has_references: boolean; reference_count: number }) {
  if (!Number.isInteger(params.reference_count) || params.reference_count < 0) return;
  trackAnalyticsEvent("ai_generation_started", params);
}
export function createFirstPreviewReporter(input: { entry: AiEntry; platform: string; startedAt: number }) {
  let reported = false;
  return { report(outcome: "ready" | "failed" | "cancelled", failure_kind?: AiFailureKind) {
    if (reported) return;
    reported = true;
    const elapsed = Date.now() - input.startedAt;
    if (!Number.isFinite(elapsed) || elapsed < 0 || elapsed > 3_600_000) return;
    trackAnalyticsEvent("ai_first_preview_ready", { entry: input.entry, platform: input.platform, ttfp_ms: Math.round(elapsed), outcome, ...(failure_kind ? { failure_kind } : {}) });
  } };
}
export function trackAiResultAppliedOnce(jobId: string, params: { platform: string; applied_revision: number; has_bubble_fallback: boolean; ready_to_apply_ms?: number }) {
  if (!jobId || appliedJobs.has(jobId) || !Number.isInteger(params.applied_revision) || params.applied_revision < 0) return;
  appliedJobs.add(jobId);
  trackAnalyticsEvent("ai_result_applied", params);
}
export function trackAiExportStarted(params: { platform: string; export_mode: string; applied_revision: number }) {
  if (Number.isInteger(params.applied_revision) && params.applied_revision >= 0) trackAnalyticsEvent("ai_export_started", params);
}
