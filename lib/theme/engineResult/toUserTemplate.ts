import { ownedId } from "@/lib/theme/role/ownedId";
import { withThemeColorAlpha } from "@/lib/theme/color";
import { getInitialSlotCandidateSelections, getSelectedCandidate, type SlotCandidateSelections, type SlotColors, type SlotUploads } from "@/lib/theme/project/state";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import { templateNameMaxLength, validateTemplateName } from "@/lib/theme/templateName";
import type { ThemePlatform } from "@/lib/theme/types";
import type { UserTemplateRecord } from "@/lib/theme/userTemplates";
import type { EngineBubbleMaterials, EngineResultManifest, EngineResultPlan } from "@/lib/theme/engineResult/manifest";

/**
 * 엔진 결과 매니페스트 → 원본 `UserTemplateRecord`로 바꾸는 순수 가져오기 어댑터(합치기 2단계).
 *
 * - 이미지 슬롯(`generated`/`kit`/`code-background`)은 업로드 항목으로, `color` 슬롯은 `colors`로 옮긴다.
 * - `app-default`와 `missing`은 건드리지 않는다. `missing`은 보고서에 남긴다.
 * - 말풍선 4종(`bubble-material`)은 파일이 아니라 합성 전 재료다. 업로드를 만들지 않고 `bubbles`를 그대로 돌려준다(합성은 3단계).
 *
 * 부수 효과가 없다. IndexedDB 저장(`saveUserTemplate`), 파일 내려받기, 화면 연결은 호출하는 쪽의 몫이고, 지금은 호출하는 곳이 없다.
 * 바이트는 이미 내려받아 sha-256까지 대조한 `Blob`을 `files`로 받는다. 여기서는 매니페스트의 `bytes`와 크기만 대조한다.
 */

/** `saveUserTemplate`이 받는 모양. id·시각은 저장 함수가 채운다. */
export type EngineTemplateDraft = Omit<UserTemplateRecord, "id" | "createdAt" | "updatedAt">;

export type EngineImportOptions = {
  platform: ThemePlatform;
  /** 에셋 경로(매니페스트 `assets[].path`) → 바이트. `listSlotAssetPaths`가 알려 주는 경로가 모두 있어야 한다. */
  files: ReadonlyMap<string, Blob>;
  /** 템플릿 이름. 없으면 기획의 한국어 제목, 그것도 없으면 기본 이름. */
  name?: string;
};

export type EngineImportReport = {
  /** 업로드 항목을 만든 이미지 슬롯 수. */
  uploads: number;
  /** 색을 옮긴 슬롯 수. */
  colors: number;
  /** 엔진이 건드리지 않아 앱 기본값을 쓰는 슬롯 수. */
  appDefault: number;
  /** 말풍선 재료로 남겨 둔 슬롯 수(플랫폼마다 4). */
  bubbleMaterial: number;
  /** 엔진이 만들지 못한 슬롯. */
  missing: { slotId: string; role: string; reason: string }[];
};

export type EngineImportResult =
  | { ok: true; draft: EngineTemplateDraft; plan: EngineResultPlan; bubbles: EngineBubbleMaterials; report: EngineImportReport }
  | { ok: false; issues: string[] };

export const defaultEngineTemplateName = "AI 테마";

/** 한 플랫폼 슬롯 목록을 읽은 결과. `engineResultToUserTemplate`과 `engineResultToRoleDraft`가 같은 규칙을 쓰도록 한 곳에 둔다. */
export type EnginePlatformImport = {
  uploads: SlotUploads;
  colors: SlotColors;
  candidateSelections: SlotCandidateSelections;
  report: EngineImportReport;
  issues: string[];
};

export function importEnginePlatform(manifest: EngineResultManifest, platform: ThemePlatform, files: ReadonlyMap<string, Blob>): EnginePlatformImport {
  const slots = getThemeSlots(platform);
  const slotsById = new Map(slots.map((slot) => [slot.id, slot]));
  const template = getThemeTemplate("basic");
  const assetsByPath = new Map(manifest.assets.map((asset) => [asset.path, asset]));

  const issues: string[] = [];
  const uploads: SlotUploads = {};
  const colors: SlotColors = {};
  // 새 프로젝트와 같은 시작 선택에서 출발한다. 엔진이 건드린 슬롯만 아래에서 바꾼다.
  const candidateSelections = getInitialSlotCandidateSelections(slots, "basic", template);
  const report: EngineImportReport = { uploads: 0, colors: 0, appDefault: 0, bubbleMaterial: 0, missing: [] };

  for (const slot of manifest.slots[platform]) {
    const appSlot = slotsById.get(slot.slotId);
    if (!appSlot || appSlot.role !== slot.role || appSlot.platform !== platform) {
      issues.push(`${slot.slotId}: ${platform} 원본 매니페스트의 슬롯과 맞지 않습니다`);
      continue;
    }
    switch (slot.status) {
      case "generated":
      case "kit":
      case "code-background": {
        if (appSlot.kind === "color") { issues.push(`${slot.slotId}: 색 슬롯에 이미지가 지정되었습니다`); break; }
        const blob = files.get(slot.assetPath);
        const asset = assetsByPath.get(slot.assetPath);
        if (!blob || !asset) { issues.push(`${slot.slotId}: ${slot.assetPath} 파일이 없습니다`); break; }
        if (blob.size !== asset.bytes) { issues.push(`${slot.slotId}: ${slot.assetPath} 크기가 매니페스트(${asset.bytes}바이트)와 다릅니다(${blob.size}바이트)`); break; }
        // 같은 에셋이 슬롯 여러 곳에 쓰일 수 있어(채팅방·메인 배경) 슬롯마다 File을 따로 만든다.
        const file = new File([blob], slot.fileName, { type: asset.mediaType });
        const uploadId = ownedId(slot.slotId, "upload", `engine-${manifest.jobId}-r${manifest.revision}`);
        uploads[slot.slotId] = [{ id: uploadId, file, source: "user" }];
        candidateSelections[slot.slotId] = uploadId;
        report.uploads += 1;
        break;
      }
      case "color": {
        if (appSlot.kind !== "color") { issues.push(`${slot.slotId}: 이미지 슬롯에 색이 지정되었습니다`); break; }
        colors[slot.slotId] = slot.alpha !== undefined && slot.alpha < 1 ? withThemeColorAlpha(slot.hex, slot.alpha) : slot.hex;
        // 자동 맞춤 슬롯은 시작 선택이 "자동"이라 편집기가 이미지에서 추천색을 다시 써 버린다. 사용자가 색을 직접 고를 때(changeColor)와
        // 같이 기본 후보로 내려, 엔진이 정한 값이 유지되게 한다.
        const resolved = getSelectedCandidate(appSlot, {}, "basic", template)?.id;
        if (resolved === undefined) delete candidateSelections[slot.slotId];
        else candidateSelections[slot.slotId] = resolved;
        report.colors += 1;
        break;
      }
      case "app-default":
        report.appDefault += 1;
        break;
      case "bubble-material":
        report.bubbleMaterial += 1;
        break;
      case "missing":
        report.missing.push({ slotId: slot.slotId, role: slot.role, reason: slot.reason });
        break;
    }
  }
  return { uploads, colors, candidateSelections, report, issues };
}

export function engineResultToUserTemplate(manifest: EngineResultManifest, options: EngineImportOptions): EngineImportResult {
  const { platform, files } = options;
  const { uploads, colors, candidateSelections, report, issues } = importEnginePlatform(manifest, platform, files);
  if (issues.length) return { ok: false, issues };

  const draft: EngineTemplateDraft = {
    name: pickTemplateName(options.name, manifest.plan.titleKo),
    templateId: "basic",
    platform,
    colors,
    uploads,
    candidateSelections,
    bubbleEdits: { geometry: {}, markers: {}, insets: {}, stretch: {}, flipX: {} },
    bubbleDesigns: {},
    // 엔진 결과는 시스템 템플릿에서 시작한 작업이 아니다.
    sourceSystemTemplateBundleId: null,
  };
  return { ok: true, draft, plan: manifest.plan, bubbles: manifest.bubbles, report };
}

/** 저장 함수가 던지지 않는 이름만 만든다: 제어 문자 제거, 25자 이내, 비면 기본 이름. */
export function pickTemplateName(...candidates: (string | undefined)[]): string {
  for (const candidate of candidates) {
    if (!candidate) continue;
    const cleaned = Array.from(candidate.replace(/[\u0000-\u001f\u007f]+/g, " ").trim()).slice(0, templateNameMaxLength).join("").trim();
    if (!validateTemplateName(cleaned).error) return cleaned;
  }
  return defaultEngineTemplateName;
}
