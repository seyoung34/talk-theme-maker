"use client";

import { InlineProjectName } from "./InlineProjectName";
import { AiReadyCallout } from "./AiReadyCallout";
import { useState, type ReactNode } from "react";
import { ArrowLeft, Download, Save, ShieldCheck, Sparkles } from "lucide-react";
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
  readonly aiControl?: { onOpen: () => void; busy: boolean; ready: boolean; resultKey?: string; open?: boolean };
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

          <div className="flex min-w-0 shrink-0 justify-end gap-1.5">
            {aiControl ? <div className="relative"><AiReadyCallout onVisibilityChange={setCalloutVisible} placement="below" resultKey={visible ? aiControl.resultKey : undefined} open={Boolean(aiControl.open)} onOpen={aiControl.onOpen} /><button type="button" onClick={aiControl.onOpen} aria-pressed={Boolean(aiControl.open)} data-active={Boolean(aiControl.open)} aria-label={aiControl.busy ? "AI 생성 중" : aiControl.ready ? "AI 결과 준비됨" : "AI 열기"} tabIndex={hiddenTabIndex} className="data-[active=true]:bg-tt-surface-quiet data-[active=true]:text-tt-link relative grid size-11 shrink-0 place-items-center rounded-xl text-tt-ink"><Sparkles size={18} aria-hidden="true" />{aiControl.busy || aiControl.ready ? <span aria-hidden="true" className={`absolute right-1 top-1 size-2 rounded-full bg-red-500 ${aiControl.busy ? "motion-safe:animate-pulse" : ""}`} /> : null}</button></div> : null}
            <button
              type="button"
              className="tt-press inline-flex size-11 shrink-0 items-center justify-center gap-1.5 rounded-xl text-xs font-bold text-tt-ink-soft transition hover:bg-tt-surface-faint disabled:cursor-wait disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring"
              onClick={onSave}
              disabled={isSaving}
              tabIndex={hiddenTabIndex}
              aria-label={isSaving ? "저장 중" : isAdminMode ? "시스템 템플릿 저장" : "템플릿 저장"}
            >
              {isAdminMode ? <ShieldCheck size={15} strokeWidth={2.2} aria-hidden="true" /> : <Save size={15} strokeWidth={2.2} aria-hidden="true" />}

            </button>
            <button
              type="button"
              className="tt-press inline-flex size-11 shrink-0 items-center justify-center gap-1.5 rounded-xl text-xs font-bold text-tt-ink transition hover:bg-tt-ink-soft disabled:cursor-wait disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring"
              onClick={onExport}
              disabled={isPreparingExport || isExporting}
              tabIndex={hiddenTabIndex}
              aria-label={isExporting ? "다운로드 준비 중" : isPreparingExport ? "다운로드 준비 중" : "테마 다운로드"}
            >
              <Download size={15} strokeWidth={2.2} aria-hidden="true" />

            </button>
          </div>
        </div>
        {platformControl ? <div className="mt-1.5 flex justify-center" inert={!visible}>{platformControl}</div> : null}
      </div>
    </div>
  );
}
