import type { AiHistoryDto } from "@/lib/theme/server/aiGenerationHistory";
import type { UserTemplateSummary } from "@/lib/theme/userTemplates";

export function mergePersonalAiHistory(current: AiHistoryDto[], incoming: AiHistoryDto[]) {
  const seen = new Set(current.map((item) => item.jobId));
  return [...current, ...incoming.filter((item) => {
    if (seen.has(item.jobId)) return false;
    seen.add(item.jobId);
    return true;
  })];
}

export function visiblePersonalAiHistory(items: AiHistoryDto[], templates: UserTemplateSummary[]) {
  const localIds = new Set(templates.map((item) => item.aiJobId).filter(Boolean));
  return items.filter((item) => item.concept?.trim() && item.titleKo?.trim() !== "이전 AI 테마" && item.engineJobId && item.cleanupState !== "deleted" && !localIds.has(item.engineJobId));
}
