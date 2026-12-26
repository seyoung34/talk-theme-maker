"use client";

import type { ComponentProps } from "react";
import dynamic from "next/dynamic";
import { AutosaveResumeDialog } from "@/components/project/dialogs/AutosaveResumeDialog";
import { BubbleCopyConfirmDialog, type PendingBubbleCopy } from "@/components/project/dialogs/BubbleCopyConfirmDialog";
import { EditorConfirmDialog } from "@/components/project/dialogs/EditorConfirmDialog";
import { ExitConfirmDialog } from "@/components/project/dialogs/ExitConfirmDialog";
import { ExportDialog } from "@/components/project/dialogs/ExportDialog";
import { InAppBrowserExportGate } from "@/components/project/dialogs/InAppBrowserExportGate";
import { SaveTemplateDialog } from "@/components/project/dialogs/SaveTemplateDialog";
import type { ActiveUserTemplate } from "@/components/project/editorTypes";
import type { useAdminTemplateForm } from "@/components/project/hooks/useAdminTemplateForm";
import type { useEditorExitGuard } from "@/components/project/hooks/useEditorExitGuard";
import type { useProjectExport } from "@/components/project/hooks/useProjectExport";
import type { useTemplatePersistence } from "@/components/project/hooks/useTemplatePersistence";
import { trackAnalyticsEvent } from "@/lib/analytics/ga4";
import type { InAppBrowser } from "@/lib/browser/inAppBrowser";
import type { BubbleBuilderDialog as BubbleBuilderDialogComponent } from "@/components/editor/BubbleBuilderDialog";
import type { EditorAutosaveDraft } from "@/lib/theme/project/autosaveDraft";
import type { RecoveryExportOptions } from "@/lib/theme/project/recoveryDraft";
import type { ThemePlatform } from "@/lib/theme/types";

// 열 때만 쓰는 무거운 대화상자는 편집기 첫 렌더 번들에서 뺀다.
const BubbleBuilderDialog = dynamic(() => import("@/components/editor/BubbleBuilderDialog").then((module) => module.BubbleBuilderDialog), { ssr: false, loading: () => null });
const SystemTemplateSaveDialog = dynamic(() => import("@/components/project/dialogs/SystemTemplateSaveDialog").then((module) => module.SystemTemplateSaveDialog), { ssr: false, loading: () => null });

export type EditorDialogsProps = {
  platform: ThemePlatform;
  isAdminMode: boolean;
  /** 말풍선 빌더. 말풍선 슬롯이 선택된 동안에만 만든다. */
  bubbleBuilder: ComponentProps<typeof BubbleBuilderDialogComponent> | null;
  autosaveResume: {
    record: EditorAutosaveDraft | null;
    onAnswer: (decision: "resume" | "replace") => void;
    /** resume/replace 어느 쪽도 답하지 않고 화면만 닫고 나간다. */
    onClose: () => void;
  };
  bubbleCopy: { pending: PendingBubbleCopy | null; onCancel: () => void; onConfirm: (copy: PendingBubbleCopy) => void };
  /** 합성 말풍선은 다시 편집할 수 없어 새로 만들지 묻는다. */
  bubbleRebuild: { open: boolean; onCancel: () => void; onConfirm: () => void };
  /** 복구 임시 저장에 실패한 채로 로그인·충전 화면으로 옮길지 묻는다. */
  unsavedNavigation: { open: boolean; onCancel: () => void; onConfirm: () => void };
  saveTemplate: {
    open: boolean;
    activeUserTemplate: ActiveUserTemplate | null;
    mode: "overwrite" | "saveAs";
    name: string;
    onClose: () => void;
    onModeChange: (mode: "overwrite" | "saveAs") => void;
    onNameChange: (name: string) => void;
  };
  inAppGate: { open: boolean; browser: InAppBrowser | null; onClose: () => void; onContinue: () => void };
  exportFlow: ReturnType<typeof useProjectExport>;
  persistence: ReturnType<typeof useTemplatePersistence>;
  adminForm: ReturnType<typeof useAdminTemplateForm>;
  exitGuard: ReturnType<typeof useEditorExitGuard>;
  hasUnsavedChanges: boolean;
  exportExitGuardActive: boolean;
  blockWhileMaterializationPending: () => boolean;
  persistRecoveryThenNavigate: (reason: "login_required" | "insufficient_credits", destination: "login" | "credits", exportOptions: RecoveryExportOptions) => Promise<void>;
};

/** 편집기의 모든 대화상자. 열림 상태와 동작은 호출부가 가진 훅이 정하고, 여기서는 연결만 한다. */
export function EditorDialogs({
  platform, isAdminMode, bubbleBuilder, autosaveResume, bubbleCopy, bubbleRebuild, unsavedNavigation, saveTemplate, inAppGate,
  exportFlow, persistence, adminForm, exitGuard, hasUnsavedChanges, exportExitGuardActive,
  blockWhileMaterializationPending, persistRecoveryThenNavigate,
}: EditorDialogsProps) {
  const { exportMode, exportName } = exportFlow;
  return (
    <>
      {bubbleBuilder ? <BubbleBuilderDialog {...bubbleBuilder} /> : null}
      {autosaveResume.record ? (
        <AutosaveResumeDialog
          record={autosaveResume.record}
          onResume={() => autosaveResume.onAnswer("resume")}
          onStartNew={() => autosaveResume.onAnswer("replace")}
          onClose={autosaveResume.onClose}
        />
      ) : null}
      <BubbleCopyConfirmDialog pending={bubbleCopy.pending} onCancel={bubbleCopy.onCancel} onConfirm={bubbleCopy.onConfirm} />
      <EditorConfirmDialog
        {...bubbleRebuild}
        title="새 말풍선을 만들까요?"
        description="합성 말풍선은 다시 편집할 수 없어요. 새 말풍선을 적용하기 전까지 기존 말풍선은 유지돼요."
        confirmLabel="새로 만들기"
      />
      <EditorConfirmDialog
        {...unsavedNavigation}
        danger
        title="저장하지 않고 이동할까요?"
        description="편집 내용을 임시 저장하지 못했어요. 지금 이동하면 작업 내용을 잃을 수 있어요."
        confirmLabel="이동하기"
      />
      <SaveTemplateDialog
        open={saveTemplate.open}
        activeUserTemplate={saveTemplate.activeUserTemplate}
        isSaving={persistence.isSavingTemplate}
        mode={saveTemplate.mode}
        name={saveTemplate.name}
        onClose={() => {
          if (!persistence.isSavingTemplate) saveTemplate.onClose();
        }}
        onModeChange={saveTemplate.onModeChange}
        onNameChange={saveTemplate.onNameChange}
        onSubmit={() => {
          if (!blockWhileMaterializationPending()) void persistence.saveCurrentTemplate();
        }}
      />
      {inAppGate.open && inAppGate.browser ? (
        <InAppBrowserExportGate
          browser={inAppGate.browser}
          currentUrl={typeof window === "undefined" ? "" : window.location.href}
          onClose={inAppGate.onClose}
          onContinue={inAppGate.onContinue}
        />
      ) : null}
      <ExportDialog
        open={exportFlow.exportDialogOpen}
        isExporting={exportFlow.isExporting}
        isExportQueued={exportFlow.isExportQueued}
        isPreparingExport={exportFlow.isPreparingExport}
        downloadResult={exportFlow.exportDownloadResult}
        preparationError={exportFlow.exportPreparationError}
        platform={platform}
        exportMode={exportMode}
        exportName={exportName}
        progressStep={exportFlow.exportProgressStep}
        elapsedSeconds={exportFlow.exportElapsedSeconds}
        accountState={exportFlow.accountState}
        isAccountLoading={exportFlow.isAccountLoading}
        onClose={() => {
          if (!exportFlow.isExporting || exportFlow.isExportQueued) {
            exportFlow.setExportDialogOpen(false);
          }
        }}
        onModeChange={exportFlow.setExportMode}
        onNameChange={(value) => {
          exportFlow.setExportName(value);
        }}
        onLogin={() => void persistRecoveryThenNavigate("login_required", "login", { exportMode, name: exportName })}
        onBuyCredits={() => {
          trackAnalyticsEvent("export_blocked_insufficient_credits", { platform, export_mode: exportMode, credits_remaining: exportFlow.accountState?.credits ?? 0 });
          void persistRecoveryThenNavigate("insufficient_credits", "credits", { exportMode, name: exportName });
        }}
        onRetryPreparation={() => {
          if (!blockWhileMaterializationPending()) void exportFlow.openExportDialog();
        }}
        onSubmit={() => {
          if (!blockWhileMaterializationPending()) void exportFlow.submitExport();
        }}
      />
      {isAdminMode && adminForm.systemSaveDialogOpen ? (
        <SystemTemplateSaveDialog
          isSaving={persistence.isSavingSystemTemplate}
          title={adminForm.systemTitle}
          description={adminForm.systemDescription}
          tags={adminForm.systemTags}
          status={adminForm.systemStatus}
          visibility={adminForm.systemVisibility}
          pricingType={adminForm.systemPricingType}
          priceAmount={adminForm.systemPriceAmount}
          creditCost={adminForm.systemCreditCost}
          roleChanges={persistence.roleChanges}
          onConfirmRoleChanges={persistence.resolveRoleChanges}
          onClose={() => {
            if (!persistence.isSavingSystemTemplate) adminForm.setSystemSaveDialogOpen(false);
          }}
          onTitleChange={adminForm.setSystemTitle}
          onDescriptionChange={adminForm.setSystemDescription}
          onTagsChange={adminForm.setSystemTags}
          onStatusChange={adminForm.setSystemStatus}
          onVisibilityChange={adminForm.setSystemVisibility}
          onPricingTypeChange={adminForm.setSystemPricingType}
          onPriceAmountChange={adminForm.setSystemPriceAmount}
          onCreditCostChange={adminForm.setSystemCreditCost}
          onSubmit={() => {
            if (!blockWhileMaterializationPending()) void persistence.saveSystemTemplate();
          }}
        />
      ) : null}
      {exitGuard.exitConfirmOpen ? (
        <ExitConfirmDialog
          hasUnsavedChanges={hasUnsavedChanges}
          isExporting={exportExitGuardActive}
          isSaving={exitGuard.exitSaveState === "saving"}
          saveFailed={exitGuard.exitSaveState === "error"}
          onCancel={exitGuard.cancelExit}
          onConfirm={() => void exitGuard.confirmExit()}
          onDiscard={exitGuard.navigateAfterExit}
        />
      ) : null}
    </>
  );
}
