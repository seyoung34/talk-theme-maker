"use client";

import { useCallback, useRef } from "react";
import type { ComponentProps, Dispatch, ReactNode, RefObject, SetStateAction } from "react";
import dynamic from "next/dynamic";
import { MobileAiSheetContent } from "@/components/project/MobileAiSheetContent";
import { MobileEditActionBar } from "@/components/project/MobileEditActionBar";
import { MobileEditActionRail } from "@/components/project/MobileEditActionRail";
import { MobileEditSheet, type MobileSheetSnap } from "@/components/project/MobileEditSheet";
import { MobileGenerationStatus } from "@/components/project/MobileGenerationStatus";
import { MobileGroupSlotList } from "@/components/project/MobileGroupSlotList";
import { MobileScaledPreview } from "@/components/project/MobileScaledPreview";
import { MobileSectionNav } from "@/components/project/MobileSectionNav";
import { PasscodeModeControls } from "@/components/project/PasscodeModeControls";
import { ProjectPreviewPanel } from "@/components/project/ProjectPreviewPanel";
import type { EditorNavigation } from "@/components/project/hooks/useEditorNavigation";
import type { EditorAiBindings, EditorHeaderBindings, EditorListBindings, EditorReviewBindings } from "@/components/project/layout/editorLayoutTypes";

const AiSidePanel = dynamic(() => import("@/components/project/AiSidePanel").then((module) => module.AiSidePanel), { ssr: false, loading: () => null });
const LocalReviewPanel = dynamic(() => import("@/components/project/LocalReviewPanel").then((module) => module.LocalReviewPanel), { ssr: false, loading: () => null });

/** 모바일 하단 시트와 프리뷰 영역이 함께 읽는 시트 상태. */
export type EditorMobileSheetBindings = {
  mode: "edit" | "ai";
  setMode: Dispatch<SetStateAction<"edit" | "ai">>;
  snap: MobileSheetSnap;
  setSnap: Dispatch<SetStateAction<MobileSheetSnap>>;
  dragging: boolean;
  setDragging: (dragging: boolean) => void;
  /** 시트가 올라와 가로 헤더 밴드를 접었는가. */
  raised: boolean;
  /** rail은 스냅이 확정된 뒤에만 띄운다. */
  actionRailVisible: boolean;
  previewClearance: string;
  previewAreaRef: RefObject<HTMLDivElement | null>;
};

export type EditorMobileLayoutProps = {
  nav: EditorNavigation;
  header: EditorHeaderBindings;
  ai: EditorAiBindings;
  list: EditorListBindings;
  review: EditorReviewBindings;
  sheet: EditorMobileSheetBindings;
  previewProps: ComponentProps<typeof ProjectPreviewPanel>;
  onPreviewReady?: ComponentProps<typeof ProjectPreviewPanel>["onPreviewReady"];
  onPreviewUnsettled?: ComponentProps<typeof ProjectPreviewPanel>["onPreviewUnsettled"];
  passcodeMode: "number" | "pattern";
  setPasscodeMode: (mode: "number" | "pattern") => void;
  /** 모바일 편집 패널(`MobileQuickEditPanel`). */
  mobileEditPanel: ReactNode;
};

/** 모바일 레이아웃: 액션 바 + 프리뷰 + 하단 편집 시트. 상태는 모두 호출부가 가진다. */
export function EditorMobileLayout({ nav, header: headerBindings, ai, list, review, sheet, previewProps, onPreviewReady, onPreviewUnsettled, passcodeMode, setPasscodeMode, mobileEditPanel }: EditorMobileLayoutProps) {
  const scrollPosition = useRef({ key: "", top: 0 });
  const { activeSection, activeGroup, previewSection, setPreviewSection, groups, visibleSlots, visibleCompatibilitySlots, localReviewOpen, setLocalReviewOpen, selectedSlot, selectSection, selectGroup, selectPreviewSlot, requestMobileSlotChange } = nav;
  const { isAdminMode, platform, displayTemplateName, renameProject, showPlatformToggle, platformToggle, autosaveStatus, autosaveSavedAt, isSavingSystemTemplate, isSavingTemplate, isPreparingExport, isExporting, requestExit, openSystemSaveDialog, openSaveDialog, requestExport, history } = headerBindings;
  const { aiJob, readyResultKey, lastAiJobId, aiSummary, showAiEntry, showAiSettings, roleDraftEnabled, isSignedIn, sidePanelProps: aiSidePanelProps, loginRequired: aiLoginRequired, clearPreview } = ai;
  const { slots, authoringSlots, uploads, colors, candidateSelections, templateId, activeTemplate, contrastWarnings, adminAssetsWithPreview } = list;
  const { showLocalReview, localReviewReport } = review;
  const selectionKey = JSON.stringify([activeSection, activeGroup, selectedSlot?.id]);
  const restorePosition = useCallback((list: HTMLDivElement | null) => {
    if (list && scrollPosition.current.key === selectionKey) list.scrollTop = scrollPosition.current.top;
  }, [selectionKey]);
  const { mode: mobileSheetMode, setMode: setMobileSheetMode, snap: mobileSheetSnap, setSnap: setMobileSheetSnap, dragging: mobileSheetDragging, setDragging: setMobileSheetDragging, raised: mobileSheetRaised, actionRailVisible: mobileActionRailVisible, previewClearance: mobilePreviewClearance, previewAreaRef: mobilePreviewAreaRef } = sheet;
  // 접힌 시트는 AI를 쓰던 중에도 섹션 레일을 보인다. 레일에서 고르면 그 섹션의 편집으로 넘어간다.
  // 끌어올리는 동안에는 놓은 뒤에 보일 AI 패널을 바로 보인다. 레일이 잠깐 남았다가 바뀌지 않게 한다.
  const aiPanelVisible = mobileSheetMode === "ai" && (mobileSheetSnap !== "collapsed" || mobileSheetDragging);
  const sectionRailVisible = !aiPanelVisible;
  return (
    <div data-mobile-sheet-snap={mobileSheetSnap} className="flex flex-col h-full min-h-0 overflow-hidden">
      <MobileEditActionBar
        visible={!mobileSheetRaised}
        isAdminMode={isAdminMode}
        isSaving={isAdminMode ? isSavingSystemTemplate : isSavingTemplate}
        isExporting={isExporting}
        isPreparingExport={isPreparingExport}
        templateName={displayTemplateName}
        onNameChange={renameProject}
        autosaveStatus={autosaveStatus}
        autosaveSavedAt={autosaveSavedAt}
        platformControl={showPlatformToggle ? platformToggle("touch") : undefined}
        aiControl={showAiEntry ? { onOpen: () => { clearPreview(); setMobileSheetMode((current) => current === "ai" && mobileSheetRaised ? "edit" : "ai"); setMobileSheetSnap("half"); }, busy: aiJob.progress.busy, ready: aiJob.progress.hasUnreadReady, failed: aiJob.progress.state === "failed", resultKey: readyResultKey, open: mobileSheetMode === "ai" && mobileSheetRaised } : undefined}
        history={history}
        onBack={requestExit}
        onSave={isAdminMode ? openSystemSaveDialog : openSaveDialog}
        onExport={() => requestExport()}
      />
      {showAiSettings && roleDraftEnabled ? <MobileGenerationStatus progress={aiJob.progress} /> : null}
      <div
        ref={mobilePreviewAreaRef}
        data-editor-preview-area=""
        className="relative flex-1 min-h-0 overflow-hidden"
        style={{
          paddingBottom: mobilePreviewClearance,
          transition: mobileSheetDragging ? "none" : "padding-bottom var(--tt-time-panel-enter) var(--tt-ease-layout)",
        }}
      >
        <MobileScaledPreview section={activeSection} framed placement={mobileSheetSnap === "collapsed" ? "center" : "raised"} isResizing={mobileSheetDragging}>
          <ProjectPreviewPanel {...previewProps} deviceFrame onPreviewReady={onPreviewReady} onPreviewUnsettled={onPreviewUnsettled} className="w-full h-full" />
        </MobileScaledPreview>
        {activeSection === "passcode" && platform === "android" ? <div className="absolute left-1 z-20" style={{ bottom: `calc(${mobilePreviewClearance} + 0.5rem)` }}><PasscodeModeControls mobile visible mode={passcodeMode} onChange={setPasscodeMode} /></div> : null}
        {mobileActionRailVisible ? (
          <MobileEditActionRail
            snap={mobileSheetSnap}
            platformControl={showPlatformToggle ? platformToggle("touch") : undefined}
            aiControl={showAiEntry ? { onOpen: () => { clearPreview(); setMobileSheetMode((current) => current === "ai" && mobileSheetRaised ? "edit" : "ai"); setMobileSheetSnap("half"); }, busy: aiJob.progress.busy, ready: aiJob.progress.hasUnreadReady, failed: aiJob.progress.state === "failed", resultKey: readyResultKey, open: mobileSheetMode === "ai" && mobileSheetRaised } : undefined}
            isAdminMode={isAdminMode}
            isSaving={isAdminMode ? isSavingSystemTemplate : isSavingTemplate}
            isExporting={isExporting}
            isPreparingExport={isPreparingExport}
            autosaveStatus={autosaveStatus}
            autosaveSavedAt={autosaveSavedAt}
            history={history}
            onBack={requestExit}
            onSave={isAdminMode ? openSystemSaveDialog : openSaveDialog}
            onExport={() => requestExport()}
          />
        ) : null}
      </div>
      <MobileEditSheet
        snap={mobileSheetSnap}
        onSnapChange={setMobileSheetSnap}
        liveHeightTargetRef={mobilePreviewAreaRef}
        onDraggingChange={setMobileSheetDragging}
        ariaLabel={selectedSlot ? `${selectedSlot.label} 편집 패널` : "요소 편집 패널"}
      >
        {showAiEntry ? <div className={aiPanelVisible ? "flex min-h-0 flex-1 flex-col" : "hidden"} inert={!aiPanelVisible} onFocusCapture={(event) => { if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) { setMobileSheetSnap("full"); event.target.scrollIntoView?.({ block: "nearest" }); } }}>
          <MobileAiSheetContent>
            {isSignedIn ? <AiSidePanel {...aiSidePanelProps} presentation="mobile" onPromptSubmit={() => { (document.activeElement as HTMLElement | null)?.blur(); setMobileSheetSnap("half"); }} onDirectEdit={() => { clearPreview(); setMobileSheetMode("edit"); }} /> : aiLoginRequired}
          </MobileAiSheetContent>
        </div> : null}
        {sectionRailVisible ? <>
        <div className="relative z-20 shrink-0 bg-tt-surface">
          <MobileSectionNav
            activeSection={activeSection}
            slots={authoringSlots}
            onSelectSection={(section) => { setMobileSheetMode("edit"); selectSection(section); }}
            localReview={
              showLocalReview
                ? {
                    active: localReviewOpen,
                    onSelect: () => {
                      setMobileSheetMode("edit");
                      setLocalReviewOpen(true);
                      setMobileSheetSnap((current) => (current === "collapsed" ? "half" : current));
                    },
                  }
                : undefined
            }
          />
        </div>
        {mobileSheetSnap !== "collapsed" ? (
          <div ref={restorePosition} onScroll={(event) => {
            scrollPosition.current = { key: selectionKey, top: event.currentTarget.scrollTop };
          }} className="relative isolate min-h-0 flex-1 overflow-y-auto touch-pan-y overscroll-y-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {showLocalReview && localReviewOpen && localReviewReport ? (
              <LocalReviewPanel
                report={localReviewReport}
                aiSummary={aiSummary}
                lastAiJobId={lastAiJobId}
                previewSection={previewSection}
                onPreviewSection={setPreviewSection}
                onGoToSlot={selectPreviewSlot}
                onApplyResultFolder={isAdminMode ? undefined : aiSidePanelProps.onApplyEngineResult}
              />
            ) : (
            <div className="grid gap-3 pb-2">
              <MobileGroupSlotList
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
                adminAssets={adminAssetsWithPreview}
                contrastWarnings={contrastWarnings}
                onSelectSlot={requestMobileSlotChange}
              />
              {selectedSlot ? (
                <div className="border-t border-tt-line py-3">{mobileEditPanel}</div>
              ) : null}
            </div>
            )}
          </div>
        ) : (
          <div className="sr-only" aria-live="polite">
            편집 패널이 섹션 선택 상태로 접혔습니다.
          </div>
        )}
        </> : null}
      </MobileEditSheet>
    </div>
  );
}
