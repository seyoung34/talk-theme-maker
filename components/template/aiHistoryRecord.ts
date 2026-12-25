import { getUserTemplateCardThumbnailBlob } from "@/components/template/userTemplateCardThumbnail";
import type { AiHistoryDto } from "@/lib/theme/server/aiGenerationHistory";
import type { ThemePlatform } from "@/lib/theme/types";
import type { UserTemplateRecord } from "@/lib/theme/userTemplates";

/**
 * 서버 AI 이력을 내 템플릿과 같은 모양으로 조립한다. 카드 썸네일과 미리보기 모달이 내 템플릿의 렌더러를 그대로 쓰게 하려는 것이고,
 * 이 레코드는 저장하지 않는다. 에셋은 AI 에셋 캐시를 거치므로 편집기에서 다시 열 때 같은 파일을 또 받지 않는다.
 */
export async function loadAiHistoryRecord(item: AiHistoryDto, platform: ThemePlatform, signal?: AbortSignal): Promise<UserTemplateRecord> {
  if (!item.engineJobId) throw new Error("AI history item has no engine job");
  // 합성 코드는 무겁다. AI 이력을 볼 때만 받는다.
  const [{ downloadAiJobResult }, { assembleEngineResultForEditor }] = await Promise.all([
    import("@/lib/theme/engineResult/client"),
    import("@/lib/theme/engineResult/applyToEditor"),
  ]);
  const result = await downloadAiJobResult(item.engineJobId, { priorityPlatform: platform, ...(signal ? { signal } : {}) });
  signal?.throwIfAborted();
  const assembled = await assembleEngineResultForEditor(result.manifest, result.files, { activePlatform: platform, templateId: "basic" });
  if (!assembled.ok) throw new Error(`AI result could not be assembled: ${assembled.issues[0] ?? assembled.stage}`);
  const view = assembled.platformView;
  return {
    id: `ai-history:${item.engineJobId}`,
    aiJobId: item.engineJobId,
    name: item.titleKo?.trim() || "AI 테마",
    templateId: "basic",
    platform,
    createdAt: Date.parse(item.createdAt) || 0,
    updatedAt: Date.parse(item.updatedAt) || 0,
    colors: view.colors,
    uploads: view.uploads,
    candidateSelections: view.candidateSelections,
    bubbleEdits: { geometry: view.bubbleGeometry, markers: view.bubbleMarkers, insets: view.bubbleInsets, stretch: view.bubbleStretch, flipX: view.bubbleFlipX },
    bubbleBodyStyle: view.bubbleBodyStyle,
    bubbleDesigns: view.bubbleDesigns,
    bubbleDecorationSources: view.bubbleDecorationSources,
  };
}

const thumbnails = new Map<string, Blob>();
const thumbnailLimit = 32;

/** 합성 썸네일. 갤러리로 돌아올 때마다 결과를 다시 조립하지 않도록 구운 그림만 세션 동안 들고 있는다. */
export async function getAiHistoryThumbnail(item: AiHistoryDto, platform: ThemePlatform, signal: AbortSignal): Promise<Blob | null> {
  const key = `${item.engineJobId}|${item.latestRevision}|${item.updatedAt}|${platform}`;
  const cached = thumbnails.get(key);
  if (cached) return cached;
  const blob = await getUserTemplateCardThumbnailBlob(await loadAiHistoryRecord(item, platform, signal));
  if (!blob) return null;
  thumbnails.set(key, blob);
  if (thumbnails.size > thumbnailLimit) thumbnails.delete(thumbnails.keys().next().value!);
  return blob;
}

export function clearAiHistoryThumbnailCache() {
  thumbnails.clear();
}
