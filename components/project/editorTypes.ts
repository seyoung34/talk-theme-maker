import type { AiProjectState } from "@/lib/theme/engineResult/aiProject";
import type { EditorSystemTemplateMetadata, SystemTemplateRoleMerge, ThemeDraft } from "@/lib/theme/project/draft";
import type { RoleDraft } from "@/lib/theme/role/projection";
import type { ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemePlatform, ThemeSection, ThemeSlotGroup } from "@/lib/theme/types";
import type { SystemTemplatePricingType, SystemTemplateStatus, SystemTemplateVisibility } from "@/lib/theme/systemTemplates";

export type ProjectNotice = {
  dismissLabel?: string;
  tone: "info" | "success" | "warning" | "error";
  message: string;
  /**
   * 스스로 사라지지 않고 사용자가 닫을 때까지 남는다.
   *
   * 자동 저장 실패처럼 "지금 작업이 보존되지 않고 있다"를 알리는 알림은 놓치면 편집 내용을
   * 잃는다. 띄운 쪽이 상황이 해소될 때 직접 걷어야 한다.
   */
  persistent?: boolean;
  autoDismissMs?: number;
  /**
   * 알림에서 바로 실행할 수 있는 다음 행동.
   *
   * "왜 안 되는지"만 알려 주고 끝내면 사용자가 직접 길을 찾아야 한다. 막다른 길이 될 수 있는
   * 알림은 그 자리에서 갈 곳을 준다.
   *
   * 읽고 누를 시간이 필요하므로 행동이 없는 알림보다 오래(6초) 남는다.
   */
  action?: { label: string; onAct: () => void };
};

export type ActiveUserTemplate = {
  aiOrigin?: import("@/lib/theme/engineResult/aiOrigin").AiOrigin;
  aiJobId?: string;
  id: string;
  name: string;
  createdAt: number;
};

export type ActiveSystemTemplate = {
  id: string;
  bundleId?: string;
  title: string;
  description?: string;
  tags: string[];
  status: SystemTemplateStatus;
  visibility: SystemTemplateVisibility;
  pricingType: SystemTemplatePricingType;
  priceAmount?: number;
  creditCost?: number;
  createdAt: number;
  /**
   * 양쪽 플랫폼 variant를 role 하나로 합쳐 열었다(role 모델 단계 3a). 있으면 시스템 템플릿 상태에서도 플랫폼 전환을 허용한다.
   * 합치지 못했거나(반대 variant 없음·읽기 실패·읽기 플래그 꺼짐) 합치지 않았으면 없다. 자동 저장·복구 초안이 그대로 실어 나른다.
   */
  roleMerge?: SystemTemplateRoleMerge;
};

export type InitialLoadState = {
  status: "idle" | "ready" | "loading" | "error";
  message?: string;
  detail?: string;
  current?: number;
  total?: number;
  /** AI 이력을 열지 못했다. 다른 템플릿으로 대신 열지 않고 다시 시도하거나 내 테마로 돌아가게 한다. */
  source?: "ai";
};

/**
 * 부트스트랩(신규·자동 저장 이어하기·복구 토큰·내 템플릿·시스템 템플릿)이 편집기에 넘겨 주는 복원 결과.
 *
 * `undefined`인 필드는 건드리지 않고, `null`은 비운다. 한 번의 복원은 한 번의 `onRestored` 호출로 끝난다.
 * 새 편집기 상태를 추가하면 이 타입과 `editorSnapshot.ts`의 `buildEditorSnapshot`을 함께 고친다.
 */
export type EditorRestoredState = {
  templateId: ThemeTemplateId;
  platform: ThemePlatform;
  draft: ThemeDraft;
  /** 정본(`RoleDraft`). 읽기 플래그가 꺼져 있으면 넘기지 않는다. 있을 때 `undefined`는 "정본을 비운다"가 아니라 "복원할 정본이 없다"다. */
  roleDraft?: RoleDraft;
  navigation?: { activeSection?: ThemeSection; activeGroup?: ThemeSlotGroup; selectedSlotId?: string };
  activeUserTemplate?: ActiveUserTemplate | null;
  activeSystemTemplate?: ActiveSystemTemplate | null;
  systemTemplateBundleId?: string | null;
  /** 내 템플릿 작업의 시작 시스템 템플릿(집계용 출처). 근거가 없으면 null이다. */
  sourceSystemTemplateBundleId?: string | null;
  /** 관리자 시스템 템플릿 저장 폼 값. */
  systemTemplateMetadata?: EditorSystemTemplateMetadata;
  projectName?: string | null;
  aiProject?: AiProjectState | null;
};
