"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useIsPresent, useReducedMotion } from "motion/react";
import type { ProjectNotice } from "@/components/project/editorTypes";

export const noticeAutoDismissMs = 2500;
/** 누를 버튼이 있는 알림. 읽고 판단해 누를 시간을 준다. */
export const actionNoticeAutoDismissMs = 6000;

const dismissMsOf = (notice: ProjectNotice) => notice.autoDismissMs ?? (notice.action ? actionNoticeAutoDismissMs : noticeAutoDismissMs);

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
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const reducedMotion = useReducedMotion();
  const isPresent = useIsPresent();
  const remainingRef = useRef(dismissMsOf(notice));

  useEffect(() => {
    dismissRef.current = onDismiss;
  }, [onDismiss]);

  useEffect(() => { remainingRef.current = dismissMsOf(notice); }, [notice]);
  useEffect(() => {
    if (notice.persistent || hovered || focused) return;
    const started = Date.now();
    const timeout = window.setTimeout(() => dismissRef.current(), remainingRef.current);
    return () => {
      window.clearTimeout(timeout);
      remainingRef.current = Math.max(0, remainingRef.current - (Date.now() - started));
    };
  }, [notice, hovered, focused]);

  // Neutral edge shades keep notices consistent with the editor palette.
  const noticeToneClass =
    notice.tone === "success"
      ? "border-l-[#666666]"
      : notice.tone === "warning"
        ? "border-l-[#444444]"
        : notice.tone === "error"
          ? "border-l-[#1a1a1a]"
          : "border-l-tt-ink-muted";

  return (
    <motion.div aria-hidden={!isPresent || undefined} inert={!isPresent || undefined} initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -12, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.96 }} transition={reducedMotion ? { duration: 0.12 } : { type: "spring", stiffness: 450, damping: 27, mass: 0.8 }} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)} onFocus={() => setFocused(true)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }} className={`tt-toast pointer-events-auto flex w-full items-center gap-tt-3 rounded-tt-panel border border-l-4 border-tt-line bg-tt-surface px-tt-4 py-tt-3 text-sm font-semibold text-tt-ink shadow-tt-panel ${noticeToneClass}`}>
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
      <button type="button" className="shrink-0 text-tt-ink-muted hover:text-tt-ink" onClick={onDismiss} aria-label={notice.dismissLabel ?? "알림 닫기"}>
        {notice.dismissLabel ?? "닫기"}
      </button>
    </motion.div>
  );
}
