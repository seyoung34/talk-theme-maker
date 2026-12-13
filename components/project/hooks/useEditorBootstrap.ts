"use client";
import { systemTemplateMergeMessage } from "../systemTemplateMergeNotice";
import type { AiProjectState } from "@/lib/theme/engineResult/aiProject";

import { useEffect, type Dispatch, type SetStateAction } from "react";
import { persistEditorSession, takeTemplateStartPayload } from "@/components/project/editorSession";
import { clearAutosaveDraft, readAutosaveDraft, type EditorAutosaveDraft } from "@/lib/theme/project/autosaveDraft";
import type { ActiveSystemTemplate, ActiveUserTemplate, InitialLoadState, ProjectNotice } from "@/components/project/editorTypes";
import { createInitialThemeDraft, normalizeThemeDraft, getSystemVariantIdForPlatform, type SystemTemplateRoleMerge, type ThemeDraft } from "@/lib/theme/project/draft";
import type { SlotUploads } from "@/components/project/projectModel";
import type { RemoteSlotUploads } from "@/lib/theme/systemTemplates";
import { systemTemplateRepository } from "@/lib/theme/systemTemplates";
import { tabIconPreviewRoles } from "@/lib/theme/systemTemplates/preview";
import { convertSystemTemplateOverridesByRole } from "@/lib/theme/systemTemplates/roleOverrides";
import { normalizeLegacyColorOverrides, normalizeLegacyThemeDraft } from "@/lib/theme/project/legacyOverrides";
import { clearRecoveryDraft, readRecoveryDraft, type RecoveryExportOptions } from "@/lib/theme/project/recoveryDraft";
import { getSelectedSharedSlotEntry } from "@/lib/theme/project/state";
import { getUserTemplate } from "@/lib/theme/userTemplates";
import { isAdminRoleAuthorityEnabled, isSystemTemplateSwitchEnabled, resolveRecordDraft, userTemplateRecordToThemeDraft, type WithSideRoleDraft } from "@/lib/theme/role/persistence";
import { createRoleDraftFromView, prepareRestoredEditorState } from "@/lib/theme/role/editorState";
import type { RoleDraft } from "@/lib/theme/role/projection";
import { mergeSystemVariantViews, systemVariantToThemeDraft } from "@/lib/theme/role/systemVariantMerge";
import type { SystemTemplateMetadataRecord } from "@/lib/theme/systemTemplates/types";
import { hydrateCatalogPreviewUrls } from "@/lib/theme/project/catalogPreviewHydration";
import { getThemeSlots, getThemeTemplate, type ThemeTemplateId } from "@/lib/theme/templates";
import { normalizeSourceSystemTemplateBundleId } from "@/lib/theme/templateOrigin";
import type { ThemePlatform, ThemeResourceRole, ThemeSection, ThemeSlotGroup } from "@/lib/theme/types";

type UseEditorBootstrapOptions = {
  onProjectNameRestore?: (name: string | null) => void;
  onAiProjectRestore?: (ai: AiProjectState | undefined) => void;
  enabled?: boolean;
  hydratePreviewUploads: (uploadRefs: RemoteSlotUploads, slotIds: string[], onProgress: (completed: number, total: number) => void) => Promise<SlotUploads>;
  mode: "user" | "admin";
  onRecoveryRestored: (options: RecoveryExportOptions) => void;
  /** 자동 저장 초안이 있을 때 이어할지 사용자에게 묻는다. 답을 받기 전에는 부트스트랩이 진행되지 않는다. */
  requestAutosaveDecision: (record: EditorAutosaveDraft) => Promise<"resume" | "discard">;
  /** 시작 상태가 확정된 뒤 자동 저장을 켠다. 확정 전에 저장하면 사용자가 답하기 전에 레코드를 덮어쓴다. */
  onAutosaveArmed: (expectedUpdatedAt: number | null) => void;
  onAutosaveRestored: () => void;
  resumeToken: string | null;
  setActiveGroup: Dispatch<SetStateAction<ThemeSlotGroup>>;
  setActiveSection: Dispatch<SetStateAction<ThemeSection>>;
  setActiveSystemTemplate: Dispatch<SetStateAction<ActiveSystemTemplate | null>>;
  setActiveUserTemplate: Dispatch<SetStateAction<ActiveUserTemplate | null>>;
  setInitialLoadState: Dispatch<SetStateAction<InitialLoadState>>;
  setNotice: Dispatch<SetStateAction<ProjectNotice | null>>;
  setPlatform: Dispatch<SetStateAction<ThemePlatform>>;
  setSelectedSlotId: Dispatch<SetStateAction<string | undefined>>;
  setSystemCreditCost: Dispatch<SetStateAction<string>>;
  setSystemDescription: Dispatch<SetStateAction<string>>;
  setSystemPriceAmount: Dispatch<SetStateAction<string>>;
  setSystemPricingType: Dispatch<SetStateAction<"free" | "paid" | "credit">>;
  setSystemStatus: Dispatch<SetStateAction<"draft" | "published" | "archived">>;
  setSystemTags: Dispatch<SetStateAction<string>>;
  setSystemTemplateBundleId: Dispatch<SetStateAction<string | null>>;
  /** 내 템플릿 작업의 시작 시스템 템플릿(집계용 출처). 근거가 없으면 null이다. */
  setSourceSystemTemplateBundleId: Dispatch<SetStateAction<string | null>>;
  setSystemTitle: Dispatch<SetStateAction<string>>;
  setSystemVisibility: Dispatch<SetStateAction<"private" | "public">>;
  setTemplateId: Dispatch<SetStateAction<ThemeTemplateId>>;
  replaceDraft: (draft: ThemeDraft) => void;
  /**
   * 편집기 상태의 정본(`RoleDraft`)을 불러온 값으로 바꾼다. 읽기 플래그가 꺼져 있으면 넘기지 않는다(그 경우 전부 지금과 같다).
   * `replaceDraft`와 같은 시점에 불러야 한다. 반대 플랫폼 role은 값이 비어 있고 시작 선택만 채워진다.
   */
  seedRoleDraft?: (roleDraft: RoleDraft | undefined) => void;
  skipDefaultSelectionReset: () => void;
  /** 반대 variant 조회·수화·합침을 기다릴 최대 시간(ms). 넘기면 이 variant만 연다. 테스트가 줄여 쓴다. */
  systemVariantTimeoutMs?: number;
};

/** 시스템 템플릿의 반대 플랫폼 variant를 읽어 합치는 데 기다리는 기본 시간. 넘기면 합치지 않고 이 variant만 연다. */
export const defaultSystemVariantTimeoutMs = 8000;

export function useEditorBootstrap({
  onAiProjectRestore,
  onProjectNameRestore,
  enabled = true,
  hydratePreviewUploads,
  mode,
  onRecoveryRestored,
  requestAutosaveDecision,
  onAutosaveArmed,
  onAutosaveRestored,
  resumeToken,
  setActiveGroup,
  setActiveSection,
  setActiveSystemTemplate,
  setActiveUserTemplate,
  setInitialLoadState,
  setNotice,
  setPlatform,
  setSelectedSlotId,
  setSystemCreditCost,
  setSystemDescription,
  setSystemPriceAmount,
  setSystemPricingType,
  setSystemStatus,
  setSystemTags,
  setSystemTemplateBundleId,
  setSourceSystemTemplateBundleId,
  setSystemTitle,
  setSystemVisibility,
  setTemplateId,
  replaceDraft,
  seedRoleDraft,
  skipDefaultSelectionReset,
  systemVariantTimeoutMs = defaultSystemVariantTimeoutMs,
}: UseEditorBootstrapOptions) {
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const payload = takeTemplateStartPayload(mode);
    const resumedAfterReload = isPageReload();
    // 부트스트랩이 끝나고 자동 저장을 켤 때 넘길 기준선. 이어받은 경우에만 값이 생긴다.
    let autosaveExpectedUpdatedAt: number | null = null;
    let deferredReplacement = false;

    // 알 수 없는 더 높은 schema로 저장된 레코드(읽기 플래그가 켜진 경우만). 읽지 않고 레코드도 건드리지 않는다.
    const unsupportedSchemaNotice = { tone: "error", message: "더 새로운 버전에서 저장된 편집 내용이라 열 수 없어요. 저장된 내용은 그대로 남아 있어요." } as const;

    const applyAutosave = async (record: WithSideRoleDraft<EditorAutosaveDraft>): Promise<boolean> => {
      const restored = resolveRecordDraft({ platform: record.source.platform, templateId: record.source.templateId, draft: record.draft, schema: record.schema, roleDraft: record.roleDraft, mirrorSig: record.mirrorSig, sideRoleDraft: record.sideRoleDraft });
      if (!restored.ok) {
        // autosaveExpectedUpdatedAt을 갱신하지 않으므로 이후 자동 저장은 stale로 거절되어 이 레코드를 덮어쓰지 않는다.
        setInitialLoadState({ status: "ready" });
        setNotice(unsupportedSchemaNotice);
        return false;
      }
      // 자동 저장은 만료되는 preview URL을 떼고 저장한다. 시스템 템플릿은 `remoteUploadRefs`로
      // 다시 수화되지만 일반 프로젝트에는 그 경로가 없어, 여기서 채우지 않으면 이어하기 직후
      // catalog 타일이 빈 채로 열린다.
      const prepared = await prepareRestoredEditorState(restored, record.source.platform, record.source.templateId, hydrateCatalogPreviewUrls);
      skipDefaultSelectionReset();
      setTemplateId(record.source.templateId);
      setPlatform(record.source.platform);
      setActiveSection(record.editor.activeSection);
      setActiveGroup(record.editor.activeGroup);
      setSelectedSlotId(record.editor.selectedSlotId);
      replaceDraft(normalizeLegacyThemeDraft(record.source.platform, record.source.templateId, prepared.draft));
      seedRoleDraft?.(prepared.roleDraft);
      onProjectNameRestore?.(record.source.templateName);
      setActiveUserTemplate(record.source.activeUserTemplate ?? null);
      // 복구 초안에는 서버 기준선이 없으므로 기존 저장 경로만 사용한다.
      setActiveSystemTemplate(withoutEditorBaseline(record.source.activeSystemTemplate));
      setSystemTemplateBundleId(record.source.systemTemplateBundleId ?? record.source.activeSystemTemplate?.bundleId ?? null);
      // 필드가 없는 기존 자동 저장은 출처 미기록이다. 다른 상태에서 추정해 채우지 않는다.
      setSourceSystemTemplateBundleId(normalizeSourceSystemTemplateBundleId(record.source.sourceSystemTemplateBundleId));
      const systemTemplate = record.source.activeSystemTemplate;
      if (systemTemplate) {
        setSystemTitle(systemTemplate.title);
        setSystemDescription(systemTemplate.description ?? "");
        setSystemTags(systemTemplate.tags.join(", "));
        setSystemStatus(systemTemplate.status);
        setSystemVisibility(systemTemplate.visibility);
        setSystemPricingType(systemTemplate.pricingType);
        setSystemPriceAmount(systemTemplate.priceAmount ? String(systemTemplate.priceAmount) : "");
        setSystemCreditCost(systemTemplate.creditCost ? String(systemTemplate.creditCost) : "");
      }
      // 저장 전 입력값이 남아 있으면 마지막으로 저장된 값보다 우선한다. 복원의 목적이 그쪽이다.
      const metadata = record.editor.systemTemplateMetadata;
      if (metadata) {
        setSystemTitle(metadata.title);
        setSystemDescription(metadata.description);
        setSystemTags(metadata.tags);
        setSystemStatus(metadata.status);
        setSystemVisibility(metadata.visibility);
        setSystemPricingType(metadata.pricingType);
        setSystemPriceAmount(metadata.priceAmount);
        setSystemCreditCost(metadata.creditCost);
      }
      // 다음 새로고침에서 자동 저장을 지웠더라도 같은 템플릿으로 돌아오게 한다.
      persistEditorSession(mode, {
        templateId: record.source.templateId,
        platform: record.source.platform,
        userTemplateId: record.source.activeUserTemplate?.id,
        systemTemplateId: getSystemVariantIdForPlatform(record.source.activeSystemTemplate, record.source.platform),
        systemTemplateBundleId: record.source.systemTemplateBundleId ?? record.source.activeSystemTemplate?.bundleId,
        editMode: mode,
      });
      setInitialLoadState({ status: "ready" });
      setNotice({ tone: "success", message: "저장하지 않았던 편집 내용을 복원했어요." });
      onAiProjectRestore?.(record.aiProject);
      onAutosaveRestored();
      return true;
    };

    const loadStartedTemplate = async () => {
      if (resumeToken) {
        try {
          const recovery = await readRecoveryDraft(mode, resumeToken);
          if (!active) return;
          if (recovery) {
            // 복구 초안도 저장할 때 만료되는 preview URL을 떼어 낸다. 로그인·크레딧 처리를 거쳐
            // 내보내기를 재개하는 경로라 여기서 채우지 않으면 타일과 미리보기가 빈 채로 열린다.
            const restored = resolveRecordDraft({ platform: recovery.editor.platform, templateId: recovery.editor.templateId, draft: recovery.draft, schema: recovery.schema, roleDraft: recovery.roleDraft, mirrorSig: recovery.mirrorSig, sideRoleDraft: recovery.sideRoleDraft });
            // 읽지 못하면 아래 catch의 "복원하지 못했습니다" 안내로 이어진다. 레코드는 그대로 둔다.
            if (!restored.ok) throw new Error(`unsupported recovery schema ${restored.schema}`);
            const prepared = await prepareRestoredEditorState(restored, recovery.editor.platform, recovery.editor.templateId, hydrateCatalogPreviewUrls);
            if (!active) return;
            onAiProjectRestore?.(recovery.aiProject);
            setTemplateId(recovery.editor.templateId);
            setPlatform(recovery.editor.platform);
            setActiveSection(recovery.editor.activeSection);
            setActiveGroup(recovery.editor.activeGroup);
            setSelectedSlotId(recovery.editor.selectedSlotId);
            replaceDraft(normalizeLegacyThemeDraft(recovery.editor.platform, recovery.editor.templateId, prepared.draft));
            seedRoleDraft?.(prepared.roleDraft);
            onProjectNameRestore?.(null);
            setActiveUserTemplate(recovery.editor.activeUserTemplate ?? null);
            setActiveSystemTemplate(withoutEditorBaseline(recovery.editor.activeSystemTemplate));
            setSystemTemplateBundleId(recovery.editor.systemTemplateBundleId ?? recovery.editor.activeSystemTemplate?.bundleId ?? null);
            setSourceSystemTemplateBundleId(normalizeSourceSystemTemplateBundleId(recovery.editor.sourceSystemTemplateBundleId));
            if (recovery.editor.activeSystemTemplate) {
              const systemTemplate = recovery.editor.activeSystemTemplate;
              setSystemTitle(systemTemplate.title);
              setSystemDescription(systemTemplate.description ?? "");
              setSystemTags(systemTemplate.tags.join(", "));
              setSystemStatus(systemTemplate.status);
              setSystemVisibility(systemTemplate.visibility);
              setSystemPricingType(systemTemplate.pricingType);
              setSystemPriceAmount(systemTemplate.priceAmount ? String(systemTemplate.priceAmount) : "");
              setSystemCreditCost(systemTemplate.creditCost ? String(systemTemplate.creditCost) : "");
            }
            setInitialLoadState({ status: "ready" });
            setNotice({ tone: "success", message: "이전 내보내기 준비 작업을 복원했어요. 내용을 확인한 뒤 내보내세요." });
            onRecoveryRestored(recovery.exportOptions);
            // 복구 draft가 더 최신이므로 남아 있던 자동 저장 레코드는 낡은 상태다. 되살아나지 않게 지운다.
            await clearAutosaveDraft(mode).catch((clearError) => console.error(clearError));
            return;
          }
        } catch (error) {
          console.error(error);
          if (!active) return;
          setNotice({ tone: "warning", message: "이전 내보내기 준비 작업을 복원하지 못했습니다. 현재 템플릿으로 계속할 수 있습니다." });
        }
      }

      // 관리자 시스템 템플릿 편집(`/admin/edit`)은 명시적 저장만 사용한다.
      // 로컬 IndexedDB 자동저장 복원은 서버 기준선(`editorBaseline`)을 잃게 하고 의도치 않은 초안을 되살리므로 비활성화한다.
      const autosave = mode === "admin"
        ? (void clearAutosaveDraft(mode).catch(() => undefined), null)
        : await readAutosaveDraft(mode).catch((error) => {
            console.error(error);
            return null;
          });
      if (!active) return;
      if (autosave) {
        // 편집 중 새로고침은 같은 작업을 계속하려는 의도가 명확하다. 이 경우에는
        // "새로 시작" 선택지를 보여 주지 않고 마지막 자동 저장 상태를 바로 복원한다.
        // 반면 새 탭·직접 /edit 진입은 의도를 알 수 없으므로 기존 확인 모달을 유지한다.
        // App Router의 페이지 이동은 문서를 새로 열지 않는다. 따라서 이전에 새로고침했던
        // navigation entry가 /template → /edit 이동 뒤에도 "reload"로 남아 있을 수 있다.
        // 새 템플릿을 명시적으로 고른 payload가 있으면 그 선택이 항상 자동 저장보다 우선한다.
        if (payload?.autosaveAction === "resume" || (!payload && resumedAfterReload)) {
          if (await applyAutosave(autosave)) autosaveExpectedUpdatedAt = autosave.updatedAt;
          return;
        }
        if (payload?.autosaveAction === "replace") {
          // 갤러리에서 이미 새 템플릿 시작을 선택했다. 기존 레코드는 첫 실제 변경이 저장될 때
          // expectedUpdatedAt 조건으로 한 번에 교체하며, 아무것도 바꾸지 않고 나가면 그대로 둔다.
          autosaveExpectedUpdatedAt = autosave.updatedAt;
          deferredReplacement = true;
        } else {
          setInitialLoadState(createInitialLoadProgress("이전 편집 내용을 확인하는 중입니다.", 0, 1));
          const decision = await requestAutosaveDecision(autosave);
          if (!active) return;
          if (decision === "resume") {
            if (await applyAutosave(autosave)) autosaveExpectedUpdatedAt = autosave.updatedAt;
            return;
          }
          await clearAutosaveDraft(mode).catch((error) => console.error(error));
          if (!active) return;
        }
      }

      if (!payload) {
        setInitialLoadState({ status: "ready" });
        return;
      }

      if (!resumeToken) void clearRecoveryDraft(mode).catch((error) => console.error(error));
      const requiresSystemTemplateLoad = Boolean(payload.systemTemplateId || (payload.sourceSystemTemplateId && payload.systemTemplateBundleId));
      setInitialLoadState(requiresSystemTemplateLoad ? createInitialLoadProgress("템플릿 정보를 확인하는 중입니다.", 0, 3) : { status: "ready" });
      setTemplateId(payload.templateId);
      setPlatform(payload.platform);
      setActiveSection("main");
      setActiveGroup("background");
      setSelectedSlotId(undefined);
      const initialDraft = createInitialThemeDraft(payload.platform, payload.templateId);
      replaceDraft(initialDraft);
      // 새 작업은 이전 작업의 숨겨진 role을 이어받지 않는다. 읽기 플래그가 켜져 있으면 정본도 이 초안에서 새로 만든다.
      seedRoleDraft?.(createRoleDraftFromView(initialDraft, payload.platform, payload.templateId));
      onProjectNameRestore?.(null);
      setActiveUserTemplate(null);
      setActiveSystemTemplate(null);
      setSystemTemplateBundleId(payload.systemTemplateBundleId ?? null);
      // 새 작업은 이전 작업의 출처를 이어받지 않는다. 내 템플릿을 불러오는 경로만 아래에서 레코드 값으로 채운다.
      setSourceSystemTemplateBundleId(null);

      if (payload.systemTemplateId) {
        try {
          setInitialLoadState(createInitialLoadProgress("템플릿 정보를 확인하는 중입니다.", 0, 3));
          const savedTemplate = await systemTemplateRepository.getMetadata(payload.systemTemplateId);
          if (!active) return;
          if (!savedTemplate) {
            setInitialLoadState({ status: "error", message: "시스템 템플릿을 찾을 수 없습니다." });
            return;
          }

          skipDefaultSelectionReset();
          const normalizedOverrides = normalizeLegacyColorOverrides(savedTemplate.platform, savedTemplate.overrides.colors, savedTemplate.overrides.candidateSelections, {
            templateId: savedTemplate.baseTemplateId,
            template: getThemeTemplate(savedTemplate.baseTemplateId),
            slots: getThemeSlots(savedTemplate.platform),
          });
          setTemplateId(savedTemplate.baseTemplateId);
          setPlatform(payload.platform);
          const previewSlotIds = getInitialPreviewSlotIds(
            savedTemplate.platform,
            savedTemplate.overrides.uploadRefs,
            normalizedOverrides.candidateSelections,
          );
          const progressTotal = Math.max(3, previewSlotIds.length + 2);
          setInitialLoadState(createInitialLoadProgress("미리보기 에셋을 준비하는 중입니다.", 1, progressTotal, previewSlotIds.length ? `${previewSlotIds.length}개 핵심 에셋을 불러옵니다.` : "저장된 색상과 기본 에셋으로 미리보기를 준비합니다."));
          const previewUploads = await hydratePreviewUploads(savedTemplate.overrides.uploadRefs, previewSlotIds, (completed, total) => {
            if (!active) return;
            setInitialLoadState(createInitialLoadProgress("미리보기 에셋을 준비하는 중입니다.", 1 + completed, Math.max(3, total + 2), `${completed}/${total}개 에셋 완료`));
          });
          if (!active) return;
          const variantDraft = systemVariantToThemeDraft(savedTemplate, previewUploads);
          // 읽기 플래그(`seedRoleDraft` 있음)와 시스템 템플릿 전환 플래그가 모두 켜져 있으면 같은 bundle의 반대 플랫폼 variant를 함께 읽어
          // role 하나로 합친다(role 모델 3a). 둘 중 하나라도 꺼져 있으면 반대 variant를 조회·수화·합침하지 않는다(이전과 같다).
          // 반대 variant가 없거나 읽기·합치기가 실패하거나 시간이 넘으면 null이다.
          const adminRoleAuthority = mode === "admin" && isAdminRoleAuthorityEnabled();
          let mergeUnavailableReason: string | undefined;
          const merged = seedRoleDraft && (adminRoleAuthority || isSystemTemplateSwitchEnabled()) && payload.platform === savedTemplate.platform
            ? await mergeCounterpartSystemVariant({
                saved: savedTemplate,
                activeView: variantDraft,
                hydratePreviewUploads,
                timeoutMs: systemVariantTimeoutMs,
                includeEditorBaseline: adminRoleAuthority || process.env.NEXT_PUBLIC_SYSTEM_ROLE_AUTHORITY_WRITE_ENABLED?.trim() === "1",
                useFreshRoleViews: adminRoleAuthority,
                resilientHydration: adminRoleAuthority,
                onUnavailable: (reason) => { mergeUnavailableReason = reason; },
              })
            : null;
          if (!active) return;
          setInitialLoadState(createInitialLoadProgress("편집 화면을 구성하는 중입니다.", progressTotal - 1, progressTotal));
          if (merged) {
            // 뷰는 합친 정본의 활성 플랫폼 투영이다(반대 variant가 채운 공통 role 값 포함). 전환은 저장 없이 이 정본을 다시 투영한다.
            replaceDraft(merged.view);
            seedRoleDraft?.(merged.roleDraft);
          } else {
            replaceDraft(variantDraft);
            // 합치지 못했다: 이 variant만 올리고 반대 플랫폼 role은 비워 둔다. 전환은 "내 템플릿 저장 후"만 된다.
            seedRoleDraft?.(createRoleDraftFromView(variantDraft, payload.platform, savedTemplate.baseTemplateId));
          }
          setActiveSystemTemplate({ ...(merged ? { roleMerge: merged.roleMerge } : {}), id: savedTemplate.id, bundleId: savedTemplate.bundleId ?? savedTemplate.id, title: savedTemplate.title, description: savedTemplate.description, tags: savedTemplate.tags, status: savedTemplate.status, visibility: savedTemplate.visibility, pricingType: savedTemplate.pricingType, priceAmount: savedTemplate.priceAmount, creditCost: savedTemplate.creditCost, createdAt: savedTemplate.createdAt });
          const mergeMessage = systemTemplateMergeMessage(merged?.roleMerge);
          const adminSingleMessage = adminRoleAuthority && !merged
            ? mergeUnavailableReason === "base-mismatch"
              ? `${savedTemplate.title}의 Android/iOS 기반 템플릿이 달라 단일 플랫폼(${savedTemplate.platform}) 모드로 열렸습니다.`
              : `${savedTemplate.title}의 반대 플랫폼 버전이 없어 단일 플랫폼(${savedTemplate.platform}) 모드로 열렸습니다. 관리자 목록에서 반대 버전을 먼저 추가해 주세요.`
            : null;
          setNotice(mergeMessage ? { tone: "warning", message: mergeMessage } : adminSingleMessage ? { tone: "warning", message: adminSingleMessage } : { tone: "success", message: `${savedTemplate.title} 시스템 템플릿을 불러왔습니다.` });
          setInitialLoadState({ status: "ready" });
        } catch (error) {
          console.error(error);
          setInitialLoadState({ status: "error", message: "시스템 템플릿 에셋을 불러오는 중 오류가 발생했습니다." });
        }
        return;
      }

      if (payload.sourceSystemTemplateId && payload.systemTemplateBundleId) {
        try {
          const sourceTemplate = await systemTemplateRepository.get(payload.sourceSystemTemplateId);
          if (!active) return;
          if (!sourceTemplate) {
            setInitialLoadState({ status: "error", message: "원본 시스템 템플릿을 찾을 수 없습니다." });
            return;
          }

          const baseTemplate = getThemeTemplate(sourceTemplate.baseTemplateId);
          const converted = convertSystemTemplateOverridesByRole({ sourceOverrides: sourceTemplate.overrides, sourceSlots: getThemeSlots(sourceTemplate.platform), targetSlots: getThemeSlots(payload.platform), templateId: sourceTemplate.baseTemplateId, template: baseTemplate });
          skipDefaultSelectionReset();
          setTemplateId(sourceTemplate.baseTemplateId);
          setPlatform(payload.platform);
          const normalizedOverrides = normalizeLegacyColorOverrides(payload.platform, converted.colors, converted.candidateSelections, {
            templateId: sourceTemplate.baseTemplateId,
            template: baseTemplate,
            slots: getThemeSlots(payload.platform),
          });
          const convertedDraft: ThemeDraft = {
            uploads: converted.uploads,
            remoteUploadRefs: {},
            colors: normalizedOverrides.colors,
            candidateSelections: normalizedOverrides.candidateSelections,
            bubbleGeometry: converted.bubbleEdits.geometry ?? {},
            bubbleMarkers: converted.bubbleEdits.markers,
            bubbleInsets: converted.bubbleEdits.insets,
            bubbleStretch: converted.bubbleEdits.stretch,
            bubbleFlipX: converted.bubbleEdits.flipX ?? {},
            bubbleDesigns: converted.bubbleEdits.designs ?? {},
            bubbleDecorationSources: {},
          };
          replaceDraft(convertedDraft);
          // 시작 variant를 목표 플랫폼으로 변환한 뷰다. 그 뷰만 올리고 반대 플랫폼 role은 비워 둔다.
          seedRoleDraft?.(createRoleDraftFromView(convertedDraft, payload.platform, sourceTemplate.baseTemplateId));
          setSystemTitle(sourceTemplate.title);
          setSystemDescription(sourceTemplate.description ?? "");
          setSystemTags(sourceTemplate.tags.join(", "));
          setSystemStatus(sourceTemplate.status);
          setSystemVisibility(sourceTemplate.visibility);
          setSystemPricingType(sourceTemplate.pricingType);
          setSystemPriceAmount(sourceTemplate.priceAmount ? String(sourceTemplate.priceAmount) : "");
          setSystemCreditCost(sourceTemplate.creditCost ? String(sourceTemplate.creditCost) : "");
          setNotice({ tone: "success", message: `${sourceTemplate.title} 시스템 템플릿을 ${payload.platform === "android" ? "Android" : "iOS"} 기준으로 변환했습니다.` });
          setInitialLoadState({ status: "ready" });
        } catch (error) {
          console.error(error);
          setInitialLoadState({ status: "error", message: "시스템 템플릿 변환 중 오류가 발생했습니다." });
        }
        return;
      }

      if (!payload.userTemplateId) return;
      try {
        const savedTemplate = await getUserTemplate(payload.userTemplateId);
        if (!active) return;
        if (!savedTemplate) {
          setNotice({ tone: "warning", message: "저장한 템플릿을 찾을 수 없어 기본 템플릿으로 시작합니다." });
          return;
        }

        const resolved = resolveRecordDraft({ platform: savedTemplate.platform, templateId: savedTemplate.templateId, draft: userTemplateRecordToThemeDraft(savedTemplate), schema: savedTemplate.schema, roleDraft: savedTemplate.roleDraft, mirrorSig: savedTemplate.mirrorSig, sideRoleDraft: savedTemplate.sideRoleDraft });
        if (!resolved.ok) {
          setNotice(unsupportedSchemaNotice);
          return;
        }
        // catalog 참조만 있는 항목은 저장 시 만료되는 preview URL을 떼어 낸다. 사용자 템플릿에는 시스템 템플릿 같은
        // 재수화 경로가 없으므로(`remoteUploadRefs`가 비어 있다) 여기서 `legacyStoragePath`를 다시 서명해 채운다. 없으면 타일과 미리보기가 빈 채로 열린다.
        const startPlatform = payload.useRoleStartPlatform && savedTemplate.roleDraft && resolved.roleDraft ? payload.platform : savedTemplate.platform;
        const prepared = await prepareRestoredEditorState(resolved, startPlatform, savedTemplate.templateId, hydrateCatalogPreviewUrls);
        if (!active) return;
        const restoredDraft = normalizeThemeDraft(prepared.draft);
        skipDefaultSelectionReset();
        const normalizedOverrides = normalizeLegacyColorOverrides(startPlatform, restoredDraft.colors, restoredDraft.candidateSelections, {
          templateId: savedTemplate.templateId,
          template: getThemeTemplate(savedTemplate.templateId),
          slots: getThemeSlots(startPlatform),
        });
        setTemplateId(savedTemplate.templateId);
        setPlatform(startPlatform);
        replaceDraft({
          uploads: restoredDraft.uploads,
          remoteUploadRefs: {},
          colors: normalizedOverrides.colors,
          candidateSelections: normalizedOverrides.candidateSelections,
          bubbleGeometry: restoredDraft.bubbleGeometry,
          bubbleMarkers: restoredDraft.bubbleMarkers,
          bubbleInsets: restoredDraft.bubbleInsets,
          bubbleStretch: restoredDraft.bubbleStretch,
          bubbleFlipX: restoredDraft.bubbleFlipX,
          bubbleDesigns: restoredDraft.bubbleDesigns,
          bubbleDecorationSources: restoredDraft.bubbleDecorationSources,
        });
        seedRoleDraft?.(prepared.roleDraft);
        onProjectNameRestore?.(null);
        setActiveUserTemplate({ id: savedTemplate.id, name: savedTemplate.name, createdAt: savedTemplate.createdAt });
        setSourceSystemTemplateBundleId(normalizeSourceSystemTemplateBundleId(savedTemplate.sourceSystemTemplateBundleId));
        setNotice({ tone: "success", message: `${savedTemplate.name} 템플릿을 불러왔습니다.` });
      } catch (error) {
        console.error(error);
        setNotice({ tone: "error", message: "저장한 템플릿을 불러오는 중 오류가 발생했습니다." });
      }
    };

    // 어떤 경로로 끝났든(성공·실패 모두) 시작 상태는 확정됐다. 그 시점의 초안을 기준선으로 자동 저장을 켠다.
    void loadStartedTemplate()
      .catch((error) => console.error(error))
      .finally(() => {
        if (active && deferredReplacement) {
          setNotice({ tone: "warning", message: "이 템플릿을 변경하면 기존 최근 작업이 새 작업으로 교체됩니다." });
        }
        if (active) onAutosaveArmed(autosaveExpectedUpdatedAt);
      });
    return () => { active = false; };
  }, [onAiProjectRestore, onProjectNameRestore,
    enabled, hydratePreviewUploads, mode, onAutosaveArmed, onAutosaveRestored, onRecoveryRestored,
    requestAutosaveDecision, resumeToken, setActiveGroup, setActiveSection,
    setActiveSystemTemplate, setActiveUserTemplate, setInitialLoadState, setNotice, setPlatform,
    setSelectedSlotId, setSystemCreditCost, setSystemDescription, setSystemPriceAmount, setSystemPricingType,
    setSourceSystemTemplateBundleId, setSystemStatus, setSystemTags, setSystemTemplateBundleId, setSystemTitle, setSystemVisibility, setTemplateId,
    replaceDraft, seedRoleDraft, skipDefaultSelectionReset, systemVariantTimeoutMs,
  ]);
}

/**
 * 시스템 템플릿을 열 때 같은 bundle의 반대 플랫폼 variant를 읽어 활성 variant와 role 하나로 합친다(role 모델 3a).
 * 서버 조회는 `getVariantMetadataByBundle` 한 번(읽기 전용)이고, 반대 variant의 핵심 미리보기 에셋도 같은 방식으로 받아 둔다.
 *
 * 합치지 못하면 `null`이다: 반대 variant 없음, 기반 템플릿이 다름, 조회·수화·합침 실패. 어느 경우도 편집기를 막지 않고
 * 호출하는 쪽이 이 variant만 연다(전환은 기존대로 "내 템플릿 저장 후").
 */
async function mergeCounterpartSystemVariant({
  saved,
  activeView,
  hydratePreviewUploads,
  timeoutMs,
  includeEditorBaseline = false,
  useFreshRoleViews = false,
  resilientHydration = false,
  onUnavailable,
}: {
  saved: SystemTemplateMetadataRecord;
  activeView: ThemeDraft;
  hydratePreviewUploads: UseEditorBootstrapOptions["hydratePreviewUploads"];
  timeoutMs: number;
  includeEditorBaseline?: boolean;
  useFreshRoleViews?: boolean;
  resilientHydration?: boolean;
  onUnavailable?: (reason: "missing-bundle" | "missing-counterpart" | "base-mismatch" | "error") => void;
}): Promise<{ roleDraft: RoleDraft; view: ThemeDraft; roleMerge: SystemTemplateRoleMerge } | null> {
  const bundleId = saved.bundleId;
  if (!bundleId) { onUnavailable?.("missing-bundle"); return null; }
  const otherPlatform: ThemePlatform = saved.platform === "android" ? "ios" : "android";
  const load = async () => {
    const other = await systemTemplateRepository.getVariantMetadataByBundle(bundleId, otherPlatform);
    if (!other || other.platform !== otherPlatform) { onUnavailable?.("missing-counterpart"); return null; }
    if (other.baseTemplateId !== saved.baseTemplateId) { onUnavailable?.("base-mismatch"); return null; }
    const canonical = (useFreshRoleViews || process.env.NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED === "1")
      ? await systemTemplateRepository.getFreshRoleViews(bundleId).catch(() => null)
      : null;
    const validCanonical = canonical?.[saved.platform] && canonical[otherPlatform] ? canonical : null;
    const unhydrated = validCanonical?.[otherPlatform] ?? systemVariantToThemeDraft(other, {});
    const slotIds = getInitialPreviewSlotIds(other.platform, other.overrides.uploadRefs, unhydrated.candidateSelections);
    const uploads = resilientHydration
      ? await Promise.race([
          hydratePreviewUploads(other.overrides.uploadRefs, slotIds, () => {}).catch(() => ({})),
          new Promise<SlotUploads>((resolve) => setTimeout(() => resolve({}), timeoutMs)),
        ])
      : await hydratePreviewUploads(other.overrides.uploadRefs, slotIds, () => {});
    const merge = (active: ThemeDraft, counterpart: ThemeDraft) => mergeSystemVariantViews({
      templateId: saved.baseTemplateId,
      active: { platform: saved.platform, view: active },
      other: { platform: other.platform, view: counterpart },
    });
    let merged;
    try {
      merged = merge(validCanonical?.[saved.platform] ? { ...validCanonical[saved.platform]!, uploads: activeView.uploads } : activeView, { ...unhydrated, uploads });
    } catch {
      merged = merge(activeView, { ...systemVariantToThemeDraft(other, {}), uploads });
    }
    return {
      roleDraft: merged.roleDraft,
      view: merged.view,
      roleMerge: {
        ...(includeEditorBaseline ? { editorBaseline: structuredClone(merged.roleDraft) } : {}),
        variantIds: { [saved.platform]: saved.id, [other.platform]: other.id },
        conflicts: merged.conflicts,
        needsResize: merged.needsResize,
      },
    };
  };
  // 조회·수화가 끝나지 않아도 편집기가 영영 열리지 않으면 안 된다. 시간이 넘으면 이 variant만 연다(늦게 끝난 결과는 버린다).
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      console.warn(`Counterpart system template variant was not ready within ${timeoutMs}ms; opening a single variant.`);
      resolve(null);
    }, timeoutMs);
  });
  try {
    return await Promise.race([load(), timeout]);
  } catch (error) {
    console.error(error);
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function withoutEditorBaseline(template: ActiveSystemTemplate | null | undefined): ActiveSystemTemplate | null {
  if (!template?.roleMerge) return template ?? null;
  return { ...template, roleMerge: { ...template.roleMerge, editorBaseline: undefined } };
}

function isPageReload() {
  if (typeof performance === "undefined") return false;
  const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  return navigation?.type === "reload";
}

function createInitialLoadProgress(message: string, current: number, total: number, detail?: string): InitialLoadState {
  return { status: "loading", message, detail, current, total };
}

/**
 * 편집기를 열기 전에 받아 둘 슬롯. 순서가 곧 우선순위다.
 *
 * 탭 아이콘도 포함한다. 편집기는 친구 화면으로 열리고 그 화면 하단에 탭 바가 그대로 보이므로,
 * 아이콘이 늦게 오면 사용자는 시스템 템플릿이 아니라 기본 아이콘을 첫인상으로 본다. 갤러리 모달은
 * 같은 아이콘을 일부러 뒤로 미루지만(잠깐 보고 닫는 화면이라), 편집기의 첫 화면은 "이 템플릿이
 * 이렇게 생겼다"는 판단 자체가 된다.
 *
 * 공유 그룹 전체를 받지 않는다. 선택 ID는 원격 ref만으로 owner를 찾을 수 있으므로 그 bucket만
 * hydration한다. 선택이 없는 옛 레코드는 프리뷰 해석과 동일하게 자기 bucket의 첫 파일을 쓴다.
 */
export function getInitialPreviewSlotIds(
  platform: ThemePlatform,
  uploadRefs: RemoteSlotUploads,
  candidateSelections: Record<string, string | undefined>,
) {
  const slots = getThemeSlots(platform);
  const roleOrder: ThemeResourceRole[] = [
    "chat_background",
    "main_background",
    "tab_background_image",
    "bubble_me_1",
    "bubble_you_1",
    // 연속 메시지 말풍선(`_2`)도 첫 화면 대상이다. 채팅방 프리뷰의 표본 대화 6개 중 4개가 이
    // 역할을 쓰기 때문에, 빼면 말풍선 그룹을 눌러 on-demand hydration이 돌기 전까지 그 4개만
    // 기본 말풍선으로 남는다 — 사용자에게는 "일부만 반영이 안 된다"로 보인다.
    // 대개 `_1`과 같은 업로드를 선택하므로 owner bucket이 겹쳐 Set에서 합쳐지고, 실제로 늘어나는
    // 요청은 `_2`에 다른 이미지를 쓴 템플릿뿐이다.
    "bubble_me_2",
    "bubble_you_2",
    "profile_image_1",
    ...tabIconPreviewRoles,
  ];
  const slotIds = roleOrder.flatMap((role) => {
    const slot = slots.find((candidate) => candidate.role === role);
    if (!slot) return [];
    const selected = getSelectedSharedSlotEntry(slot, uploadRefs, candidateSelections, slots);
    if (selected) return [selected.ownerSlotId];
    return uploadRefs[slot.id]?.length ? [slot.id] : [];
  });
  return Array.from(new Set(slotIds));
}
