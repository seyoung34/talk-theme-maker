import { getMissingRemoteUploadSlotIds } from "@/components/project/projectImporterHelpers";
import { openThumbnail } from "@/lib/theme/preview/thumbnailStore";
import type { EditorAutosaveDraft } from "@/lib/theme/project/autosaveDraft";
import type { RemoteSlotUploads } from "@/lib/theme/systemTemplates";
import type { UserTemplateRecord } from "@/lib/theme/userTemplates";
import { autosaveToUserTemplateRecord } from "./userTemplateVisual";

/** 자동 저장은 편집하는 내내 이어진다. 이만큼 저장이 없을 때 마지막 저장본만 굽는다. */
export const autosavePrebakeDelayMs = 5000;

const timers = new Map<string, ReturnType<typeof setTimeout>>();

/** 내 템플릿을 저장한 직후. 갤러리로 돌아가면 완성된 카드가 바로 보인다. */
export function prebakeUserTemplate(record: UserTemplateRecord) {
  schedule(record, {}, 0);
}

export function prebakeAutosave(record: EditorAutosaveDraft) {
  if (record.mode !== "user") return;
  schedule(autosaveToUserTemplateRecord(record), record.draft.remoteUploadRefs, autosavePrebakeDelayMs);
}

function schedule(record: UserTemplateRecord, refs: RemoteSlotUploads, delay: number) {
  if (typeof document === "undefined") return;
  const pending = timers.get(record.id);
  if (pending) clearTimeout(pending);
  // 표를 지금 받는다. 기다리는 동안 저장본이 지워지면 굽지 않는다.
  const ticket = openThumbnail({ scope: "local", ownerId: record.id, revision: record.updatedAt });
  timers.set(record.id, setTimeout(() => {
    timers.delete(record.id);
    whenIdle(() => {
      if (!ticket.isValid()) return;
      // 아직 받지 않은 원격 이미지를 편집 중에 받아 오지는 않는다. 갤러리가 필요할 때 굽는다.
      if (getMissingRemoteUploadSlotIds(refs, record.uploads).length) return;
      void import("./userTemplateCardThumbnail")
        .then(async ({ bakeUserTemplateThumbnail }) => {
          if (!(await ticket.read())) await bakeUserTemplateThumbnail(record, ticket, refs);
        })
        .catch((error) => console.warn("Thumbnail prebake failed; the gallery will bake it.", error));
    });
  }, delay));
}

function whenIdle(run: () => void) {
  if (typeof requestIdleCallback === "function") requestIdleCallback(run, { timeout: 10_000 });
  else setTimeout(run, 200);
}
