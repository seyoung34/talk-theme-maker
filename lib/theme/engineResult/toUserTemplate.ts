import type { ThemePlatform } from "@/lib/theme/types";
import type { UserTemplateRecord } from "@/lib/theme/userTemplates";
import type { EngineBubbleMaterials, EngineResultManifest, EngineResultPlan } from "@/lib/theme/engineResult/manifest";
import { importEnginePlatform, pickTemplateName, type EngineImportReport } from "./importPlatform";
export { defaultEngineTemplateName, pickTemplateName } from "./importPlatform";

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

export type EngineImportResult =
  | { ok: true; draft: EngineTemplateDraft; plan: EngineResultPlan; bubbles: EngineBubbleMaterials; report: EngineImportReport }
  | { ok: false; issues: string[] };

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

