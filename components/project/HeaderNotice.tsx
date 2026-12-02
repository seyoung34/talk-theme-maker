"use client";

import { useEffect, useRef } from "react";
import type { ProjectNotice } from "@/components/project/editorTypes";

export const noticeAutoDismissMs = 2500;

/**
 * 편집기 상단에 잠깐 떴다 사라지는 알림.
 *
 * 타이머는 알림 객체가 바뀔 때만 다시 건다. `onDismiss`를 의존성에 넣으면 호출부가
 * 인라인 화살표 함수를 넘기는 한 부모가 리렌더할 때마다 타이머가 초기화되고, 편집기는
 * 자동 저장 상태 표시와 미리보기 콜백 때문에 2.5초 안에 거의 항상 리렌더된다.
 * 그러면 알림이 영영 사라지지 않는다. 최신 콜백은 ref로 따라간다.
 */
export function HeaderNotice({ notice, onDismiss }: { notice: ProjectNotice; onDismiss: () => void }) {
  const dismissRef = useRef(onDismiss);

  useEffect(() => {
    dismissRef.current = onDismiss;
  }, [onDismiss]);

  useEffect(() => {
    // 행동이 붙은 알림도 남긴다. 2.5초는 읽고 누르기에 짧고, 사라지면 그 행동에 다시 닿을
    // 방법이 없다.
    if (notice.persistent || notice.action) return;
    const timeout = window.setTimeout(() => dismissRef.current(), noticeAutoDismissMs);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  // Neutral surface for every tone; the tone shows as a colored left edge (status colors only).
  const noticeToneClass =
    notice.tone === "success"
      ? "border-l-[#047857]"
      : notice.tone === "warning"
        ? "border-l-[#c2410c]"
        : notice.tone === "error"
          ? "border-l-[#be123c]"
          : "border-l-tt-ink-muted";

  return (
    <div className={`tt-toast pointer-events-auto fixed bottom-tt-4 right-tt-4 z-[90] flex w-[min(calc(100vw-32px),460px)] items-center gap-tt-3 rounded-tt-panel border border-l-4 border-tt-line bg-tt-surface px-tt-4 py-tt-3 text-sm font-semibold text-tt-ink shadow-tt-panel ${noticeToneClass}`}>
      {/* 자르지 않는다. 어느 슬롯이 막고 있는지 같은 정보가 잘리면 알림의 쓸모가 없어진다. */}
      {/* 줄바꿈이 있는 안내(예: 용량이 큰 이미지 목록)를 그대로 그린다. 줄바꿈이 없는 알림에는 영향이 없다. */}
      <span className="min-w-0 flex-1 whitespace-pre-line">{notice.message}</span>
      {notice.action ? (
        <button
          type="button"
          className="tt-press shrink-0 rounded-lg border border-tt-line-strong px-2.5 py-1 text-xs font-black hover:bg-tt-surface-quiet"
          onClick={() => {
            notice.action?.onAct();
            onDismiss();
          }}
        >
          {notice.action.label}
        </button>
      ) : null}
      <button type="button" className="shrink-0 text-tt-ink-muted hover:text-tt-ink" onClick={onDismiss} aria-label="알림 닫기">
        닫기
      </button>
    </div>
  );
}
