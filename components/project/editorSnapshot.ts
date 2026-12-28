import type { ActiveSystemTemplate, ActiveUserTemplate } from "@/components/project/editorTypes";
import type { AiProjectState } from "@/lib/theme/engineResult/aiProject";
import type { EditorAutosaveInput } from "@/lib/theme/project/autosaveDraft";
import type {
  EditorActiveSystemTemplate,
  EditorActiveUserTemplate,
  EditorMode,
  EditorSystemTemplateMetadata,
  ThemeDraft,
} from "@/lib/theme/project/draft";
import type { RecoveryExportOptions } from "@/lib/theme/project/recoveryDraft";
import type { RoleDraft } from "@/lib/theme/role/projection";
import type { ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemePlatform, ThemeSection, ThemeSlotGroup } from "@/lib/theme/types";

export type EditorSnapshotInput = {
  mode: EditorMode;
  templateId: ThemeTemplateId;
  platform: ThemePlatform;
  templateName: string;
  activeUserTemplate: ActiveUserTemplate | null;
  activeSystemTemplate: ActiveSystemTemplate | null;
  systemTemplateBundleId: string | null;
  sourceSystemTemplateBundleId: string | null;
  activeSection: ThemeSection;
  activeGroup: ThemeSlotGroup;
  selectedSlotId: string | undefined;
  systemTemplateMetadata: EditorSystemTemplateMetadata | null;
  draft: ThemeDraft;
  roleDraft: RoleDraft | undefined;
  aiProject: AiProjectState | undefined;
};

/** 저장 계약에 맞게 정규화한 편집기 상태. 자동 저장과 복구 초안이 같은 값에서 각자의 레코드 모양을 만든다. */
export type EditorSnapshot = {
  mode: EditorMode;
  templateId: ThemeTemplateId;
  platform: ThemePlatform;
  templateName: string;
  activeUserTemplate: EditorActiveUserTemplate | undefined;
  /** 편집기 상태에서는 bundleId가 선택이지만 저장 계약에서는 항상 필요하다. */
  activeSystemTemplate: EditorActiveSystemTemplate | undefined;
  systemTemplateBundleId: string | undefined;
  sourceSystemTemplateBundleId: string | undefined;
  activeSection: ThemeSection;
  activeGroup: ThemeSlotGroup;
  selectedSlotId: string | undefined;
  systemTemplateMetadata: EditorSystemTemplateMetadata | undefined;
  draft: ThemeDraft;
  roleDraft: RoleDraft | undefined;
  aiProject: AiProjectState | undefined;
};

export function buildEditorSnapshot(input: EditorSnapshotInput): EditorSnapshot {
  return {
    mode: input.mode,
    templateId: input.templateId,
    platform: input.platform,
    templateName: input.templateName,
    activeUserTemplate: input.activeUserTemplate ?? undefined,
    activeSystemTemplate: input.activeSystemTemplate
      ? { ...input.activeSystemTemplate, bundleId: input.activeSystemTemplate.bundleId ?? input.activeSystemTemplate.id }
      : undefined,
    systemTemplateBundleId: input.systemTemplateBundleId ?? undefined,
    sourceSystemTemplateBundleId: input.sourceSystemTemplateBundleId ?? undefined,
    activeSection: input.activeSection,
    activeGroup: input.activeGroup,
    selectedSlotId: input.selectedSlotId,
    systemTemplateMetadata: input.systemTemplateMetadata ?? undefined,
    draft: input.draft,
    roleDraft: input.roleDraft,
    aiProject: input.aiProject,
  };
}

/** 자동 저장 레코드 입력. 저장 포맷(키·중첩)은 `EditorAutosaveDraft`가 정한다. */
export function toAutosaveInput(snapshot: EditorSnapshot): EditorAutosaveInput {
  return {
    aiProject: snapshot.aiProject,
    mode: snapshot.mode,
    source: {
      templateId: snapshot.templateId,
      platform: snapshot.platform,
      templateName: snapshot.templateName,
      activeUserTemplate: snapshot.activeUserTemplate,
      activeSystemTemplate: snapshot.activeSystemTemplate,
      systemTemplateBundleId: snapshot.systemTemplateBundleId,
      sourceSystemTemplateBundleId: snapshot.sourceSystemTemplateBundleId,
    },
    editor: {
      activeSection: snapshot.activeSection,
      activeGroup: snapshot.activeGroup,
      selectedSlotId: snapshot.selectedSlotId,
      systemTemplateMetadata: snapshot.systemTemplateMetadata,
    },
    draft: snapshot.draft,
    roleDraft: snapshot.roleDraft,
  };
}

/** 복구 초안 입력. 복구 레코드에는 편집 값 11개만 싣는다(저장 포맷 불변). themeMode·colorSeeds·setBy는 role 쪽 정본이 따로 싣는다. */
export function toRecoveryInput(snapshot: EditorSnapshot, reason: "login_required" | "insufficient_credits", exportOptions: RecoveryExportOptions) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { themeMode: _themeMode, colorSeeds: _colorSeeds, setBy: _setBy, ...recoveryDraft } = snapshot.draft;
  return {
    aiProject: snapshot.aiProject,
    resume: { reason },
    editor: {
      mode: snapshot.mode,
      templateId: snapshot.templateId,
      platform: snapshot.platform,
      activeUserTemplate: snapshot.activeUserTemplate,
      activeSystemTemplate: snapshot.activeSystemTemplate,
      systemTemplateBundleId: snapshot.systemTemplateBundleId,
      sourceSystemTemplateBundleId: snapshot.sourceSystemTemplateBundleId,
      activeSection: snapshot.activeSection,
      activeGroup: snapshot.activeGroup,
      selectedSlotId: snapshot.selectedSlotId,
    },
    draft: recoveryDraft,
    roleDraft: snapshot.roleDraft,
    exportOptions,
  };
}
