import type { CardThumbnailSource } from "@/components/template/useCardThumbnails";
import { renderRecordThumbnail } from "@/components/template/userTemplateCardThumbnail";
import type { PreviewRecord } from "@/components/template/userTemplateVisual";
import { getThumbnailScopeVersion, openThumbnail } from "@/lib/theme/preview/thumbnailStore";
import type { EngineResultManifest } from "@/lib/theme/engineResult/manifest";
import type { AiHistoryDto } from "@/lib/theme/server/aiGenerationHistory";
import type { ThemePlatform } from "@/lib/theme/types";

/**
 * 서버 AI 이력을 내 템플릿과 같은 모양으로 조립한다. 카드 썸네일과 미리보기 모달이 내 템플릿의 렌더러를 그대로 쓰게 하려는 것이고,
 * 이 레코드는 저장하지 않는다. 에셋은 AI 에셋 캐시를 거치므로 편집기에서 다시 열 때 같은 파일을 또 받지 않는다.
 */
export async function loadAiHistoryRecord(item: AiHistoryDto, platform: ThemePlatform, signal?: AbortSignal): Promise<PreviewRecord> {
  if (!item.engineJobId) throw new Error("AI history item has no engine job");
  // 합성 코드는 무겁다. AI 이력을 볼 때만 받는다.
  const { downloadAiJobResult } = await import("@/lib/theme/engineResult/client");
  const result = await downloadAiJobResult(item.engineJobId, { priorityPlatform: platform, proxyOnly: true, ...(signal ? { signal } : {}) });
  signal?.throwIfAborted();
  return buildAiResultRecord(result, item, platform);
}

/** 내려받은 결과를 프리뷰용 레코드로 조립한다. 아무것도 저장하지 않는다. */
export async function buildAiResultRecord(
  result: { manifest: EngineResultManifest; files: ReadonlyMap<string, Blob> },
  item: Pick<AiHistoryDto, "engineJobId" | "titleKo" | "createdAt" | "updatedAt">,
  platform: ThemePlatform,
  onBubbleFallback?: (issues: string[] | null) => void,
): Promise<PreviewRecord> {
  const { assembleEngineResultForEditor } = await import("@/lib/theme/engineResult/applyToEditor");
  const assembled = await assembleEngineResultForEditor(result.manifest, result.files, { activePlatform: platform, templateId: "basic" });
  if (!assembled.ok) throw new Error(`AI result could not be assembled: ${assembled.issues[0] ?? assembled.stage}`);
  onBubbleFallback?.(assembled.summary.bubbleFallback?.issues ?? null);
  const view = assembled.platformView;
  return {
    id: `ai-history:${item.engineJobId}`,
    aiJobId: item.engineJobId ?? undefined,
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
    themeMode: assembled.roleDraft.themeMode,
    colorSeeds: assembled.roleDraft.colorSeeds,
    isFreshResult: true,
  };
}

const sessionRecords = new Map<string, { scopeVersion: string; record: Promise<PreviewRecord> }>();
const sessionRecordLimit = 3;
const recordKey = (item: AiHistoryDto, platform: ThemePlatform) => `${item.engineJobId}|${item.latestRevision}|${platform}`;

function findSessionRecord(key: string) {
  const cached = sessionRecords.get(key);
  // 로그아웃한 뒤에는 이전 계정의 결과를 쓰지 않는다.
  return cached?.scopeVersion === getThumbnailScopeVersion("account") ? cached.record : undefined;
}

/**
 * 모달용 record. 직전에 연 몇 개만 세션 동안 들고 있어 다시 열 때 조립하지 않는다.
 * 카드의 선로딩과 모달이 한 요청을 나눠 쓰므로 중간에 취소하지 않는다. 받지 않을 쪽이 결과를 버린다.
 */
export function openAiHistoryRecord(item: AiHistoryDto, platform: ThemePlatform): Promise<PreviewRecord> {
  const key = recordKey(item, platform);
  const cached = findSessionRecord(key);
  const record = cached ?? loadAiHistoryRecord(item, platform);
  sessionRecords.delete(key);
  sessionRecords.set(key, { scopeVersion: getThumbnailScopeVersion("account"), record });
  while (sessionRecords.size > sessionRecordLimit) sessionRecords.delete(sessionRecords.keys().next().value!);
  if (!cached) record.catch(() => { if (sessionRecords.get(key)?.record === record) sessionRecords.delete(key); });
  return record;
}

/** AI 이력 카드의 썸네일. 결과가 바뀌면 `latestRevision`이 올라 저절로 무효화되고, 로그아웃하면 함께 지워진다. */
export function getAiHistoryThumbnailSource(item: AiHistoryDto, platform: ThemePlatform): CardThumbnailSource {
  const ticket = openThumbnail({ scope: "account", ownerId: `${item.engineJobId}|${platform}`, revision: item.latestRevision ?? 0 });
  return {
    read: ticket.read,
    async bake(signal) {
      const record = await (findSessionRecord(recordKey(item, platform)) ?? loadAiHistoryRecord(item, platform, signal));
      signal.throwIfAborted();
      const { blob, complete } = await renderRecordThumbnail(record);
      if (blob && complete) await ticket.write(blob);
      return blob;
    },
  };
}
