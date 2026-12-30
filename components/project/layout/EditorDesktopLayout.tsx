"use client";

import { useAppChannel } from "@/components/runtime/AppChannelProvider";

import type { ComponentProps, ReactNode } from "react";
import dynamic from "next/dynamic";
import * as Tooltip from "@radix-ui/react-tooltip";
import { AnimatePresence } from "motion/react";
import { AutosaveStatusBadge } from "@/components/project/AutosaveStatusBadge";
import { HistoryButtons } from "@/components/project/HistoryButtons";
import { HeaderNotice } from "@/components/project/HeaderNotice";
import { InlineProjectName } from "@/components/project/InlineProjectName";
import { PasscodeModeControls } from "@/components/project/PasscodeModeControls";
import { ProjectGroupRail } from "@/components/project/ProjectGroupRail";
import { ProjectPreviewPanel } from "@/components/project/ProjectPreviewPanel";
import { ProjectSectionRail } from "@/components/project/ProjectSectionRail";
import type { ProjectNotice } from "@/components/project/editorTypes";
import type { EditorNavigation } from "@/components/project/hooks/useEditorNavigation";
import { HeaderIconButton } from "@/components/project/layout/HeaderIconButton";
import type { EditorAiBindings, EditorHeaderBindings, EditorListBindings, EditorReviewBindings } from "@/components/project/layout/editorLayoutTypes";

const AiSidePanel = dynamic(() => import("@/components/project/AiSidePanel").then((module) => module.AiSidePanel), { ssr: false, loading: () => null });
const LocalReviewPanel = dynamic(() => import("@/components/project/LocalReviewPanel").then((module) => module.LocalReviewPanel), { ssr: false, loading: () => null });

export type EditorDesktopLayoutProps = {
  nav: EditorNavigation;
  header: EditorHeaderBindings;
  ai: EditorAiBindings;
  list: EditorListBindings;
  review: EditorReviewBindings;
  notice: ProjectNotice | null;
  dismissNotice: () => void;
  previewProps: ComponentProps<typeof ProjectPreviewPanel>;
  onPreviewReady?: ComponentProps<typeof ProjectPreviewPanel>["onPreviewReady"];
  onPreviewUnsettled?: ComponentProps<typeof ProjectPreviewPanel>["onPreviewUnsettled"];
  passcodeMode: "number" | "pattern";
  setPasscodeMode: (mode: "number" | "pattern") => void;
  setSidePanelOpen: (open: boolean) => void;
  drawerOpenRequest: number;
  drawerContent?: ReactNode;
  /** 데스크톱 편집 패널(`ProjectQuickEditPanel`). */
  quickEditPanel: ReactNode;
};

/** 데스크톱 레이아웃: 헤더 + (섹션 레일 | 그룹 레일·편집 패널 | 프리뷰). 상태는 모두 호출부가 가진다. */
export function EditorDesktopLayout({ nav, header: headerBindings, ai, list, review, notice, dismissNotice, previewProps, onPreviewReady, onPreviewUnsettled, passcodeMode, setPasscodeMode, setSidePanelOpen, drawerOpenRequest, drawerContent, quickEditPanel }: EditorDesktopLayoutProps) {
  const { isAndroidPlayApp } = useAppChannel();
  const { activeSection, activeGroup, previewSection, setPreviewSection, groups, visibleSlots, visibleCompatibilitySlots, localReviewOpen, setLocalReviewOpen, selectedSlot, selectSection, selectGroup, selectPreviewSlot, selectRailSlot } = nav;
  const { isAdminMode, platform, displayTemplateName, renameProject, showPlatformToggle, platformToggle, autosaveStatus, autosaveSavedAt, isSavingSystemTemplate, isSavingTemplate, isPreparingExport, isExporting, requestExit, openSystemSaveDialog, openSaveDialog, requestExport, history } = headerBindings;
  const { aiJob, readyResultKey, lastAiJobId, aiSummary, showAiEntry, showAiSettings, isSignedIn, sidePanelProps: aiSidePanelProps, loginRequired: aiLoginRequired, openSettings } = ai;
  const { slots, authoringSlots, uploads, colors, candidateSelections, templateId, activeTemplate, contrastWarnings } = list;
  const { showLocalReview, localReviewReport } = review;
  return (
    <>
      <header className="flex min-w-0 w-full items-center justify-between gap-tt-2 py-0 lg:pl-3">
        <div className="flex items-center min-w-0 gap-2 justify-self-start md:gap-4">
          <button
            type="button"
            onClick={requestExit}
            aria-label="편집 종료"
            className="tt-press grid h-10 w-10 shrink-0 place-items-center rounded-tt-control text-xl font-bold leading-none text-tt-ink transition hover:bg-tt-surface"
          >
            &larr;
          </button>
          <h1 className="truncate text-lg font-semibold tracking-[-0.02em] text-tt-ink md:text-[22px]"><InlineProjectName value={displayTemplateName} onSave={renameProject} /></h1>
          {!showPlatformToggle ? (
            <div className="hidden shrink-0 rounded-full border border-tt-line bg-tt-surface-faint px-2.5 py-1 text-[11px] font-semibold text-tt-ink-soft md:block">
              {platform === "android" ? "Android" : "iOS"}
            </div>
          ) : null}
          {!isAdminMode ? <AutosaveStatusBadge status={autosaveStatus} savedAt={autosaveSavedAt} className="hidden shrink-0 !text-tt-ink-soft md:inline-flex" /> : null}
        </div>

        <div className="relative flex h-10 min-w-0 flex-1 items-center justify-center px-2">
          <div className="pointer-events-none absolute top-1/2 z-[90] w-[min(100%,460px)] -translate-y-1/2"><AnimatePresence>{notice ? <HeaderNotice key="notice" notice={notice} onDismiss={dismissNotice} /> : null}</AnimatePresence></div>
          {!notice && aiJob.progress.state !== "idle" && aiJob.progress.state !== "cancelled" && aiJob.progress.text ? (
            <span className="tt-header-generation" role="status" aria-live="polite">
              <span className="tt-header-generation-text truncate">{aiJob.progress.text}</span>
              {aiJob.progress.busy ? (
                <span className="tt-header-generation-track" role="progressbar" aria-label={aiJob.progress.text}>
                  <span className="tt-header-generation-bar" />
                </span>
              ) : null}
            </span>
          ) : null}
        </div>

        <div className="flex max-w-full min-w-0 items-center justify-end gap-2">
          {showPlatformToggle ? <><div className="shrink-0">{platformToggle("default")}</div><span aria-hidden="true" className="h-6 w-px shrink-0 bg-tt-line" /></> : null}
          <div className="flex shrink-0 items-center">
            <HistoryButtons history={history} className="tt-press grid size-11 shrink-0 place-items-center rounded-tt-control text-tt-ink-soft transition enabled:hover:bg-tt-surface-quiet enabled:hover:text-tt-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring" />
          </div>
          <span aria-hidden="true" className="h-6 w-px shrink-0 bg-tt-line" />
          <Tooltip.Provider delayDuration={260}>
            {isAdminMode ? (
              <HeaderIconButton label="시스템 템플릿으로 저장" onClick={openSystemSaveDialog} busy={isSavingSystemTemplate} />
            ) : (
              <>
                <HeaderIconButton label="내 템플릿으로 저장" onClick={openSaveDialog} busy={isSavingTemplate} />
                <HeaderIconButton label={isAndroidPlayApp ? "계정에 저장" : "다운로드"} onClick={() => requestExport()} busy={isPreparingExport || isExporting} primary />
              </>
            )}
          </Tooltip.Provider>
        </div>
      </header>

      <section className="grid min-h-0 min-w-0 w-full grid-cols-1 content-start gap-tt-4 lg:grid-cols-[auto_minmax(360px,1fr)_clamp(320px,30vw,460px)] lg:grid-rows-1">
        <div className="order-1 h-full min-w-0 lg:order-none">
          <ProjectSectionRail
            activeSection={activeSection}
            slots={authoringSlots}
            onSelectSection={selectSection}
            localReview={showLocalReview ? { active: localReviewOpen, onSelect: () => setLocalReviewOpen(true) } : undefined}
            drawerBadge={{ busy: aiJob.progress.busy, ready: aiJob.progress.hasUnreadReady, failed: aiJob.progress.state === "failed", resultKey: readyResultKey }}
            onDrawerOpenChange={setSidePanelOpen}
            openRequest={drawerOpenRequest}
            drawerContent={
              drawerContent ??
              (showAiEntry ? (
                isSignedIn ? <AiSidePanel {...aiSidePanelProps} /> : aiLoginRequired
              ) : undefined)
            }
            devPreview={process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_DEV_ADMIN_PREVIEW === "1"}
            onOpenSettings={showAiSettings ? openSettings : undefined}
          />
        </div>

        {showLocalReview && localReviewOpen && localReviewReport ? (
          <section className="order-3 grid min-h-0 min-w-0 overflow-hidden lg:order-none">
            <LocalReviewPanel
              report={localReviewReport}
              aiSummary={aiSummary}
              lastAiJobId={lastAiJobId}
              previewSection={previewSection}
              onPreviewSection={setPreviewSection}
              onGoToSlot={selectPreviewSlot}
              onApplyResultFolder={isAdminMode ? undefined : aiSidePanelProps.onApplyEngineResult}
            />
          </section>
        ) : (
        <section className="order-3 grid min-h-0 min-w-0 grid-cols-1 gap-tt-3 overflow-hidden md:grid-cols-[minmax(150px,224px)_minmax(0,1fr)] md:gap-tt-3 lg:order-none xl:grid-cols-[minmax(150px,224px)_minmax(0,1fr)]">
          <ProjectGroupRail
            groups={groups}
            activeGroup={activeGroup}
            onSelectGroup={selectGroup}
            slots={visibleSlots}
            compatibilitySlots={visibleCompatibilitySlots}
            allSlots={slots}
            selectedSlotId={selectedSlot?.id}
            uploads={uploads}
            colors={colors}
            selections={candidateSelections}
            templateId={templateId}
            template={activeTemplate}
            contrastWarnings={contrastWarnings}
            onSelectSlot={selectRailSlot}
          />

          <div className="grid h-full max-h-full min-h-0 min-w-0 grid-rows-[minmax(0,1fr)] overflow-hidden">
            <div className="min-h-0 overflow-y-auto pr-1 tt-thin-scroll lg:h-full lg:rounded-xl lg:bg-tt-surface lg:p-4 lg:ring-1 lg:ring-inset lg:ring-tt-line">
              {quickEditPanel}
            </div>
          </div>
        </section>
        )}

        {/* 프리뷰섹션 */}
        <div className="order-2 grid min-h-0 min-w-0 place-items-center py-2 [container-type:size] lg:order-none">
          <div className={`flex max-h-full min-w-0 flex-col items-center gap-2 ${activeSection === "passcode" && platform === "android" ? "w-[min(calc((100cqh_-_60px)*0.46154),calc(100%-28px))]" : "w-[min(46.154cqh,calc(100%-28px))]"}`}>
            <PasscodeModeControls standalone visible={activeSection === "passcode" && platform === "android"} mode={passcodeMode} onChange={setPasscodeMode} />
        <ProjectPreviewPanel
          {...previewProps}
          deviceFrame
          onPreviewReady={onPreviewReady}
          onPreviewUnsettled={onPreviewUnsettled}
          className="aspect-[1080/2340] w-full"
        />
          </div>
        </div>
      </section>
    </>
  );
}
