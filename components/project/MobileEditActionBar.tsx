"use client";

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
        <div className="flex min-h-12 items-center justify-between gap-2 rounded-2xl border border-tt-line bg-tt-surface/95 px-2 py-1.5 backdrop-blur-md">
          <button
            type="button"
            onClick={onBack}
            className="grid size-11 shrink-0 place-items-center rounded-xl border border-tt-line bg-tt-surface-faint text-tt-ink transition hover:bg-tt-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring"
            aria-label="편집 종료"
            tabIndex={hiddenTabIndex}
          >
            <ArrowLeft size={18} strokeWidth={2.2} aria-hidden="true" />
          </button>

          <div className="min-w-0 flex-1 px-1">
            {templateName ? (
              <p className="truncate text-sm font-semibold leading-5 text-tt-ink">{templateName}</p>
            ) : null}
            <AutosaveStatusBadge status={autosaveStatus} savedAt={autosaveSavedAt} className="flex text-[11px] leading-4" />
          </div>

          <div className="flex min-w-0 shrink-0 justify-end gap-1.5">
            {aiControl ? <div className="relative"><AiReadyCallout onVisibilityChange={setCalloutVisible} placement="below" resultKey={visible ? aiControl.resultKey : undefined} open={Boolean(aiControl.open)} onOpen={aiControl.onOpen} /><button type="button" onClick={aiControl.onOpen} aria-label={aiControl.busy ? "AI 생성 중" : aiControl.ready ? "AI 결과 준비됨" : "AI 열기"} tabIndex={hiddenTabIndex} className="relative grid size-11 shrink-0 place-items-center rounded-xl border border-tt-line bg-tt-surface text-tt-ink"><Sparkles size={18} aria-hidden="true" />{aiControl.busy || aiControl.ready ? <span aria-hidden="true" className={`absolute right-1 top-1 size-2 rounded-full bg-red-500 ${aiControl.busy ? "motion-safe:animate-pulse" : ""}`} /> : null}</button></div> : null}
            <button
              type="button"
              className="tt-press inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-tt-line-strong bg-tt-surface px-3 text-xs font-bold text-tt-ink-soft transition hover:bg-tt-surface-faint disabled:cursor-wait disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring"
              onClick={onSave}
              disabled={isSaving}
              tabIndex={hiddenTabIndex}
              aria-label={isSaving ? "저장 중" : isAdminMode ? "시스템 템플릿 저장" : "템플릿 저장"}
            >
              {isAdminMode ? <ShieldCheck size={15} strokeWidth={2.2} aria-hidden="true" /> : <Save size={15} strokeWidth={2.2} aria-hidden="true" />}
              <span>{isSaving ? "저장 중" : "저장"}</span>
            </button>
            <button
              type="button"
              className="tt-press inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-tt-ink px-3 text-xs font-bold text-tt-surface transition hover:bg-tt-ink-soft disabled:cursor-wait disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring"
              onClick={onExport}
              disabled={isPreparingExport || isExporting}
              tabIndex={hiddenTabIndex}
              aria-label={isExporting ? "다운로드 준비 중" : isPreparingExport ? "다운로드 준비 중" : "테마 다운로드"}
            >
              <Download size={15} strokeWidth={2.2} aria-hidden="true" />
              <span>{isExporting ? "다운로드 준비 중" : isPreparingExport ? "준비 중" : "다운로드"}</span>
            </button>
          </div>
        </div>
        {platformControl ? <div className="mt-1.5 flex justify-center" inert={!visible}>{platformControl}</div> : null}
      </div>
    </div>
  );
}
