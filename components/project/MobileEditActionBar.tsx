"use client";

import { InlineProjectName } from "./InlineProjectName";
import { HistoryButtons, type HistoryControl } from "./HistoryButtons";
import { AiControlButton, type AiControl } from "./AiControlButton";
import { useState, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { MobileEditorMenu } from "./MobileEditorMenu";
import { MobileFullscreenButton } from "./MobileFullscreenButton";
import { AutosaveStatusBadge } from "@/components/project/AutosaveStatusBadge";
import type { AutosaveStatus } from "@/components/project/autosaveStatus";

/**
 * 시트가 접혔을 때의 모바일 헤더. 프리뷰가 화면을 거의 다 쓰는 상태라 좌우 여백이 없어
 * 가로 밴드로 둔다. 시트가 올라오면 이 밴드를 접고 `MobileEditActionRail`이 같은 행동을
 * 프리뷰 양옆 빈 공간에서 이어받는다.
 */
export function MobileEditActionBar({
  visible = true,
  isAdminMode,
  isSaving,
  isExporting,
  isPreparingExport,
  templateName,
  onNameChange,
  autosaveStatus,
  autosaveSavedAt,
  platformControl,
  aiControl,
  history,
  onBack,
  onSave,
  onExport,
}: {
  readonly visible?: boolean;
  readonly isAdminMode: boolean;
  readonly isSaving: boolean;
  readonly isExporting: boolean;
  readonly isPreparingExport: boolean;
  readonly templateName?: string;
  readonly onNameChange?: (name: string) => void;
  readonly autosaveStatus: AutosaveStatus;
  readonly autosaveSavedAt: number | null;
  /** 플랫폼 토글처럼 헤더 밴드 아래 줄에 얹는 컨트롤. 없으면 아무것도 그리지 않는다(기존 마크업 그대로). */
  readonly platformControl?: ReactNode;
  readonly aiControl?: AiControl;
  readonly history?: HistoryControl;
  readonly onBack: () => void;
  readonly onSave: () => void;
  readonly onExport: () => void;
}) {
  const hiddenTabIndex = visible ? undefined : -1;
  const [calloutVisible, setCalloutVisible] = useState(false);
  const allowCalloutOverflow = visible && Boolean(aiControl?.resultKey) && !aiControl?.open && calloutVisible;

  return (
    <div
      className={`sticky top-0 z-30 grid shrink-0 transition-[grid-template-rows,opacity,transform] duration-[var(--tt-time-tooltip-enter)] ease-[var(--tt-ease-layout)] ${visible ? "grid-rows-[1fr] opacity-100 translate-y-0" : "pointer-events-none grid-rows-[0fr] -translate-y-3 opacity-0"}`}
      aria-hidden={!visible}
    >
      <div className={allowCalloutOverflow ? "min-h-0 px-1 pb-2 pt-[max(0.25rem,env(safe-area-inset-top))]" : "min-h-0 overflow-hidden px-1 pb-2 pt-[max(0.25rem,env(safe-area-inset-top))]"}>
        <div className="flex min-h-12 items-center justify-between gap-2  px-2 py-1.5">
          <button
            type="button"
            onClick={onBack}
            className="grid size-11 shrink-0 place-items-center rounded-xl text-tt-ink transition hover:bg-tt-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring"
            aria-label="편집 종료"
            tabIndex={hiddenTabIndex}
          >
            <ArrowLeft size={18} strokeWidth={2.2} aria-hidden="true" />
          </button>

          <div className="min-w-0 flex-1 px-1">
            {templateName ? (
              <p className="truncate text-sm font-semibold leading-5 text-tt-ink">{onNameChange ? <InlineProjectName value={templateName} onSave={onNameChange} tabIndex={hiddenTabIndex} /> : templateName}</p>
            ) : null}
            <AutosaveStatusBadge status={autosaveStatus} savedAt={autosaveSavedAt} className="sr-only" />
          </div>

          {history ? <div className="flex shrink-0"><HistoryButtons history={history} tabIndex={hiddenTabIndex} className="grid h-11 w-9 shrink-0 place-items-center rounded-xl text-tt-ink transition enabled:hover:bg-tt-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring" /></div> : null}

          <div className="flex min-w-0 shrink-0 justify-end gap-1">
            <MobileFullscreenButton tabIndex={hiddenTabIndex} className="grid size-11 shrink-0 place-items-center rounded-xl text-tt-ink transition hover:bg-tt-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring" />
            {aiControl ? <AiControlButton control={aiControl} placement="below" calloutVisible={visible} onCalloutVisibilityChange={setCalloutVisible} tabIndex={hiddenTabIndex} /> : null}
            <MobileEditorMenu platformControl={platformControl} isAdminMode={isAdminMode} isSaving={isSaving} isExporting={isPreparingExport || isExporting} onSave={onSave} onExport={onExport} tabIndex={hiddenTabIndex} />
          </div>
        </div>
      </div>
    </div>
  );
}
