import { getMissingRemoteUploadSlotIds } from "@/components/project/projectImporterHelpers";
import { preparePersonalPreviewUploads } from "@/components/template/personalPreviewUploads";
import { withEditorColors, type PreviewRecord } from "@/components/template/userTemplateVisual";
import { openThumbnail, type ThumbnailTicket } from "@/lib/theme/preview/thumbnailStore";
import type { RemoteSlotUploads } from "@/lib/theme/systemTemplates";
import { generateSystemTemplateThumbnail } from "@/lib/theme/systemTemplates/thumbnail";
import type { UserTemplateRecord } from "@/lib/theme/userTemplates";

/**
 * 내 템플릿/최근 작업 카드의 합성 썸네일.
 *
 * 내 템플릿은 브라우저 로컬(IndexedDB)에만 있고 서버로 올라가지 않는다 — 시스템 템플릿처럼 Supabase에 구워 올리지
 * 않는다(영속 경로는 분리 유지). 같은 `generateSystemTemplateThumbnail` 렌더러를 브라우저에서 실행하고, 결과는
 * `thumbnailStore`에 남겨 새로고침 뒤에도 다시 굽지 않는다. 저장할 때마다 `updatedAt`이 바뀌어 저절로 무효화된다.
 */
export function openUserTemplateThumbnail(record: Pick<UserTemplateRecord, "id" | "updatedAt">): ThumbnailTicket {
  return openThumbnail({ scope: "local", ownerId: record.id, revision: record.updatedAt });
}

/** 진행 중인 굽기. 편집기의 사전 생성과 갤러리가 같은 저장본을 동시에 요구할 수 있다. */
const baking = new Map<string, Promise<Blob | null>>();

/** 캐시에 없는 저장본을 굽고 저장한다. 원격 이미지는 이때만 복원한다. */
export function bakeUserTemplateThumbnail(record: PreviewRecord, ticket: ThumbnailTicket, remoteUploadRefs: RemoteSlotUploads = {}): Promise<Blob | null> {
  const key = `${record.id}|${record.updatedAt}`;
  const active = baking.get(key);
  if (active) return active;
  const task = (async () => {
    const uploads = await preparePersonalPreviewUploads(record.uploads, remoteUploadRefs);
    const { blob, complete } = await renderRecordThumbnail({ ...record, uploads });
    // 이미지를 못 받은 그림은 이번에만 보인다. 저장하면 일시적인 실패가 다음 저장까지 굳는다.
    if (blob && complete && getMissingRemoteUploadSlotIds(remoteUploadRefs, uploads).length === 0) await ticket.write(blob);
    return blob;
  })().finally(() => baking.delete(key));
  baking.set(key, task);
  return task;
}

/** `complete`가 false면 고른 이미지 중 그리지 못한 것이 있다. */
export async function renderRecordThumbnail(source: PreviewRecord): Promise<{ blob: Blob | null; complete: boolean }> {
  const record = await withEditorColors(source);
  let complete = true;
  const blob = await generateSystemTemplateThumbnail({
    baseTemplateId: record.templateId,
    platform: record.platform,
    overrides: {
      colors: record.colors,
      uploads: record.uploads,
      candidateSelections: record.candidateSelections,
      bubbleEdits: { ...record.bubbleEdits, designs: record.bubbleDesigns ?? {} },
    },
  }, undefined, () => { complete = false; });
  return { blob, complete };
}
