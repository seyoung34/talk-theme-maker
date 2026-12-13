"use client";

import { useCallback, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { persistEditorSession } from "@/components/project/editorSession";
import { trackAnalyticsEvent } from "@/lib/analytics/ga4";
import type { ActiveSystemTemplate, ActiveUserTemplate, ProjectNotice } from "@/components/project/editorTypes";
import type { SlotCandidateSelections, SlotColors, SlotUploads } from "@/components/project/projectModel";
import { systemTemplateRepository, type SystemTemplatePricingType, type SystemTemplateStatus, type SystemTemplateVisibility } from "@/lib/theme/systemTemplates";
import { saveUserTemplate } from "@/lib/theme/userTemplates";
import type { ThemeTemplateId } from "@/lib/theme/templates";
import type { BubbleGeometry, Insets, Markers, StretchPoint, ThemePlatform } from "@/lib/theme/types";
import type { BubbleDecorationSources, BubbleDesigns } from "@/lib/theme/bubbleBuilder";
import type { RoleDraft } from "@/lib/theme/role/projection";
import { validateTemplateName } from "@/lib/theme/templateName";
import { resolveWorkOriginBundleId } from "@/lib/theme/templateOrigin";
import { isAdminRoleAuthorityEnabled, isRoleDraftReadEnabled, isSystemTemplateSwitchEnabled } from "@/lib/theme/role/persistence";
import type { SystemRoleSaveResult } from "@/lib/theme/systemTemplates/types";
import { RoleAuthorityCancelledError, RoleAuthorityConflictError, RoleAuthorityUnsupportedEditError } from "@/lib/theme/systemTemplates/saveRoleAuthorityErrors";

function describeSkipped(item: { platform: string; key: string; reason: string; roles?: string[] }): string {
  const reasons: Record<string, string> = { "unsupported-decoration-sources": "말풍선 장식은 저장할 수 없습니다", "unsupported-legacy-edit": "이전 형식 편집은 저장할 수 없습니다", "missing-variant": "해당 플랫폼 템플릿이 없습니다", "pending-upload": "이미지를 저장할 수 없습니다", "active-prefix-reference": "이미지 참조를 저장할 수 없습니다", "foreign-prefix-reference": "다른 템플릿의 이미지 참조입니다", "variant-reference-guard": "이미지 참조를 저장할 수 없습니다" };
  return `${item.platform} ${item.roles?.length ? `변경 role ${item.roles.join(", ")} / ` : ""}${item.key}: ${reasons[item.reason] ?? `저장할 수 없음 (${item.reason})`}`;
}

type UseTemplatePersistenceOptions = {
  activeSystemTemplate: ActiveSystemTemplate | null;
  activeUserTemplate: ActiveUserTemplate | null;
  bubbleGeometry: Partial<Record<string, BubbleGeometry>>;
  bubbleInsets: Partial<Record<string, Insets>>;
  bubbleMarkers: Partial<Record<string, Markers>>;
  bubbleStretch: Partial<Record<string, StretchPoint>>;
  bubbleFlipX: Partial<Record<string, boolean>>;
  bubbleDesigns: BubbleDesigns;
  bubbleDecorationSources: BubbleDecorationSources;
  candidateSelections: SlotCandidateSelections;
  colors: SlotColors;
  ensureSystemTemplateUploadsHydrated: () => Promise<SlotUploads>;
  /**
   * 편집기 상태의 정본(`RoleDraft`)을 지금 시점으로 만든다(읽기 플래그 켬). `uploads`는 저장 직전에 수화한 업로드다.
   * 정본을 넘기면 내 템플릿 저장이 숨겨진 role 값까지 그대로 싣는다(새 id·덮어쓰기 모두). 없으면 지금처럼 활성 플랫폼만 쓴다.
   */
  getRoleDraft?: (overrides?: { uploads: SlotUploads }) => RoleDraft | undefined;
  isAdminMode: boolean;
  mode: "user" | "admin";
  /** 저장에 성공한 시점을 알린다. 이탈 경고의 기준선을 갱신하는 데 쓴다. */
  onTemplateSaved?: () => void;
  platform: ThemePlatform;
  saveMode: "overwrite" | "saveAs";
  saveName: string;
  setActiveSystemTemplate: Dispatch<SetStateAction<ActiveSystemTemplate | null>>;
  setActiveUserTemplate: Dispatch<SetStateAction<ActiveUserTemplate | null>>;
  setNotice: Dispatch<SetStateAction<ProjectNotice | null>>;
  setSaveDialogOpen: Dispatch<SetStateAction<boolean>>;
  setSystemSaveDialogOpen: Dispatch<SetStateAction<boolean>>;
  setSystemTemplateBundleId: Dispatch<SetStateAction<string | null>>;
  setSourceSystemTemplateBundleId: Dispatch<SetStateAction<string | null>>;
  /** 열려 있는 내 템플릿 작업의 시작 시스템 템플릿(집계용 출처). */
  sourceSystemTemplateBundleId: string | null;
  systemCreditCost: string;
  systemDescription: string;
  systemPriceAmount: string;
  systemPricingType: SystemTemplatePricingType;
  systemStatus: SystemTemplateStatus;
  systemTags: string;
  systemTemplateBundleId: string | null;
  systemTitle: string;
  systemVisibility: SystemTemplateVisibility;
  templateId: ThemeTemplateId;
};

export function useTemplatePersistence(options: UseTemplatePersistenceOptions) {
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);
  const [isSavingSystemTemplate, setIsSavingSystemTemplate] = useState(false);
  const [systemRoleSaveResult, setSystemRoleSaveResult] = useState<SystemRoleSaveResult | null>(null);
  const [systemRoleSaveError, setSystemRoleSaveError] = useState<unknown>(null);
  const roleResultBundle = useRef<string | undefined>(undefined);
  const [roleChanges, setRoleChanges] = useState<{ platform: ThemePlatform; role: string }[] | null>(null);
  const confirmation = useRef<((value: boolean) => void) | null>(null);
  const resolveRoleChanges = (value: boolean) => { confirmation.current?.(value); confirmation.current = null; setRoleChanges(null); };

  const saveCurrentTemplate = useCallback(async () => {
    const name = options.saveMode === "overwrite" ? options.activeUserTemplate?.name ?? options.saveName.trim() : options.saveName.trim();
    const nameValidation = validateTemplateName(name);
    if (nameValidation.error && name !== options.activeUserTemplate?.name) {
      options.setNotice({ tone: "error", message: nameValidation.error });
      return;
    }

    try {
      setIsSavingTemplate(true);
      options.setNotice({ tone: "info", message: "현재 편집 상태를 내 템플릿으로 저장하는 중입니다." });
      const uploads = await options.ensureSystemTemplateUploadsHydrated();
      // 저장하는 작업이 어디서 시작됐는지를 항상 명시적으로 넘긴다(null = 출처 없음/알 수 없음).
      // 다른 이름으로 저장도 현재 작업의 출처를 이어받고, 기존 레코드의 값은 쓰지 않는다.
      const originBundleId = resolveWorkOriginBundleId({
        hasActiveUserTemplate: Boolean(options.activeUserTemplate),
        sourceSystemTemplateBundleId: options.sourceSystemTemplateBundleId,
        activeSystemTemplateBundleId: options.activeSystemTemplate ? options.activeSystemTemplate.bundleId ?? options.activeSystemTemplate.id : null,
        systemTemplateBundleId: options.systemTemplateBundleId,
      });
      const savedTemplate = await saveUserTemplate({
        id: options.saveMode === "overwrite" ? options.activeUserTemplate?.id : undefined,
        createdAt: options.saveMode === "overwrite" ? options.activeUserTemplate?.createdAt : undefined,
        name: nameValidation.value,
        templateId: options.templateId,
        platform: options.platform,
        uploads,
        colors: options.colors,
        candidateSelections: options.candidateSelections,
        bubbleEdits: { geometry: options.bubbleGeometry, markers: options.bubbleMarkers, insets: options.bubbleInsets, stretch: options.bubbleStretch, flipX: options.bubbleFlipX },
        bubbleDesigns: options.bubbleDesigns,
        bubbleDecorationSources: options.bubbleDecorationSources,
        roleDraft: options.getRoleDraft?.({ uploads }),
        sourceSystemTemplateBundleId: originBundleId,
      });
      options.setSourceSystemTemplateBundleId(savedTemplate.sourceSystemTemplateBundleId ?? null);
      options.setActiveUserTemplate({ id: savedTemplate.id, name: savedTemplate.name, createdAt: savedTemplate.createdAt });
      persistEditorSession(options.mode, { templateId: savedTemplate.templateId, platform: savedTemplate.platform, userTemplateId: savedTemplate.id, editMode: options.mode });
      options.setSaveDialogOpen(false);
      options.setNotice({ tone: "success", message: `${savedTemplate.name} 템플릿을 이 브라우저에 저장했습니다.` });
      options.onTemplateSaved?.();
      trackAnalyticsEvent("template_save_completed", { save_mode: options.saveMode, platform: options.platform });
    } catch (error) {
      console.error(error);
      options.setNotice({ tone: "error", message: "내 템플릿 저장 중 오류가 발생했습니다. 브라우저 저장소 권한을 확인하세요." });
    } finally {
      setIsSavingTemplate(false);
    }
  }, [options]);

  const saveSystemTemplate = useCallback(async () => {
    if (!options.isAdminMode) {
      options.setSystemSaveDialogOpen(false);
      options.setNotice({ tone: "warning", message: "일반 사용자 이미지는 브라우저 저장소에만 저장됩니다. 시스템 템플릿 저장은 관리자 전용입니다." });
      return;
    }

    const title = options.systemTitle.trim();
    const titleValidation = validateTemplateName(title);
    if (titleValidation.error && title !== options.activeSystemTemplate?.title) {
      options.setNotice({ tone: "error", message: titleValidation.error });
      return;
    }

    try {
      setIsSavingSystemTemplate(true);
      options.setNotice({ tone: "info", message: "시스템 템플릿을 저장하는 중입니다." });
      const uploads = await options.ensureSystemTemplateUploadsHydrated();
      const baseline = options.activeSystemTemplate?.roleMerge?.editorBaseline;
      const bundleId = options.activeSystemTemplate?.bundleId;
      const roleAuthorityAllowed = isAdminRoleAuthorityEnabled() && (options.isAdminMode || (isRoleDraftReadEnabled() && isSystemTemplateSwitchEnabled()));
      const editorRoleDraft = roleAuthorityAllowed && baseline ? options.getRoleDraft?.({ uploads }) : undefined;
      let roleResult: SystemRoleSaveResult | undefined;
      setSystemRoleSaveError(null);
      const savedTemplate = await systemTemplateRepository.save({
        id: editorRoleDraft ? options.activeSystemTemplate?.roleMerge?.variantIds[options.platform] ?? options.activeSystemTemplate?.id : options.activeSystemTemplate?.id,
        bundleId: options.activeSystemTemplate?.bundleId ?? options.systemTemplateBundleId ?? undefined,
        createdAt: options.activeSystemTemplate?.createdAt,
        title: titleValidation.value,
        legacyTitle: options.activeSystemTemplate?.title,
        description: options.systemDescription.trim() || undefined,
        // Keep the system variant tied to the template the editor actually
        // loaded. Hard-coding "basic" silently corrupts future base templates.
        baseTemplateId: options.templateId,
        platform: options.platform,
        status: options.systemStatus,
        visibility: options.systemVisibility,
        pricingType: options.systemPricingType,
        priceAmount: options.systemPricingType === "paid" ? Number(options.systemPriceAmount) || 0 : undefined,
        creditCost: options.systemPricingType === "credit" ? Number(options.systemCreditCost) || 0 : undefined,
        tags: options.systemTags.split(",").map((tag) => tag.trim()).filter(Boolean),
        ...(editorRoleDraft && baseline ? { editorRoleDraft, editorBaseline: baseline, onSaveResult: (result: SystemRoleSaveResult) => { roleResult = result; roleResultBundle.current = bundleId; setSystemRoleSaveResult(result); }, ...(bundleId && roleResultBundle.current === bundleId && systemRoleSaveResult?.partial.failed.length ? { propagateRoles: [...new Set(systemRoleSaveResult.partial.failed.flatMap(failure => failure.roles))] } : {}) } : {}),
        ...(editorRoleDraft ? { confirmRoleChanges: (changes: { platform: ThemePlatform; role: string }[]) => new Promise<boolean>(resolve => { confirmation.current = resolve; setRoleChanges(changes); }) } : {}),
        overrides: {
          colors: options.colors,
          uploads,
          candidateSelections: options.candidateSelections,
          bubbleEdits: { geometry: options.bubbleGeometry, markers: options.bubbleMarkers, insets: options.bubbleInsets, stretch: options.bubbleStretch, flipX: options.bubbleFlipX, designs: options.bubbleDesigns },
        },
      });
      options.setActiveSystemTemplate({
        ...(options.activeSystemTemplate?.roleMerge && editorRoleDraft && baseline ? { roleMerge: { ...options.activeSystemTemplate.roleMerge, editorBaseline: roleResult ? advanceBaseline(baseline, editorRoleDraft, roleResult.appliedRoles) : baseline } } : {}),
        id: savedTemplate.id,
        bundleId: savedTemplate.bundleId ?? savedTemplate.id,
        title: savedTemplate.title,
        description: savedTemplate.description,
        tags: savedTemplate.tags,
        status: savedTemplate.status,
        visibility: savedTemplate.visibility,
        pricingType: savedTemplate.pricingType,
        priceAmount: savedTemplate.priceAmount,
        creditCost: savedTemplate.creditCost,
        createdAt: savedTemplate.createdAt,
      });
      options.setSystemTemplateBundleId(savedTemplate.bundleId ?? savedTemplate.id);
      persistEditorSession(options.mode, {
        templateId: savedTemplate.baseTemplateId,
        platform: savedTemplate.platform,
        systemTemplateId: savedTemplate.id,
        systemTemplateBundleId: savedTemplate.bundleId ?? savedTemplate.id,
        editMode: options.mode,
      });
      options.setSystemSaveDialogOpen(false);
      const result = roleResult as SystemRoleSaveResult | undefined;
      const messages = [result?.partial.failed.length ? `일부 저장 실패: ${result.partial.failed.map(f => `${f.platform}: ${f.roles.join(", ")}`).join(" / ")}. 다시 저장해 주세요.` : "", result?.roleDraftStale ? "정본 갱신에 실패했습니다. 다시 저장해 주세요." : "", result?.previewStale?.length ? `미리보기 갱신 실패: ${result.previewStale.join(", ")}. 다시 저장해 주세요.` : "", result?.skipped.length ? `저장하지 못한 변경: ${result.skipped.map(describeSkipped).join(", ")}` : ""].filter(Boolean);
      options.setNotice(messages.length ? { tone: "warning", message: messages.join(" "), persistent: true } : { tone: "success", message: `${savedTemplate.title} 시스템 템플릿을 저장했습니다.` });
      if (!result || (result.ok && !result.skipped.length && !result.roleDraftStale && !result.previewStale?.length)) options.onTemplateSaved?.();
      trackAnalyticsEvent("template_save_completed", { save_mode: "system", platform: options.platform });
    } catch (error) {
      if (error instanceof RoleAuthorityCancelledError) { options.setNotice(null); return; }
      console.error(error);
      setSystemRoleSaveError(error);
      options.setNotice({ tone: "error", persistent: true, message: error instanceof RoleAuthorityConflictError ? "다른 곳에서 바뀌었습니다. 다시 불러온 뒤 저장해 주세요." : error instanceof RoleAuthorityUnsupportedEditError ? `저장할 수 없는 변경: ${error.skipped.map(describeSkipped).join(", ")}` : "시스템 템플릿 저장 중 오류가 발생했습니다." });
    } finally {
      setIsSavingSystemTemplate(false);
    }
  }, [options]);

  return { isSavingSystemTemplate, isSavingTemplate, saveCurrentTemplate, saveSystemTemplate, systemRoleSaveResult, systemRoleSaveError, roleChanges, resolveRoleChanges };
}

function advanceBaseline(baseline: RoleDraft, draft: RoleDraft, roles: string[]): RoleDraft {
  const next = structuredClone(baseline);
  const maps = (value: RoleDraft) => [value.colors, value.selections, value.uploads, value.remoteUploadRefs, value.bubble.geometry, value.bubble.flipX, value.bubble.designs, value.bubble.decorationSources, value.bubble.legacy ?? {}] as Record<string, unknown>[];
  const target = maps(next), source = maps(draft);
  for (let i = 0; i < target.length; i++) for (const role of roles) {
    if (Object.hasOwn(source[i], role)) target[i][role] = source[i][role]; else delete target[i][role];
  }
  return next;
}
