"use client";

import { useAppBack } from "@/components/runtime/useAppBack";
import { mobileSheetLiveVar } from "@/components/project/mobileSheetLiveVar";
import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from "react";

export type MobileSheetSnap = "collapsed" | "half" | "full";

const snapRatio: Record<MobileSheetSnap, number> = {
  collapsed: 0.12,
  half: 0.5,
  full: 0.88,
};

// 핸들 + 섹션 탭 + 하단 여백 + 상단 테두리. 프리뷰도 이 높이를 공유한다.
const collapsedHeightPx = 44 + 52 + 12 + 1;

export const mobileSheetHeight: Record<MobileSheetSnap, string> = {
  collapsed: `calc(${collapsedHeightPx - 12}px + max(12px, env(safe-area-inset-bottom)))`,
  half: "calc(var(--tt-dvh) * 0.5)",
  full: "calc(var(--tt-dvh) * 0.88)",
};

const snapOrder: MobileSheetSnap[] = ["collapsed", "half", "full"];
const tapThreshold = 8;

function getTappedSnap(snap: MobileSheetSnap): MobileSheetSnap {
  return snap === "collapsed" ? "half" : "collapsed";
}

function getEscapedSnap(snap: MobileSheetSnap): MobileSheetSnap {
  if (snap === "full") return "half";
  return "collapsed";
}

function getHandleLabel(snap: MobileSheetSnap): string {
  return snap === "collapsed" ? "편집 패널 펼치기" : "편집 패널 접기";
}

export function MobileEditSheet({
  snap,
  onSnapChange,
  liveHeightTargetRef,
  onDraggingChange,
  ariaLabel,
  children,
}: {
  snap: MobileSheetSnap;
  onSnapChange: (snap: MobileSheetSnap) => void;
  /** 드래그 중 `--tt-mobile-sheet-live`를 직접 쓸 요소(프리뷰 영역 컨테이너). */
  liveHeightTargetRef?: RefObject<HTMLElement | null>;
  /** 드래그 시작·끝에서만 호출된다(프레임마다 호출하지 않는다). */
  onDraggingChange?: (dragging: boolean) => void;
  ariaLabel?: string;
  children: ReactNode;
}) {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const dragState = useRef<{ startY: number; startHeight: number; currentHeight: number; moved: boolean } | null>(null);
  const contentId = useId();
  const [liveHeight, setLiveHeight] = useState<number | null>(null);
  const [isInteracting, setIsInteracting] = useState(false);
  const draggingNotifiedRef = useRef(false);

  const writeLiveHeight = (heightPx: number | null) => {
    const target = liveHeightTargetRef?.current;
    if (!target) return;
    if (heightPx == null) target.style.removeProperty(mobileSheetLiveVar);
    else target.style.setProperty(mobileSheetLiveVar, `min(${Math.round(heightPx)}px, ${mobileSheetHeight.half})`);
  };
  const finishLiveDrag = () => {
    writeLiveHeight(null);
    if (draggingNotifiedRef.current) { draggingNotifiedRef.current = false; onDraggingChange?.(false); }
  };

  // 드래그 도중 언마운트돼도 부모 요소에 변수가 남지 않게 한다.
  useEffect(() => () => {
    liveHeightTargetRef?.current?.style.removeProperty(mobileSheetLiveVar);
  }, [liveHeightTargetRef]);

  const [viewport, setViewport] = useState<{ height: number; bottom: number } | null>(null);
  useEffect(() => {
    const visual = window.visualViewport;
    if (!visual) { setViewport(null); return; }
    const update = () => setViewport({ height: visual.height, bottom: Math.max(0, window.innerHeight - visual.height - visual.offsetTop) });
    update();
    visual.addEventListener("resize", update);
    visual.addEventListener("scroll", update);
    return () => { visual.removeEventListener("resize", update); visual.removeEventListener("scroll", update); };
  }, []);

  useAppBack(snap !== "collapsed", () => onSnapChange(getEscapedSnap(snap)));
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && snap !== "collapsed") {
        event.preventDefault();
        onSnapChange(getEscapedSnap(snap));
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [snap, onSnapChange]);

  const nearestSnap = (heightPx: number): MobileSheetSnap => {
    const viewport = window.visualViewport?.height || window.innerHeight || 1;
    const ratio = heightPx / viewport;
    return snapOrder.reduce((closest, candidate) =>
      Math.abs(snapRatio[candidate] - ratio) < Math.abs(snapRatio[closest] - ratio) ? candidate : closest,
    );
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    const rect = sheetRef.current?.getBoundingClientRect();
    if (!rect) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsInteracting(true);
    dragState.current = { startY: event.clientY, startHeight: rect.height, currentHeight: rect.height, moved: false };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    const state = dragState.current;
    if (!state) return;
    const delta = state.startY - event.clientY;
    if (Math.abs(delta) > tapThreshold) state.moved = true;
    const viewport = window.visualViewport?.height || window.innerHeight || 1;
    const min = Math.max(collapsedHeightPx, snapRatio.collapsed * viewport);
    const max = snapRatio.full * viewport;
    const nextHeight = Math.min(max, Math.max(min, state.startHeight + delta));
    state.currentHeight = nextHeight;
    setLiveHeight(nextHeight);
    writeLiveHeight(nextHeight);
    if (!draggingNotifiedRef.current) { draggingNotifiedRef.current = true; onDraggingChange?.(true); }
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLButtonElement>) => {
    const state = dragState.current;
    dragState.current = null;
    setIsInteracting(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (!state) return;

    // 탭과 드래그를 같은 pointer 시퀀스에서 가른다. click을 따로 듣지 않으므로 드래그 뒤에
    // 뒤늦게 도착하는 click을 눌러 둘 필요가 없다.
    onSnapChange(state.moved ? nearestSnap(state.currentHeight) : getTappedSnap(snap));
    setLiveHeight(null);
    finishLiveDrag();
  };

  const handlePointerCancel = (event: React.PointerEvent<HTMLButtonElement>) => {
    dragState.current = null;
    setIsInteracting(false);
    setLiveHeight(null);
    finishLiveDrag();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  // 키보드 조작에는 pointer 이벤트가 없다. Space의 기본 스크롤도 함께 막는다.
  const handleKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    onSnapChange(getTappedSnap(snap));
  };

  const heightStyle = liveHeight != null ? `${Math.round(liveHeight)}px` : mobileSheetHeight[snap];

  return (
    <div
      ref={sheetRef}
      data-editor-sheet=""
      role="region"
      aria-label={ariaLabel ?? "편집 패널"}
      className="!duration-[var(--tt-time-settle)] !ease-[cubic-bezier(.2,.85,.24,1.06)] motion-reduce:!duration-[var(--tt-time-reduced)] fixed inset-x-0 bottom-0 z-40 grid grid-rows-[auto_minmax(0,1fr)] overflow-hidden rounded-t-[var(--radius-modal)] border-t border-tt-line bg-tt-surface shadow-[0_-16px_48px_rgb(0_0_0_/_0.18)]"
      style={{ height: heightStyle, ...(viewport ? { bottom: viewport.bottom, maxHeight: viewport.height * 0.88 } : {}), transition: liveHeight != null ? "none" : "height var(--tt-time-control) var(--tt-ease-layout)" }}
    >
      <button
        type="button"
        className={`grid min-h-11 touch-none place-items-center gap-1 py-2.5 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-tt-focus-ring ${isInteracting ? "bg-tt-surface-quiet" : "bg-transparent"}`}
        aria-label={getHandleLabel(snap)}
        aria-controls={contentId}
        aria-expanded={snap !== "collapsed"}
        onKeyDown={handleKeyDown}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
      >
        <span className={`h-1.5 rounded-full transition-all ${isInteracting ? "w-14 bg-tt-ink shadow-[0_0_0_4px_var(--tt-line)]" : "w-11 bg-tt-line-strong"}`} aria-hidden="true" />
      </button>

      <div id={contentId} className="flex min-h-0 w-full min-w-0 flex-col gap-3 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {children}
      </div>
    </div>
  );
}
