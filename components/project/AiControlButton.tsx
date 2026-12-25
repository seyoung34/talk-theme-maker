"use client";

import { Check } from "lucide-react";
import { AiReadyCallout } from "./AiReadyCallout";

export type AiControl = {
  onOpen: () => void;
  busy: boolean;
  ready: boolean;
  failed?: boolean;
  resultKey?: string;
  open?: boolean;
};

/** AI 작업 상태 표시. 진행은 링, 완료는 체크, 빨강은 오류에만 쓴다. */
export function AiStatusMark({ busy, ready, failed }: { busy?: boolean; ready?: boolean; failed?: boolean }) {
  if (busy) return <span aria-hidden="true" data-ai-status="busy" className="pointer-events-none absolute inset-1 rounded-full border-2 border-current/20 border-t-current motion-safe:animate-spin" />;
  if (failed) return <span aria-hidden="true" data-ai-status="failed" className="pointer-events-none absolute right-1 top-1 size-2 rounded-full bg-red-500 ring-2 ring-tt-surface" />;
  if (ready) return <span aria-hidden="true" data-ai-status="ready" className="pointer-events-none absolute right-0.5 top-0.5 grid size-4 place-items-center rounded-full bg-tt-ink text-tt-surface ring-2 ring-tt-surface"><Check size={10} strokeWidth={3} /></span>;
  return null;
}

export function AiControlButton({ control, className = "", tabIndex, placement, calloutVisible = true, onCalloutVisibilityChange }: {
  control: AiControl;
  className?: string;
  tabIndex?: number;
  placement?: "side" | "below";
  /** 숨은 헤더 안에서는 완료 알림을 띄우지 않는다. */
  calloutVisible?: boolean;
  onCalloutVisibilityChange?: (visible: boolean) => void;
}) {
  const { onOpen, busy, ready, failed, resultKey } = control;
  const open = Boolean(control.open);
  const label = busy ? "AI 생성 중" : ready ? "AI 결과 준비됨" : failed ? "AI 생성 실패" : "AI 열기";
  return (
    <div className="relative">
      <AiReadyCallout placement={placement} resultKey={calloutVisible ? resultKey : undefined} open={open} onOpen={onOpen} onVisibilityChange={onCalloutVisibilityChange} />
      <button
        type="button"
        onClick={onOpen}
        aria-pressed={open}
        data-active={open}
        aria-label={label}
        tabIndex={tabIndex}
        className={`relative grid size-11 shrink-0 place-items-center rounded-xl text-[13px] font-extrabold text-tt-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring data-[active=true]:bg-tt-ink data-[active=true]:text-tt-surface ${className}`}
      >
        <span aria-hidden="true">AI</span>
        <AiStatusMark busy={busy} ready={ready} failed={failed} />
      </button>
    </div>
  );
}
