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
  // 결과가 있는 완료 작업만 편집할 수 있다. 생성 중이거나 실패한 작업은 보여 줄 그림도 열 내용도 없다.
  return items.filter((item) => item.status === "settled" && item.concept?.trim() && item.titleKo?.trim() !== "이전 AI 테마" && item.engineJobId && item.cleanupState !== "deleted" && !localIds.has(item.engineJobId));
}

export function aiHistoryTitle(item: Pick<AiHistoryDto, "titleKo">) {
  return item.titleKo?.trim() || "AI 테마";
}
