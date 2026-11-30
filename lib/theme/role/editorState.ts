import type { ThemeDraft, PersistedThemeDraft } from "@/lib/theme/project/draft";
import { getInitialSlotCandidateSelections } from "@/lib/theme/project/state";
import type { SlotUploads } from "@/lib/theme/project/state";
import type { ResolvedRecordDraft } from "@/lib/theme/role/persistence";
import { resolveRoleAlias } from "@/lib/theme/role/aliases";
import { candidateIdToRoleKey, liftDraftFromPlatform, projectDraftToPlatform, type RoleDraft } from "@/lib/theme/role/projection";
import { slotToRole } from "@/lib/theme/role/registry";
import { getThemeSlots, getThemeTemplate, type ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";

/**
 * 편집기 상태가 `RoleDraft`(정본)를 들 때 쓰는 순수 함수 모음 (role 모델 단계 2b-2a).
 *
 * 화면이 쓰는 `ThemeDraft`(슬롯 키)는 정본의 **활성 플랫폼 뷰**다. 이 파일은 정본을 만들고(`createRoleDraftFromView`),
 * 플랫폼을 바꾸고(`reselectPlatform`), 저장 레코드에서 정본·뷰를 함께 복원하는(`prepareRestoredEditorState`) 규칙만 가진다.
 * React 상태는 `components/project/hooks/useRoleEditorState.ts`가 맡는다.
 */

const otherPlatform = (platform: ThemePlatform): ThemePlatform => (platform === "android" ? "ios" : "android");

/**
 * 정본에 선택이 없는 role에 템플릿 시작 선택(`getInitialSlotCandidateSelections`)을 채운다. 양쪽 플랫폼 슬롯을 모두 본다.
 *
 * 왜 필요한가: 새 프로젝트·옛 레코드·시스템 템플릿은 활성 플랫폼 슬롯의 선택만 갖고 있다. 반대 플랫폼으로 전환했을 때
 * 그쪽 전용 슬롯에 선택이 비어 있으면 자동 색상 슬롯(`autoColorRecipe`)이 자동 후보(`autoMainPaletteCandidateId`)를 잡지 못한다.
 * 전환 시점이 아니라 **불러오는 시점**에 한 번 채워 두면 전환은 값을 만들지 않는다(값 불변). 저장 서명도 전환에 흔들리지 않는다.
 *
 * 이미 있는 선택은 건드리지 않는다. 활성 플랫폼 슬롯이 먼저라 공통 role의 기본 후보는 활성 플랫폼 기준이다.
 */
export function fillDefaultSelections(draft: RoleDraft, templateId: ThemeTemplateId, activePlatform: ThemePlatform): RoleDraft {
  const template = getThemeTemplate(templateId);
  let next: RoleDraft | undefined;
  for (const platform of [activePlatform, otherPlatform(activePlatform)]) {
    const slots = getThemeSlots(platform);
    const initial = getInitialSlotCandidateSelections(slots, templateId, template);
    for (const slot of slots) {
      const value = initial[slot.id];
      if (value === undefined) continue;
      const role = slotToRole({ id: slot.id, platform });
      if (!role) continue;
      const key = resolveRoleAlias(role).canonical;
      if ((next ?? draft).selections[key] !== undefined) continue;
      next ??= { ...draft, selections: { ...draft.selections } };
      next.selections[key] = candidateIdToRoleKey(value);
    }
  }
  return next ?? draft;
}

/**
 * 활성 플랫폼 슬롯 키 초안 하나에서 정본을 만든다(새 프로젝트, 시스템 템플릿 시작, 엔진 가져오기 등).
 * 반대 플랫폼 role의 **값**은 비어 있고(`base`가 없으면), 시작 선택만 채워진다(`fillDefaultSelections`).
 */
export function createRoleDraftFromView(view: PersistedThemeDraft, platform: ThemePlatform, templateId: ThemeTemplateId, base?: RoleDraft): RoleDraft {
  return fillDefaultSelections(liftDraftFromPlatform(view, platform, base).draft, templateId, platform);
}

/**
 * 플랫폼 전환 = **투영 재선택**. 값을 복제하거나 지우지 않는다.
 * 지금 뷰를 `base`에 반영(`lift`, 숨겨진 role은 `base` 값 보존)한 정본을 만들고, 그 정본을 `next` 플랫폼으로 다시 투영한다.
 */
export function reselectPlatform(input: { view: PersistedThemeDraft; platform: ThemePlatform; next: ThemePlatform; base?: RoleDraft }): { roleDraft: RoleDraft; view: ThemeDraft } {
  const roleDraft = liftDraftFromPlatform(input.view, input.platform, input.base).draft;
  return { roleDraft, view: projectDraftToPlatform(roleDraft, input.next).draft };
}

export type PlatformSwitchBlock =
  /** 정본을 들고 있지 않다(기능 플래그 꺼짐). */
  | "disabled"
  | "same-platform"
  /** 불러오는 중이거나 시작 상태가 확정되지 않았다. */
  | "not-ready"
  /**
   * 시스템 템플릿을 열었고 내 템플릿으로 저장하지 않았으며, 양쪽 variant를 합쳐 열지도 못했다(`roleMerged` 아님).
   * "내 템플릿 저장 후 전환"을 유지한다. 합쳐 연 경우(role 모델 3a)에는 이 이유로 막지 않는다.
   */
  | "system-template"
  /** 저장·내보내기·저장 대화상자가 진행 중이다. */
  | "busy"
  /** 선택한 이미지를 초안에 넣는 중이다(`blockWhileMaterializationPending`). */
  | "materialization-pending";

export type PlatformSwitchContext = {
  enabled: boolean;
  current: ThemePlatform;
  next: ThemePlatform;
  ready: boolean;
  activeSystemTemplate: boolean;
  activeUserTemplate: boolean;
  /** 시스템 템플릿의 양쪽 variant를 role 하나로 합쳐 열었다. 없으면 합치지 않은 것이다. */
  roleMerged?: boolean;
  busy: boolean;
  materializationPending: boolean;
};

/** 전환을 막는 이유. 막을 이유가 없으면 `null`. 판정만 하고 상태는 건드리지 않는다. */
export function getPlatformSwitchBlock(context: PlatformSwitchContext): PlatformSwitchBlock | null {
  if (!context.enabled) return "disabled";
  if (context.current === context.next) return "same-platform";
  if (!context.ready) return "not-ready";
  if (context.activeSystemTemplate && !context.activeUserTemplate && !context.roleMerged) return "system-template";
  if (context.busy) return "busy";
  if (context.materializationPending) return "materialization-pending";
  return null;
}

/**
 * 저장 레코드(자동 저장·복구 초안·내 템플릿)에서 복원한 값으로 편집기가 쓸 뷰와 정본을 정한다.
 *
 * - 읽기 플래그가 꺼져 있으면(`roleDraft` 없음) 지금과 같다: 구형 최상위 필드의 업로드에 catalog 미리보기 URL만 다시 붙인다.
 * - 켜져 있으면 정본의 업로드(role 키)에 미리보기 URL을 한 번만 붙이고, 시작 선택을 채운 정본을 활성 플랫폼으로 투영해 뷰로 쓴다.
 *   숨겨진 role의 업로드도 같이 수화되므로 전환 때 비동기 작업이 필요 없다.
 */
export async function prepareRestoredEditorState(
  restored: Extract<ResolvedRecordDraft, { ok: true }>,
  platform: ThemePlatform,
  templateId: ThemeTemplateId,
  hydrateUploads: (uploads: SlotUploads) => Promise<SlotUploads>,
): Promise<{ draft: PersistedThemeDraft; roleDraft?: RoleDraft }> {
  if (!restored.roleDraft) {
    return { draft: { ...restored.draft, uploads: await hydrateUploads(restored.draft.uploads) } };
  }
  const uploads = await hydrateUploads(restored.roleDraft.uploads as SlotUploads);
  const roleDraft = fillDefaultSelections({ ...restored.roleDraft, uploads: uploads as RoleDraft["uploads"] }, templateId, platform);
  return { draft: projectDraftToPlatform(roleDraft, platform).draft, roleDraft };
}
