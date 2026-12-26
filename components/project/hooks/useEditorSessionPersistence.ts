"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import { useRouter } from "next/navigation";
import { createEditorSignature, createRoleEditorSignatureCached, createSignatureCache } from "@/components/project/draftSignature";
import { buildEditorSnapshot, toAutosaveInput, toRecoveryInput } from "@/components/project/editorSnapshot";
import { persistEditorSession } from "@/components/project/editorSession";
import type { ActiveSystemTemplate, ActiveUserTemplate, ProjectNotice as Notice } from "@/components/project/editorTypes";
import { useEditorAutosave, type AutosaveArm } from "@/components/project/hooks/useEditorAutosave";
import type { EditorNavigation } from "@/components/project/hooks/useEditorNavigation";
import type { AiProjectState } from "@/lib/theme/engineResult/aiProject";
import type { EditorAutosaveDraft } from "@/lib/theme/project/autosaveDraft";
import { getSystemVariantIdForPlatform, type EditorMode, type EditorSystemTemplateMetadata, type ThemeDraft } from "@/lib/theme/project/draft";
import { saveRecoveryDraft, type RecoveryExportOptions } from "@/lib/theme/project/recoveryDraft";
import type { RoleDraft } from "@/lib/theme/role/projection";
import type { ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";

type Options = {
  mode: EditorMode;
  isAdminMode: boolean;
  /** 부트스트랩이 시작 상태를 확정했는가. 이 시점의 초안이 이탈 경고의 기준선이 된다. */
  loadReady: boolean;
  templateId: ThemeTemplateId;
  platform: ThemePlatform;
  templateName: string;
  activeUserTemplate: ActiveUserTemplate | null;
  activeSystemTemplate: ActiveSystemTemplate | null;
  systemTemplateBundleId: string | null;
  sourceSystemTemplateBundleId: string | null;
  nav: Pick<EditorNavigation, "activeSection" | "activeGroup" | "selectedSlotId">;
  draft: ThemeDraft;
  getDraft: () => ThemeDraft;
  roleDraft: RoleDraft | undefined;
  systemTemplateMetadata: EditorSystemTemplateMetadata | null;
  systemTemplateMetadataInitializedRef: MutableRefObject<boolean>;
  aiProject: AiProjectState | undefined;
  aiProjectRef: MutableRefObject<AiProjectState | undefined>;
  setNotice: Dispatch<SetStateAction<Notice | null>>;
  blockWhileMaterializationPending: () => boolean;
};

/**
 * 저장하지 않은 변경 추적, 자동 저장, 복구 초안을 한 묶음으로 가진다.
 *
 * 저장 형식과 키는 `editorSnapshot`/`autosaveDraft`/`recoveryDraft`가 정하고, 여기서는 언제 쓰는지만 정한다.
 */
export function useEditorSessionPersistence({
  mode, isAdminMode, loadReady, templateId, platform, templateName, activeUserTemplate, activeSystemTemplate, systemTemplateBundleId,
  sourceSystemTemplateBundleId, nav, draft, getDraft, roleDraft, systemTemplateMetadata, systemTemplateMetadataInitializedRef,
  aiProject, aiProjectRef, setNotice, blockWhileMaterializationPending,
}: Options) {
  const router = useRouter();
  const { activeSection, activeGroup, selectedSlotId } = nav;
  // 저장하지 않은 변경 추적. 부트스트랩이 끝난 시점을 기준선으로 잡고, 이후 내용이 달라지면
  // 이탈 경고를 켠다. 내 템플릿으로 저장하면 그 시점을 새 기준선으로 삼는다.
  // 정본이 있으면(읽기 플래그 켬) role 키로 계산해 플랫폼을 바꿔도 서명이 바뀌지 않는다. 없으면 지금과 같은 슬롯 키 서명이다.
  // 정본 서명은 bucket별 캐시로 계산한다. 프레임 단위 편집에서 바뀐 bucket만 다시 직렬화하고, 문자열은 캐시 없는 판과 같다.
  const signatureCacheRef = useRef(createSignatureCache());
  const draftSignature = useMemo(
    () => (roleDraft ? createRoleEditorSignatureCached(roleDraft, systemTemplateMetadata, signatureCacheRef.current) : createEditorSignature(draft, systemTemplateMetadata)),
    [draft, roleDraft, systemTemplateMetadata],
  );
  const draftSignatureRef = useRef(draftSignature);
  draftSignatureRef.current = draftSignature;
  const savedSignatureRef = useRef<string | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  // 자동 저장은 부트스트랩이 시작 상태를 확정한 뒤에 켠다. 그 전에 쓰면 사용자가 이어할지
  // 답하기도 전에 기존 레코드를 덮어쓴다.
  const [autosaveArm, setAutosaveArm] = useState<AutosaveArm>({ state: "pending" });
  const [pendingAutosave, setPendingAutosave] = useState<EditorAutosaveDraft | null>(null);
  const autosaveDecisionRef = useRef<((decision: "resume" | "replace") => void) | null>(null);
  const autosaveNoticeRef = useRef<Notice | null>(null);

  const armAutosave = useCallback((expectedUpdatedAt: number | null, startsNewWork = false) => {
    setAutosaveArm({ state: "armed", expectedUpdatedAt, startsNewWork });
  }, []);

  const requestAutosaveDecision = useCallback((record: EditorAutosaveDraft) => {
    setPendingAutosave(record);
    return new Promise<"resume" | "replace">((resolve) => {
      autosaveDecisionRef.current = resolve;
    });
  }, []);

  const answerAutosaveDecision = useCallback((decision: "resume" | "replace") => {
    if (decision === "resume" && isAdminMode && pendingAutosave?.editor.systemTemplateMetadata) {
      systemTemplateMetadataInitializedRef.current = true;
    }
    setPendingAutosave(null);
    const resolve = autosaveDecisionRef.current;
    autosaveDecisionRef.current = null;
    resolve?.(decision);
  }, [isAdminMode, pendingAutosave, systemTemplateMetadataInitializedRef]);

  /** 답하지 않고 대화상자만 닫는다. 대기 중인 결정을 풀면 나가는 동안 새 테마가 열리므로 Promise는 그대로 버린다. */
  const dismissAutosaveDecision = useCallback(() => setPendingAutosave(null), []);

  const handleAutosaveSaved = useCallback(() => {
    persistEditorSession(mode, {
      templateId,
      platform,
      userTemplateId: activeUserTemplate?.id,
      systemTemplateId: getSystemVariantIdForPlatform(activeSystemTemplate, platform),
      systemTemplateBundleId: systemTemplateBundleId ?? activeSystemTemplate?.bundleId,
      editMode: mode,
    });
  }, [activeSystemTemplate, activeUserTemplate, mode, platform, systemTemplateBundleId, templateId]);

  // 활성 플랫폼은 변경 감지(draftSignature)에는 넣지 않지만, 새로고침 뒤에 같은 플랫폼으로 돌아오도록 자동 저장 시점에는 반영한다.
  // `plan` 항목은 결과를 불러올 때 앱이 스스로 덧붙이고 다시 열면 또 만든다. 편집으로 세면 AI 테마를 열어 보기만 해도 이전 최근 작업이 교체된다.
  const aiProjectSignature = useMemo(() => JSON.stringify(aiProject && { ...aiProject, thread: (aiProject.thread ?? []).filter((entry) => entry.kind !== "plan") }), [aiProject]);
  const autosaveSignature = roleDraft ? `${draftSignature}|${platform}` : draftSignature;
  const { status: autosaveStatus, lastSavedAt: autosaveSavedAt, message: autosaveMessage, settled: autosaveSettledOnDevice, isSettled: isAutosaveSettledOnDevice, flushAutosave, resetAutosave, rebaseAutosave } = useEditorAutosave({
    // 관리자 시스템 템플릿 편집은 자동저장하지 않고 명시적 저장만 허용한다.
    arm: isAdminMode ? { state: "pending" } : autosaveArm,
    mode,
    draftSignature: `${autosaveSignature}|${templateName}|${aiProjectSignature}`,
    getSnapshot: () => toAutosaveInput(buildEditorSnapshot({
      mode, templateId, platform, templateName, activeUserTemplate, activeSystemTemplate, systemTemplateBundleId, sourceSystemTemplateBundleId,
      activeSection, activeGroup, selectedSlotId, systemTemplateMetadata, draft, roleDraft, aiProject: aiProjectRef.current,
    })),
    onSaved: handleAutosaveSaved,
  });

  // 지금 초안이 자동 저장 레코드와 같아 그냥 나가도 잃을 것이 없는가. 자동 저장이 돌지 않는 동안은 변경이 없을 때만 그렇다.
  const usesAutosave = !isAdminMode && autosaveArm.state === "armed";
  const autosaveSettled = usesAutosave ? autosaveSettledOnDevice : !hasUnsavedChanges;
  /** 렌더를 기다리지 않는 `autosaveSettled`. 최신 렌더의 함수를 불러야 한다. */
  const isAutosaveSettled = () => (usesAutosave ? isAutosaveSettledOnDevice() : !hasUnsavedChanges);

  // 저장 실패·다중 탭 충돌은 조용히 넘기면 사용자가 저장되고 있다고 오해한다.
  // 성공 알림과 같이 2.5초 만에 사라지면 자리를 비운 사이에 놓치므로 직접 닫을 때까지 남긴다.
  useEffect(() => {
    if (!autosaveMessage) return;
    const notice: Notice = { tone: autosaveStatus === "conflict" ? "warning" : "error", message: autosaveMessage, persistent: true };
    autosaveNoticeRef.current = notice;
    setNotice(notice);
  }, [autosaveMessage, autosaveStatus, setNotice]);

  // 다시 저장에 성공하면 걷는다. 스스로 사라지지 않으므로 띄운 쪽이 지워야 한다.
  // 다른 알림이 이미 덮었으면 건드리지 않도록 객체 동일성으로 확인한다.
  // conflict는 저장이 멈춘 상태라 남긴다. 레코드가 정리돼 저장이 되살아나면(idle) 걷는다.
  useEffect(() => {
    if ((autosaveStatus !== "saved" && autosaveStatus !== "idle") || !autosaveNoticeRef.current) return;
    const restored = autosaveNoticeRef.current;
    autosaveNoticeRef.current = null;
    setNotice((current) => (current === restored ? null : current));
  }, [autosaveStatus, setNotice]);

  const markDraftSaved = useCallback(() => {
    savedSignatureRef.current = draftSignatureRef.current;
    setHasUnsavedChanges(false);
    // 작업이 다른 곳에 안전하게 남았으므로 자동 저장 레코드는 더 들고 있을 이유가 없다.
    resetAutosave();
  }, [resetAutosave]);

  /** 새 작업으로 시작할 때 잃을 것이 없으므로, 상태가 반영되기를 기다리지 않고 이 서명을 바로 기준선으로 삼는다. */
  const resetBaseline = useCallback((signature: string) => {
    savedSignatureRef.current = signature;
    setHasUnsavedChanges(false);
    // 갤러리에서 "새로 시작"을 골랐어도 첫 편집 전까지는 기존 최근 작업을 지우지 않는다.
    rebaseAutosave();
  }, [rebaseAutosave]);

  /**
   * 로딩 화면 뒤에서 초안을 통째로 바꿨다(AI 이력 열기). 다음 렌더의 초안을 기준선으로 삼아, 여는 것만으로 최근 작업이 교체되지 않게 한다.
   * 초안을 바꾸는 setState와 같은 이벤트에서 부른다.
   */
  const rebaseToLoadedDraft = useCallback(() => {
    savedSignatureRef.current = null;
    setHasUnsavedChanges(false);
    rebaseAutosave();
  }, [rebaseAutosave]);

  // 기준선은 부트스트랩이 끝난 뒤에 잡는다. 템플릿을 불러오는 동안의 초안 변경은 사용자 편집이 아니므로 경고 대상이 아니다.
  useEffect(() => {
    if (!loadReady) return;
    if (savedSignatureRef.current === null) {
      savedSignatureRef.current = draftSignature;
      return;
    }
    setHasUnsavedChanges(draftSignature !== savedSignatureRef.current);
  }, [draftSignature, loadReady]);

  // 복구 초안을 남기지 못했을 때의 이동 확인. 답할 때까지 이동하지 않고 편집기에 머문다.
  const [unsavedNavigation, setUnsavedNavigation] = useState<"login" | "credits" | null>(null);
  const cancelUnsavedNavigation = useCallback(() => setUnsavedNavigation(null), []);
  const confirmUnsavedNavigation = useCallback(() => {
    if (!unsavedNavigation) return;
    setUnsavedNavigation(null);
    router.push(unsavedNavigation === "login" ? "/login?returnTo=%2Fedit&reason=export" : "/credits?entry=export_block&returnTo=%2Fedit");
  }, [router, unsavedNavigation]);

  const persistRecoveryThenNavigate = useCallback(async (
    reason: "login_required" | "insufficient_credits",
    destination: "login" | "credits",
    exportOptions: RecoveryExportOptions,
    entry: "export" | "ai" = "export",
  ) => {
    // export dialog 안에서도 붙여넣기 입력이 들어올 수 있다. 복구 초안을 먼저 직렬화하면
    // 아직 materialize되지 않은 File이 빠진 채 이동하므로, pending read 동안에는 이동하지 않는다.
    if (blockWhileMaterializationPending()) return;
    try {
      const recovery = await saveRecoveryDraft(toRecoveryInput(buildEditorSnapshot({
        mode, templateId, platform, templateName: "", activeUserTemplate, activeSystemTemplate, systemTemplateBundleId, sourceSystemTemplateBundleId,
        activeSection, activeGroup, selectedSlotId, systemTemplateMetadata: null, draft: getDraft(), roleDraft, aiProject: aiProjectRef.current,
      }), reason, exportOptions));
      const returnTo = `/edit?resume=${encodeURIComponent(recovery.resume.token)}${entry === "ai" ? "&entry=ai" : ""}`;
      router.push(destination === "login"
        ? `/login?returnTo=${encodeURIComponent(returnTo)}&reason=${entry}`
        : `/credits?entry=export_block&returnTo=${encodeURIComponent(returnTo)}`);
    } catch (error) {
      console.error(error);
      setUnsavedNavigation(destination);
    }
  }, [activeGroup, activeSection, activeSystemTemplate, activeUserTemplate, aiProjectRef, blockWhileMaterializationPending, getDraft, mode, platform, roleDraft, router, selectedSlotId, sourceSystemTemplateBundleId, systemTemplateBundleId, templateId]);

  return {
    draftSignature, hasUnsavedChanges, markDraftSaved, resetBaseline, rebaseToLoadedDraft,
    armAutosave, requestAutosaveDecision, answerAutosaveDecision, dismissAutosaveDecision, pendingAutosave,
    autosaveStatus, autosaveSavedAt, autosaveSettled, isAutosaveSettled, flushAutosave, resetAutosave, persistRecoveryThenNavigate,
    unsavedNavigation, cancelUnsavedNavigation, confirmUnsavedNavigation,
  };
}
