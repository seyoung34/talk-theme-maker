import { describeUploadEntry } from "@/lib/theme/project/uploadEntrySource";
import { getDerivedAssetSourceRole } from "@/lib/theme/project/authoringPolicy";
import type { ThemeAssetSlot, ThemeTemplate, ThemeTemplateId } from "@/lib/theme/templates";
import {
  getDefaultSelectedCandidate,
  getInheritedSourceSlot,
  getResolvedAssetUrl,
  getSelectedCandidate,
  getSelectedUpload,
  isImageSlotDisabled,
  type SlotCandidateSelections,
  type SlotUploadEntry,
  type SlotUploads,
} from "@/lib/theme/project/state";

/**
 * Android launcher compatibility roles are not independent user inputs.
 * They become derived only after the user supplies an explicit launcher source.
 * Keeping this rule here lets preview analysis and platform export share it.
 */
export function shouldUseDerivedAssetSource(
  slot: ThemeAssetSlot,
  uploads: SlotUploads,
  selections: SlotCandidateSelections,
  templateId: ThemeTemplateId,
  template: ThemeTemplate,
  allSlots: ThemeAssetSlot[],
) {
  if (slot.kind === "color" || getInheritedSourceSlot(slot, uploads, selections, templateId, template, allSlots)) return false;

  const sourceRole = getDerivedAssetSourceRole(slot.role, slot.platform);
  if (!sourceRole || hasExplicitImageSource(slot, uploads, selections, templateId, template, allSlots)) return false;

  const sourceSlot = allSlots.find((candidate) => candidate.role === sourceRole && candidate.platform === slot.platform);
  if (!sourceSlot) return false;
  if (hasExplicitImageSource(sourceSlot, uploads, selections, templateId, template, allSlots)) return true;
  return Boolean(getInheritedSourceSlot(sourceSlot, uploads, selections, templateId, template, allSlots));
}

/**
 * Resolve the image source that both the preview analysis and export should consume.
 * The target slot's path/name remain the caller's responsibility; only its source is shared.
 */
export function resolveProjectImageSource(
  slot: ThemeAssetSlot,
  uploads: SlotUploads,
  selections: SlotCandidateSelections,
  templateId: ThemeTemplateId,
  template: ThemeTemplate,
  allSlots: ThemeAssetSlot[],
) {
  if (isImageSlotDisabled(slot, selections)) {
    return {
      sourceSlot: slot,
      selectedUpload: undefined,
      upload: undefined,
      sourceUrl: undefined,
      previewUrl: undefined,
    };
  }

  const inheritedSource = getInheritedSourceSlot(slot, uploads, selections, templateId, template, allSlots);
  const derivedSource = !inheritedSource && shouldUseDerivedAssetSource(slot, uploads, selections, templateId, template, allSlots)
    ? allSlots.find((candidate) => candidate.role === getDerivedAssetSourceRole(slot.role, slot.platform) && candidate.platform === slot.platform)
    : undefined;
  const sourceSlot = inheritedSource ?? (derivedSource && getInheritedSourceSlot(derivedSource, uploads, selections, templateId, template, allSlots)) ?? derivedSource ?? slot;
  const selectedUpload = getSelectedUpload(sourceSlot, uploads, selections, allSlots);
  const view = selectedUpload ? describeUploadEntry(selectedUpload) : undefined;
  const upload = view?.display.kind === "file" ? view.display.file : undefined;
  const sourceUrl = getResolvedAssetUrl(sourceSlot, uploads, selections, templateId, template, allSlots);
  const previewUrl = upload ? undefined : (view?.display.kind === "url" ? view.display.url : undefined) ?? getSelectedCandidate(sourceSlot, selections, templateId, template)?.previewUrl;

  return { sourceSlot, selectedUpload, upload, sourceUrl, previewUrl };
}

/**
 * 편집창이 읽는 "지금 활성화된 에셋 1개"의 원본.
 *
 * 프리뷰·내보내기와 같은 `resolveProjectImageSource`로 활성 에셋을 한 번만 정하고, 그 에셋의 바이트만
 * 돌려준다. 추천·템플릿·내 업로드·기본값을 따로 `??`로 이어 붙이면 업로드/템플릿 에셋을 골랐는데
 * 아직 URL이 없는 순간(hydrate 전, 서명 URL 실패)에 기본 후보 URL이 편집창에 섞여 들어온다.
 * 그래서 업로드가 활성이면 기본 후보로는 절대 내려가지 않는다.
 *
 * `pickerPreviewUrl`은 피커가 선택 표시한 카드의 미리보기이며, 그 카드가 활성 업로드 자신일 때만 쓴다.
 */
export type ActiveEditableSource = {
  kind: "upload" | "candidate" | "none";
  /** 활성 업로드 항목(공유 말풍선 풀의 peer bucket 항목 포함). */
  entry?: SlotUploadEntry;
  /** 편집 기준 원본 파일. 편집 전 원본이 있으면 그것을 쓴다. */
  file: File | null;
  /** 파일이 없는 활성 에셋(카탈로그·기본 후보)의 원본 URL. */
  url?: string;
};

export function resolveActiveEditableSource(
  slot: ThemeAssetSlot,
  uploads: SlotUploads,
  selections: SlotCandidateSelections,
  templateId: ThemeTemplateId,
  template: ThemeTemplate,
  allSlots: ThemeAssetSlot[],
  picker?: { selectedId?: string; previewUrl?: string },
): ActiveEditableSource {
  const { selectedUpload, sourceUrl, previewUrl } = resolveProjectImageSource(slot, uploads, selections, templateId, template, allSlots);

  if (selectedUpload) {
    const view = describeUploadEntry(selectedUpload);
    const file = view.editSource;
    if (file) return { kind: "upload", entry: selectedUpload, file };
    const pickerUrl = picker?.selectedId === selectedUpload.id ? picker.previewUrl : undefined;
    return { kind: "upload", entry: selectedUpload, file: null, url: (view.display.kind === "url" ? view.display.url : undefined) ?? pickerUrl };
  }

  const url = sourceUrl ?? previewUrl ?? picker?.previewUrl;
  return url ? { kind: "candidate", file: null, url } : { kind: "none", file: null };
}

function hasExplicitImageSource(
  slot: ThemeAssetSlot,
  uploads: SlotUploads,
  selections: SlotCandidateSelections,
  templateId: ThemeTemplateId,
  template: ThemeTemplate,
  allSlots: ThemeAssetSlot[],
) {
  if (getSelectedUpload(slot, uploads, selections, allSlots)) return true;
  const selectedId = selections[slot.id];
  const defaultCandidate = getDefaultSelectedCandidate(slot, templateId, template);
  return Boolean(selectedId && selectedId !== defaultCandidate?.id);
}
