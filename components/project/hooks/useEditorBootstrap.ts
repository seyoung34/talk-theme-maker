"use client";
import { useAppChannel } from "@/components/runtime/AppChannelProvider";
import { getPersistenceNotice } from "@/lib/theme/project/persistenceNotice";
import { adminTemplateMergeMessage } from "../systemTemplateMergeNotice";

import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import { clearTemplateStart } from "../templateStartUrl";
import { clearUrlAiJobId, readUrlAiJobId } from "@/components/project/aiJobUrl";
import { decideEntry, entryPolicy, restoredVersion, savedAiJobToRestore, templateAttempt } from "../editorEntryDecision";
import { persistEditorSession, takeTemplateStartPayload, type TakenTemplateStart } from "@/components/project/editorSession";
import { clearAutosaveDraft, readAutosaveDraft, type EditorAutosaveDraft } from "@/lib/theme/project/autosaveDraft";
import type { ActiveSystemTemplate, EditorRestoredState, InitialLoadState, ProjectNotice } from "@/components/project/editorTypes";
import { metadataFromSystemTemplate } from "@/components/project/systemTemplateMetadata";
import { navigationForStartScreen } from "@/components/project/startScreenNavigation";
import { getInitialPreviewSlotIds, planSystemTemplatePreview } from "@/components/project/initialPreviewSlots";
import type { PreparedPreviewSlots } from "@/components/project/previewSlotHydration";
import { claimTemplateStartHandoff, commitTemplateStartHandoff, releaseTemplateStartHandoff, watchAuthChange, type ClaimedTemplateStart } from "@/components/project/templateStartHandoff";
import { createInitialThemeDraft, normalizeThemeDraft, getSystemVariantIdForPlatform, type SystemTemplateRoleMerge, type ThemeDraft } from "@/lib/theme/project/draft";
import type { SlotUploads } from "@/components/project/projectModel";
import type { RemoteSlotUploads } from "@/lib/theme/systemTemplates";
import { systemTemplateRepository } from "@/lib/theme/systemTemplates";
import { convertSystemTemplateOverridesByRole } from "@/lib/theme/systemTemplates/roleOverrides";
import { isDescriptionPickedByUser, normalizeLegacyColorOverrides, normalizeLegacyThemeDraft } from "@/lib/theme/project/legacyOverrides";
import { clearRecoveryDraft, readRecoveryDraft, type RecoveryExportOptions } from "@/lib/theme/project/recoveryDraft";
import { getUserTemplate } from "@/lib/theme/userTemplates";
import { restoreTemplateAiProject } from "@/lib/theme/engineResult/restoreTemplateAiProject";
import { isAdminRoleAuthorityEnabled, isSystemTemplateSwitchEnabled, resolveRecordDraft, userTemplateRecordToThemeDraft, type WithSideRoleDraft } from "@/lib/theme/role/persistence";
import { createRoleDraftFromView, prepareRestoredEditorState } from "@/lib/theme/role/editorState";
import type { RoleDraft } from "@/lib/theme/role/projection";
import { mergeSystemVariantViews, systemVariantToThemeDraft } from "@/lib/theme/role/systemVariantMerge";
import type { SystemTemplateMetadataRecord } from "@/lib/theme/systemTemplates/types";
import { hydrateCatalogPreviewUrls } from "@/lib/theme/project/catalogPreviewHydration";
import { getThemeSlots, getThemeTemplate, type ThemeStartPayload } from "@/lib/theme/templates";
import { normalizeSourceSystemTemplateBundleId } from "@/lib/theme/templateOrigin";
import type { ThemePlatform } from "@/lib/theme/types";

type UseEditorBootstrapOptions = {
  onTemplateAiRestored?: (templateId: string, project: import("@/lib/theme/engineResult/aiProject").AiProjectState) => boolean | void;
  /** 그 내 템플릿이 아직 편집 중인가. 다른 작업으로 넘어간 뒤의 지연 결과·재시도를 버리는 데 쓴다. */
  isActiveUserTemplate?: (templateId: string) => boolean;
  /** AI 패널의 로딩·재시도 표시를 연다. 받은 결과는 이 세션으로 넘겨 다시 받지 않는다. */
  beginAiRestore?: (jobId: string, retry: () => void) => import("./useAiJob").AiRestoreSession;
  enabled?: boolean;
  hydratePreviewUploads: (uploadRefs: RemoteSlotUploads, slotIds: string[], onProgress: (completed: number, total: number) => void, prepared?: PreparedPreviewSlots) => Promise<SlotUploads>;
  mode: "user" | "admin";
  /**
   * 복원 결과를 편집기에 한 번에 넘긴다. 신규 시작·자동 저장·복구·내 템플릿·시스템 템플릿이 모두 이 콜백 하나로 끝난다.
   * 시스템 템플릿처럼 오래 걸리는 경로는 먼저 시작 상태를 한 번, 불러온 뒤 완성된 상태를 한 번 넘긴다.
   */
  onRestored: (state: EditorRestoredState) => void;
  onRecoveryRestored: (options: RecoveryExportOptions) => void;
  /** 자동 저장 초안이 있을 때 이어할지 사용자에게 묻는다. 답을 받기 전에는 부트스트랩이 진행되지 않는다. */
  requestAutosaveDecision: (record: EditorAutosaveDraft) => Promise<"resume" | "replace">;
  /**
   * 시작 상태가 확정된 뒤 자동 저장을 켠다. 확정 전에 저장하면 사용자가 답하기 전에 레코드를 덮어쓴다.
   * `startsNewWork`면 남아 있는 최근 작업을 첫 수정이 저장될 때 새 작업으로 교체한다.
   */
  onAutosaveArmed: (expectedUpdatedAt: number | null, startsNewWork?: boolean) => void;
  /**
   * 빈 기본 상태가 준비됐으니 이 AI 작업의 결과를 불러와 적용한다. 그때까지 로딩 화면을 유지하고, `ready`와 오류 표시는 받는 쪽이 정한다.
   * `replacesRecentWork`면 적용한 것만으로 최근 작업을 덮어쓰지 않는다.
   */
  onUrlStart?: (payload: ThemeStartPayload) => void;
  onAiJobStart?: (jobId: string, options: { replacesRecentWork: boolean }) => void;
  onAutosaveRestored: () => void;
  resumeToken: string | null;
  setInitialLoadState: Dispatch<SetStateAction<InitialLoadState>>;
  setNotice: Dispatch<SetStateAction<ProjectNotice | null>>;
  /**
   * 편집기 상태의 정본(`RoleDraft`)을 읽는 플래그. 꺼져 있으면 `EditorRestoredState.roleDraft`를 만들지 않고
   * 시스템 템플릿의 반대 플랫폼 variant도 합치지 않는다(그 경우 전부 지금과 같다).
   */
  roleDraftEnabled?: boolean;
  /** 반대 variant 조회·수화·합침을 기다릴 최대 시간(ms). 넘기면 이 variant만 연다. 테스트가 줄여 쓴다. */
  systemVariantTimeoutMs?: number;
};

/** 시스템 템플릿의 반대 플랫폼 variant를 읽어 합치는 데 기다리는 기본 시간. 넘기면 합치지 않고 이 variant만 연다. */
export const defaultSystemVariantTimeoutMs = 8000;

export function useEditorBootstrap({
  enabled = true,
  hydratePreviewUploads,
  mode,
  onRestored,
  onTemplateAiRestored,
  beginAiRestore,
  isActiveUserTemplate,
  onRecoveryRestored,
  requestAutosaveDecision,
  onAutosaveArmed,
  onAutosaveRestored,
  onUrlStart,
  onAiJobStart,
  resumeToken,
  setInitialLoadState,
  setNotice,
  roleDraftEnabled = false,
  systemVariantTimeoutMs = defaultSystemVariantTimeoutMs,
}: UseEditorBootstrapOptions) {
  const { channel } = useAppChannel();
  const templateMissingRef = useRef("");
  templateMissingRef.current = getPersistenceNotice(channel).templateMissing;
  // 일회성 요청은 저장소에서 한 번만 꺼낼 수 있다. Strict Mode가 effect를 다시 실행해도 시작 상태를 확정하기
  // 전이면 같은 요청(replace 결정 포함)을 이어서 쓴다. 확정한 뒤의 재실행은 기존처럼 세션 사본을 읽는다.
  const pendingStartRef = useRef<{ mode: "user" | "admin"; payload: TakenTemplateStart } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let restoreSession: import("./useAiJob").AiRestoreSession | undefined;
    const policy = entryPolicy(mode);
    let handoffId: string | undefined;
    // 부트스트랩이 끝나고 자동 저장을 켤 때 넘길 기준선. 이어받은 경우에만 값이 생긴다.
    let autosaveExpectedUpdatedAt: number | null = null;
    let deferredReplacement = false;

    // 알 수 없는 더 높은 schema로 저장된 레코드(읽기 플래그가 켜진 경우만). 읽지 않고 레코드도 건드리지 않는다.
    const unsupportedSchemaNotice = { tone: "error", message: "더 새로운 버전에서 저장된 편집 내용이라 열 수 없어요. 저장된 내용은 그대로 남아 있어요." } as const;

    const applyAutosave = async (record: WithSideRoleDraft<EditorAutosaveDraft>): Promise<boolean> => {
      const keepsPickedDescription = isDescriptionPickedByUser({ mode, fromSystemTemplate: Boolean(record.source.activeSystemTemplate && !record.source.activeUserTemplate), setBy: record.draft.setBy });
      const restored = resolveRecordDraft({ keepsPickedDescription, platform: record.source.platform, templateId: record.source.templateId, draft: record.draft, schema: record.schema, roleDraft: record.roleDraft, mirrorSig: record.mirrorSig, sideRoleDraft: record.sideRoleDraft });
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
      // 저장 전 입력값이 남아 있으면 마지막으로 저장된 값보다 우선한다. 복원의 목적이 그쪽이다.
      const systemTemplate = record.source.activeSystemTemplate;
      const systemTemplateMetadata = record.editor.systemTemplateMetadata ?? (systemTemplate ? metadataFromSystemTemplate(systemTemplate) : undefined);
      onRestored({
        templateId: record.source.templateId,
        platform: record.source.platform,
        draft: normalizeLegacyThemeDraft(record.source.platform, record.source.templateId, prepared.draft, { keepsPickedDescription }),
        ...(roleDraftEnabled ? { roleDraft: prepared.roleDraft } : {}),
        navigation: { activeSection: record.editor.activeSection, activeGroup: record.editor.activeGroup, selectedSlotId: record.editor.selectedSlotId },
        projectName: record.source.templateName,
        activeUserTemplate: record.source.activeUserTemplate ?? null,
        // 복구 초안에는 서버 기준선이 없으므로 기존 저장 경로만 사용한다.
        activeSystemTemplate: withoutEditorBaseline(record.source.activeSystemTemplate),
        systemTemplateBundleId: record.source.systemTemplateBundleId ?? record.source.activeSystemTemplate?.bundleId ?? null,
        // 필드가 없는 기존 자동 저장은 출처 미기록이다. 다른 상태에서 추정해 채우지 않는다.
        sourceSystemTemplateBundleId: normalizeSourceSystemTemplateBundleId(record.source.sourceSystemTemplateBundleId),
        ...(systemTemplateMetadata ? { systemTemplateMetadata } : {}),
        aiProject: record.aiProject ?? null,
      });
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
      setNotice({ tone: "success", message: "이전 편집을 이어서 열었어요" });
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
            const keepsPickedDescription = isDescriptionPickedByUser({ mode, fromSystemTemplate: Boolean(recovery.editor.activeSystemTemplate && !recovery.editor.activeUserTemplate), setBy: recovery.roleDraft?.setBy });
            const restored = resolveRecordDraft({ keepsPickedDescription, platform: recovery.editor.platform, templateId: recovery.editor.templateId, draft: recovery.draft, schema: recovery.schema, roleDraft: recovery.roleDraft, mirrorSig: recovery.mirrorSig, sideRoleDraft: recovery.sideRoleDraft });
            // 읽지 못하면 아래 catch의 "복원하지 못했습니다" 안내로 이어진다. 레코드는 그대로 둔다.
            if (!restored.ok) throw new Error(`unsupported recovery schema ${restored.schema}`);
            const prepared = await prepareRestoredEditorState(restored, recovery.editor.platform, recovery.editor.templateId, hydrateCatalogPreviewUrls);
            if (!active) return;
            onRestored({
              templateId: recovery.editor.templateId,
              platform: recovery.editor.platform,
              draft: normalizeLegacyThemeDraft(recovery.editor.platform, recovery.editor.templateId, prepared.draft, { keepsPickedDescription }),
              ...(roleDraftEnabled ? { roleDraft: prepared.roleDraft } : {}),
              navigation: { activeSection: recovery.editor.activeSection, activeGroup: recovery.editor.activeGroup, selectedSlotId: recovery.editor.selectedSlotId },
              projectName: null,
              activeUserTemplate: recovery.editor.activeUserTemplate ?? null,
              activeSystemTemplate: withoutEditorBaseline(recovery.editor.activeSystemTemplate),
              systemTemplateBundleId: recovery.editor.systemTemplateBundleId ?? recovery.editor.activeSystemTemplate?.bundleId ?? null,
              sourceSystemTemplateBundleId: normalizeSourceSystemTemplateBundleId(recovery.editor.sourceSystemTemplateBundleId),
              ...(recovery.editor.activeSystemTemplate ? { systemTemplateMetadata: metadataFromSystemTemplate(recovery.editor.activeSystemTemplate) } : {}),
              aiProject: recovery.aiProject ?? null,
            });
            setInitialLoadState({ status: "ready" });
            if (mode === "user") clearTemplateStart();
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

      // 복구가 끝나기 전에는 우선순위가 낮은 시작 요청으로 세션을 덮어쓰지 않는다.
      const start = pendingStartRef.current?.mode === mode ? pendingStartRef.current.payload : takeTemplateStartPayload(mode, policy.readUrlJob ? readUrlAiJobId() : null);
      handoffId = start?.handoffId;
      pendingStartRef.current = start && !start.fromSession ? { mode, payload: start } : null;

      // 관리자 시스템 템플릿 편집(`/admin/edit`)은 명시적 저장만 사용한다.
      // 로컬 IndexedDB 자동저장 복원은 서버 기준선(`editorBaseline`)을 잃게 하고 의도치 않은 초안을 되살리므로 비활성화한다.
      const autosave = policy.autosave === "clear"
        ? (void clearAutosaveDraft(mode).catch(() => undefined), null)
        : await readAutosaveDraft(mode).catch((error) => {
            console.error(error);
            return null;
          });
      if (!active) return;
      const input = { mode, start, autosave };
      let entry = decideEntry(input);
      if (entry.source === "prompt") {
        setInitialLoadState(createInitialLoadProgress("이전 편집 내용을 확인하는 중입니다.", 0, 1));
        const answer = await requestAutosaveDecision(entry.record);
        if (!active) return;
        entry = decideEntry({ ...input, answer });
      }
      if (entry.source === "autosave") {
        if (entry.clearAiJob) { clearUrlAiJobId(); clearTemplateStart(); }
        // 읽을 수 없는 새 스키마는 기준선을 null로 유지해 덮어쓰기를 막는다.
        autosaveExpectedUpdatedAt = restoredVersion(entry.expectedUpdatedAt, await applyAutosave(entry.record));
        return;
      }
      if (entry.source !== "template") {
        setInitialLoadState({ status: "ready" });
        return;
      }

      const { payload } = entry;
      autosaveExpectedUpdatedAt = entry.expectedUpdatedAt;
      deferredReplacement = entry.deferredReplacement;
      if (!resumeToken) void clearRecoveryDraft(mode).catch((error) => console.error(error));
      const requiresSystemTemplateLoad = Boolean((payload.urlTemplate && payload.urlTemplate !== "basic") || payload.systemTemplateId || (payload.sourceSystemTemplateId && payload.systemTemplateBundleId));
      // 내 템플릿도 최종 초안을 적용할 때까지 ready를 미룬다. 먼저 열면 기본 테마가 잠깐 보인다.
      setInitialLoadState(payload.aiJobId ? { status: "loading", message: "AI 테마를 불러오는 중이에요." } : requiresSystemTemplateLoad
        ? createInitialLoadProgress("템플릿 정보를 확인하는 중입니다.", 0, 3)
        : payload.userTemplateId ? { status: "loading", message: "내 템플릿을 불러오는 중입니다." } : { status: "ready" });
      // 탭 잠금과 복원 결정을 모두 지난 새 시작에서만 준비물을 빌린다.
      const handoff = handoffId ? claimTemplateStartHandoff(handoffId, mode, payload) : null;
      const initialDraft = createInitialThemeDraft(payload.platform, payload.templateId);
      // 새 작업은 이전 작업의 숨겨진 role·출처를 이어받지 않는다. 읽기 플래그가 켜져 있으면 정본도 이 초안에서 새로 만든다.
      // 내 템플릿을 불러오는 경로만 아래에서 레코드 값으로 채운다.
      onRestored({
        templateId: payload.templateId,
        platform: payload.platform,
        draft: initialDraft,
        ...(roleDraftEnabled ? { roleDraft: createRoleDraftFromView(initialDraft, payload.platform, payload.templateId) } : {}),
        navigation: payload.focus === "bubble"
          ? { activeSection: "chatroom", activeGroup: "bubbles", selectedSlotId: undefined }
          : navigationForStartScreen(handoff?.screenId, payload.platform),
        projectName: null,
        activeUserTemplate: null,
        activeSystemTemplate: null,
        systemTemplateBundleId: payload.systemTemplateBundleId ?? null,
        sourceSystemTemplateBundleId: null,
        ...(payload.aiJobId ? { aiProject: null } : {}),
      });
      if (payload.aiJobId) {
        clearTemplateStart();
        onAiJobStart?.(payload.aiJobId, { replacesRecentWork: deferredReplacement });
        return;
      }

      if (payload.urlTemplate === "basic") {
        persistEditorSession(mode, { templateId: "basic", platform: payload.platform, editMode: mode });
        clearTemplateStart();
        onUrlStart?.(payload);
        return;
      }

      for (let restarts = 0; ; restarts += 1) {
        const attempt = templateAttempt(restarts);
        if (attempt === "error") {
          setInitialLoadState({ status: "error", message: "템플릿을 불러오지 못했습니다.", detail: "불러오는 동안 로그인 상태가 바뀌었습니다. 다시 시도하거나 기본 템플릿으로 시작할 수 있습니다." });
          return;
        }
        let authChanged = false;
        const stopAuthWatch = watchAuthChange(() => { authChanged = true; });
        // 폐기된 준비물은 다음 시도에 넘기지 않는다. 다시 읽는 것은 모두 현재 인증으로 요청한다.
        const attemptHandoff = attempt === "use-handoff" ? handoff : null;
        const outcome = await openSavedTemplate(payload, attemptHandoff, () => authChanged || Boolean(attemptHandoff?.isRevoked())).finally(() => stopAuthWatch?.());
        if (!active || outcome !== "auth-changed") return;
      }
    };

    /**
     * 저장된 템플릿을 읽어 적용한다. 읽는 동안 계정이 바뀌면 이전 계정으로 받은 자료를 적용하지 않고 `"auth-changed"`를 돌려준다.
     * 검사는 await마다가 아니라 적용 직전에 한다. 검사와 `onRestored` 사이에 await를 넣지 않는다.
     */
    const openSavedTemplate = async (payload: ThemeStartPayload, handoff: ClaimedTemplateStart | null, isAuthStale: () => boolean): Promise<"auth-changed" | void> => {
      if (payload.systemTemplateId || payload.urlTemplate) {
        try {
          setInitialLoadState(createInitialLoadProgress("템플릿 정보를 확인하는 중입니다.", 0, 3));
          const prepared = await handoff?.resources.system;
          if (!active) return;
          if (isAuthStale()) return "auth-changed";
          // 갤러리가 본 버전과 다르면 준비물을 버리고 다시 조회한다.
          const reusable = prepared && prepared.record.id === payload.systemTemplateId && prepared.record.updatedAt === handoff?.revision ? prepared : undefined;
          const requestedPlatform = payload.platform;
          const publicOnly = Boolean(payload.urlTemplate || payload.publicOnly);
          const readVariant = async (platform: ThemePlatform) => {
            const variant = await systemTemplateRepository.getVariantMetadataByBundle(payload.urlTemplate!, platform);
            return variant?.status === "published" && variant.visibility === "public" ? variant : null;
          };
          const savedTemplate = payload.urlTemplate
            ? await readVariant(requestedPlatform) ?? await readVariant(requestedPlatform === "ios" ? "android" : "ios")
            : reusable?.record ?? await systemTemplateRepository.getMetadata(payload.systemTemplateId!);
          if (!active) return;
          if (!savedTemplate || (publicOnly && (savedTemplate.status !== "published" || savedTemplate.visibility !== "public"))) {
            if (isAuthStale()) return "auth-changed";
            setInitialLoadState({ status: "error", message: "시스템 템플릿을 찾을 수 없습니다." });
            return;
          }

          if (publicOnly) payload = { ...payload, platform: savedTemplate.platform };
          const { previewSlotIds } = planSystemTemplatePreview(savedTemplate);
          const progressTotal = Math.max(3, previewSlotIds.length + 2);
          setInitialLoadState(createInitialLoadProgress("미리보기 에셋을 준비하는 중입니다.", 1, progressTotal, previewSlotIds.length ? `${previewSlotIds.length}개 핵심 에셋을 불러옵니다.` : "저장된 색상과 기본 에셋으로 미리보기를 준비합니다."));
          const previewUploads = await hydratePreviewUploads(savedTemplate.overrides.uploadRefs, previewSlotIds, (completed, total) => {
            if (!active) return;
            setInitialLoadState(createInitialLoadProgress("미리보기 에셋을 준비하는 중입니다.", 1 + completed, Math.max(3, total + 2), `${completed}/${total}개 에셋 완료`));
          }, ...(reusable ? [reusable.slots] : []));
          if (!active) return;
          const variantDraft = systemVariantToThemeDraft(savedTemplate, previewUploads);
          // 읽기 플래그(`roleDraftEnabled`)와 시스템 템플릿 전환 플래그가 모두 켜져 있으면 같은 bundle의 반대 플랫폼 variant를 함께 읽어
          // role 하나로 합친다(role 모델 3a). 둘 중 하나라도 꺼져 있으면 반대 variant를 조회·수화·합침하지 않는다(이전과 같다).
          // 반대 variant가 없거나 읽기·합치기가 실패하거나 시간이 넘으면 null이다.
          const adminRoleAuthority = mode === "admin" && isAdminRoleAuthorityEnabled();
          let mergeUnavailableReason: string | undefined;
          const merged = roleDraftEnabled && (adminRoleAuthority || isSystemTemplateSwitchEnabled()) && payload.platform === savedTemplate.platform
            ? await mergeCounterpartSystemVariant({
                saved: savedTemplate,
                publicOnly,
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
          if (isAuthStale()) return "auth-changed";
          setInitialLoadState(createInitialLoadProgress("편집 화면을 구성하는 중입니다.", progressTotal - 1, progressTotal));
          // 합친 경우 뷰는 합친 정본의 활성 플랫폼 투영이다(반대 variant가 채운 공통 role 값 포함). 전환은 저장 없이 이 정본을 다시 투영한다.
          // 합치지 못했다면 이 variant만 올리고 반대 플랫폼 role은 비워 둔다. 전환은 "내 템플릿 저장 후"만 된다.
          onRestored({
            templateId: savedTemplate.baseTemplateId,
            platform: payload.platform,
            ...(payload.urlTemplate ? {
              systemTemplateBundleId: savedTemplate.bundleId,
              navigation: payload.focus === "bubble"
                ? { activeSection: "chatroom" as const, activeGroup: "bubbles" as const, selectedSlotId: undefined }
                : navigationForStartScreen(undefined, payload.platform),
            } : {}),
            draft: merged ? merged.view : variantDraft,
            ...(roleDraftEnabled ? { roleDraft: merged ? merged.roleDraft : createRoleDraftFromView(variantDraft, payload.platform, savedTemplate.baseTemplateId) } : {}),
            activeSystemTemplate: { ...(merged ? { roleMerge: merged.roleMerge } : {}), id: savedTemplate.id, bundleId: savedTemplate.bundleId ?? savedTemplate.id, title: savedTemplate.title, description: savedTemplate.description, tags: savedTemplate.tags, status: savedTemplate.status, visibility: savedTemplate.visibility, pricingType: savedTemplate.pricingType, priceAmount: savedTemplate.priceAmount, creditCost: savedTemplate.creditCost, createdAt: savedTemplate.createdAt },
          });
          // 두 플랫폼의 이미지가 다른 것은 정상이다. 사용자에게는 열 때가 아니라 그 차이가 드러나는 플랫폼 전환 때 알린다.
          const mergeMessage = mode === "admin" ? adminTemplateMergeMessage(merged?.roleMerge) : null;
          const adminSingleMessage = adminRoleAuthority && !merged
            ? mergeUnavailableReason === "base-mismatch"
              ? `${savedTemplate.title}의 Android/iOS 기반 템플릿이 달라 단일 플랫폼(${savedTemplate.platform}) 모드로 열렸습니다.`
              : `${savedTemplate.title}의 반대 플랫폼 버전이 없어 단일 플랫폼(${savedTemplate.platform}) 모드로 열렸습니다. 관리자 목록에서 반대 버전을 먼저 추가해 주세요.`
            : null;
          if (payload.urlTemplate) {
            persistEditorSession(mode, {
              templateId: savedTemplate.baseTemplateId, platform: savedTemplate.platform, editMode: mode,
              systemTemplateId: savedTemplate.id, systemTemplateBundleId: savedTemplate.bundleId, publicOnly: true,
            });
            clearTemplateStart();
            onUrlStart?.(payload);
            if (requestedPlatform !== payload.platform) setNotice({ tone: "warning", message: "선택한 기기용 테마가 없어 다른 기기용 테마로 열었어요." });
          }
          const openWarning = mergeMessage ?? adminSingleMessage;
          if (openWarning) setNotice({ tone: "warning", message: openWarning });
          setInitialLoadState({ status: "ready" });
        } catch (error) {
          if (!active) return;
          // 로그아웃으로 거절된 요청일 수 있다. 현재 인증으로 다시 읽은 결과로 판단한다.
          if (isAuthStale()) return "auth-changed";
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
            bubbleBodyStyle: converted.bubbleEdits.bodyStyle,
            bubbleDesigns: converted.bubbleEdits.designs ?? {},
            bubbleDecorationSources: {},
          };
          // 시작 variant를 목표 플랫폼으로 변환한 뷰다. 그 뷰만 올리고 반대 플랫폼 role은 비워 둔다.
          onRestored({
            templateId: sourceTemplate.baseTemplateId,
            platform: payload.platform,
            draft: convertedDraft,
            ...(roleDraftEnabled ? { roleDraft: createRoleDraftFromView(convertedDraft, payload.platform, sourceTemplate.baseTemplateId) } : {}),
            systemTemplateMetadata: metadataFromSystemTemplate(sourceTemplate),
          });
          setInitialLoadState({ status: "ready" });
        } catch (error) {
          console.error(error);
          setInitialLoadState({ status: "error", message: "시스템 템플릿 변환 중 오류가 발생했습니다." });
        }
        return;
      }

      if (!payload.userTemplateId) return;
      try {
        const storedTemplate = await getUserTemplate(payload.userTemplateId);
        if (!active) return;
        if (!storedTemplate) {
          setInitialLoadState({ status: "error", message: "저장한 템플릿을 찾을 수 없습니다.", detail: templateMissingRef.current });
          return;
        }
        // 저장본을 다시 읽어 같은 버전일 때만 갤러리가 쥔 원본을 쓴다. File 객체가 같아야 이미 만든 미리보기 URL을 이어 쓴다.
        const heldTemplate = handoff?.resources.userRecord;
        const savedTemplate = heldTemplate && heldTemplate.id === storedTemplate.id && heldTemplate.createdAt === storedTemplate.createdAt && heldTemplate.updatedAt === storedTemplate.updatedAt
          ? { ...heldTemplate, sideRoleDraft: storedTemplate.sideRoleDraft }
          : storedTemplate;

        const resolved = resolveRecordDraft({ platform: savedTemplate.platform, templateId: savedTemplate.templateId, draft: userTemplateRecordToThemeDraft(savedTemplate), schema: savedTemplate.schema, roleDraft: savedTemplate.roleDraft, mirrorSig: savedTemplate.mirrorSig, sideRoleDraft: savedTemplate.sideRoleDraft });
        if (!resolved.ok) {
          setInitialLoadState({ status: "error", message: "이 템플릿을 열 수 없습니다.", detail: unsupportedSchemaNotice.message });
          return;
        }
        // catalog 참조만 있는 항목은 저장 시 만료되는 preview URL을 떼어 낸다. 사용자 템플릿에는 시스템 템플릿 같은
        // 재수화 경로가 없으므로(`remoteUploadRefs`가 비어 있다) 여기서 `legacyStoragePath`를 다시 서명해 채운다. 없으면 타일과 미리보기가 빈 채로 열린다.
        const startPlatform = payload.useRoleStartPlatform && savedTemplate.roleDraft && resolved.roleDraft ? payload.platform : savedTemplate.platform;
        const prepared = await prepareRestoredEditorState(resolved, startPlatform, savedTemplate.templateId, hydrateCatalogPreviewUrls);
        if (!active) return;
        if (isAuthStale()) return "auth-changed";
        const restoredDraft = normalizeThemeDraft(prepared.draft);
        const normalizedOverrides = normalizeLegacyColorOverrides(startPlatform, restoredDraft.colors, restoredDraft.candidateSelections, {
          templateId: savedTemplate.templateId,
          template: getThemeTemplate(savedTemplate.templateId),
          slots: getThemeSlots(startPlatform),
          keepsPickedDescription: true,
        });
        const restoredViewDraft: ThemeDraft = {
          ...(restoredDraft.themeMode ? { themeMode: restoredDraft.themeMode } : {}),
          ...(restoredDraft.colorSeeds ? { colorSeeds: restoredDraft.colorSeeds } : {}),
          uploads: restoredDraft.uploads,
          remoteUploadRefs: {},
          colors: normalizedOverrides.colors,
          candidateSelections: normalizedOverrides.candidateSelections,
          bubbleGeometry: restoredDraft.bubbleGeometry,
          bubbleMarkers: restoredDraft.bubbleMarkers,
          bubbleInsets: restoredDraft.bubbleInsets,
          bubbleStretch: restoredDraft.bubbleStretch,
          bubbleFlipX: restoredDraft.bubbleFlipX,
          bubbleBodyStyle: restoredDraft.bubbleBodyStyle,
          bubbleDesigns: restoredDraft.bubbleDesigns,
          bubbleDecorationSources: restoredDraft.bubbleDecorationSources,
        };
        onRestored({
          templateId: savedTemplate.templateId,
          platform: startPlatform,
          draft: restoredViewDraft,
          ...(roleDraftEnabled ? { roleDraft: prepared.roleDraft } : {}),
          projectName: null,
          activeUserTemplate: { id: savedTemplate.id, name: savedTemplate.name, createdAt: savedTemplate.createdAt, aiJobId: savedTemplate.aiJobId, aiOrigin: savedTemplate.aiOrigin },
          sourceSystemTemplateBundleId: normalizeSourceSystemTemplateBundleId(savedTemplate.sourceSystemTemplateBundleId),
        });
        setInitialLoadState({ status: "ready" });
        const aiJobId = savedAiJobToRestore(savedTemplate.aiJobId, new URL(window.location.href).searchParams.has("aiJob"));
        if (aiJobId) {
          const isStale = () => !active || isActiveUserTemplate?.(savedTemplate.id) === false;
          const restoreAi = (retry = false) => {
            if (retry && isStale()) {
              restoreSession?.cancel();
              return;
            }
            const session = beginAiRestore?.(aiJobId, () => restoreAi(true));
            restoreSession = session;
            void restoreTemplateAiProject(aiJobId, startPlatform, savedTemplate.templateId, { ...(session ? { signal: session.signal, onFile: session.onFile } : {}), aiOrigin: savedTemplate.aiOrigin }).then(restored => {
              // 그사이 다른 작업으로 넘어갔으면 결과를 버린다.
              if (isStale() || onTemplateAiRestored?.(savedTemplate.id, restored.project) === false) session?.cancel();
              else session?.done(restored);
            }, () => { if (isStale()) session?.cancel(); else session?.fail(); });
          };
          restoreAi();
        }
      } catch (error) {
        if (!active) return;
        if (isAuthStale()) return "auth-changed";
        console.error(error);
        setInitialLoadState({ status: "error", message: "저장한 템플릿을 불러오지 못했습니다.", detail: "저장된 템플릿은 그대로 남아 있습니다. 다시 시도하거나 기본 템플릿으로 시작할 수 있습니다." });
      }
    };

    // 어떤 경로로 끝났든(성공·실패 모두) 시작 상태는 확정됐다. 그 시점의 초안을 기준선으로 자동 저장을 켠다.
    void loadStartedTemplate()
      .catch((error) => console.error(error))
      .finally(() => {
        if (active) {
          pendingStartRef.current = null;
          if (handoffId) commitTemplateStartHandoff(handoffId);
        }
        if (!active) return;
        if (deferredReplacement) onAutosaveArmed(autosaveExpectedUpdatedAt, true);
        else onAutosaveArmed(autosaveExpectedUpdatedAt);
      });
    return () => {
      active = false;
      if (handoffId) releaseTemplateStartHandoff(handoffId);
      // 버려질 복원이 로딩·오류 표시와 전송 차단을 남기지 않게 한다(끝난 세션에는 아무 일도 없다).
      restoreSession?.cancel();
    };
  }, [isActiveUserTemplate, beginAiRestore, enabled, hydratePreviewUploads, mode, onUrlStart, onAiJobStart, onAutosaveArmed, onAutosaveRestored, onRecoveryRestored, onRestored, onTemplateAiRestored,
    requestAutosaveDecision, resumeToken, roleDraftEnabled, setInitialLoadState, setNotice, systemVariantTimeoutMs,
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
  publicOnly,
  activeView,
  hydratePreviewUploads,
  timeoutMs,
  includeEditorBaseline = false,
  useFreshRoleViews = false,
  resilientHydration = false,
  onUnavailable,
}: {
  saved: SystemTemplateMetadataRecord;
  publicOnly: boolean;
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
    if (!other || other.platform !== otherPlatform || (publicOnly && (other.status !== "published" || other.visibility !== "public"))) { onUnavailable?.("missing-counterpart"); return null; }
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

function createInitialLoadProgress(message: string, current: number, total: number, detail?: string): InitialLoadState {
  return { status: "loading", message, detail, current, total };
}
