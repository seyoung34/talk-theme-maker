"use client";

import { Maximize, Minus, Move, Plus } from "lucide-react";
import { type BubblePreviewPan } from "@/components/editor/bubblePreviewLayout";

/**
 * 보기 배율 조절.
 *
 * 핀치와 Ctrl+휠만으로는 "확대할 수 있다"는 사실이 어디에도 드러나지 않고, 마우스만 쓰는
 * 사람과 키보드 사용자에게는 통로 자체가 없다. 데스크톱에서는 현재 배율을 퍼센트로 보여 주고,
 * 모바일에서는 캔버스 아래에 +/-만 두어 편집 공간을 가리지 않게 한다.
 */
export function ZoomControls({ compact = false, percent, canZoomIn, canZoomOut, fitDisabled, onZoomIn, onZoomOut, onFit }: {
  compact?: boolean;
  percent: number;
  canZoomIn: boolean;
  canZoomOut: boolean;
  fitDisabled: boolean;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFit: () => void;
}) {
  const button = `grid place-items-center rounded-lg text-tt-ink-soft transition hover:bg-tt-surface-quiet focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tt-focus-ring disabled:opacity-35 ${compact ? "size-7 min-[360px]:size-8" : "size-8"}`;
  return (
    /*
      이 막대는 뷰포트 **안**에 있다. 전파를 멈추지 않으면 버튼을 누른 것이 "빈 자리를 두드렸다"로도
      읽혀서 두 가지가 따라온다 — 빠르게 두 번 누르면 두 번째가 더블탭으로 잡혀 배율이 맞춤으로
      되돌아가고(확대가 안 되는 것처럼 보인다), 누를 때마다 골라 둔 장식의 선택이 풀린다.
    */
    <div
      className={compact ? "flex shrink-0 items-center gap-0.5 rounded-xl border border-tt-line bg-tt-surface p-0.5 shadow-sm backdrop-blur" : "pointer-events-auto absolute bottom-2 right-2 flex items-center gap-0.5 rounded-xl border border-tt-line bg-tt-surface p-1 shadow-sm backdrop-blur"}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <button type="button" className={button} aria-label="축소" disabled={!canZoomOut} onClick={onZoomOut}><Minus size={15} /></button>
      <button type="button" className={button} aria-label="확대" disabled={!canZoomIn} onClick={onZoomIn}><Plus size={15} /></button>
      {!compact ? <span className="min-w-11 text-center text-[11px] font-black tabular-nums text-tt-ink-soft" aria-live="polite">{percent}%</span> : null}
      <button type="button" className={button} aria-label="화면에 맞추기" title="화면에 맞추기" disabled={fitDisabled} onClick={onFit}><Maximize size={15} /></button>
    </div>
  );
}


/**
 * 프레임 손잡이. `dirX`/`dirY`는 그 손잡이를 바깥으로 끌 때의 화면 좌표 방향이며, 0이면 그 축은
 * 건드리지 않는다 — 변 가운데 손잡이가 한 축만 바꾸는 근거다.
 */
export type FrameHandle = { label: string; position: string; cursor: string; dirX: number; dirY: number };


export type FrameDrag = {
  handle: FrameHandle;
  startX: number;
  startY: number;
  startWidth: number;
  startHeight: number;
  lastWidth: number;
  lastHeight: number;
  startPan: BubblePreviewPan;
};


/**
 * 위치는 24px 버튼 기준이다. 보이는 사각형은 그 안의 12px이고, 버튼이 모서리에 중심을 맞추도록
 * 절반인 12px(`-3`)만큼 물린다. WCAG 2.2의 최소 타깃 크기가 24px이라 보이는 크기로는 미달이었다.
 */
export const frameHandles: FrameHandle[] = [
  { label: "왼쪽 위", position: "-left-3 -top-3", cursor: "cursor-nwse-resize", dirX: -1, dirY: -1 },
  { label: "오른쪽 위", position: "-right-3 -top-3", cursor: "cursor-nesw-resize", dirX: 1, dirY: -1 },
  { label: "왼쪽 아래", position: "-bottom-3 -left-3", cursor: "cursor-nesw-resize", dirX: -1, dirY: 1 },
  { label: "오른쪽 아래", position: "-bottom-3 -right-3", cursor: "cursor-nwse-resize", dirX: 1, dirY: 1 },
  { label: "위", position: "-top-3 left-1/2 -translate-x-1/2", cursor: "cursor-ns-resize", dirX: 0, dirY: -1 },
  { label: "아래", position: "-bottom-3 left-1/2 -translate-x-1/2", cursor: "cursor-ns-resize", dirX: 0, dirY: 1 },
  { label: "왼쪽", position: "-left-3 top-1/2 -translate-y-1/2", cursor: "cursor-ew-resize", dirX: -1, dirY: 0 },
  { label: "오른쪽", position: "-right-3 top-1/2 -translate-y-1/2", cursor: "cursor-ew-resize", dirX: 1, dirY: 0 },
];


/**
 * 프레임(내보내는 PNG) 크기를 끌어서 조절하는 손잡이.
 *
 * 퍼센트 슬라이더를 대신한다. 프레임은 장식이 삐져나올 자리를 눈으로 맞추는 값이라 숫자보다
 * 직접 끄는 편이 맞고, 조작 대상이 미리보기 안에 있어 결과를 보면서 정할 수 있다.
 * 모서리는 가로·세로를 동시에, 변 가운데는 한 축만 바꾼다.
 */
export function FrameResizeHandles({ active, onBegin, onMove, onEnd, onKeyDown }: {
  active: boolean;
  onBegin: (handle: FrameHandle) => (event: React.PointerEvent) => void;
  onMove: (event: React.PointerEvent) => void;
  onEnd: (event: React.PointerEvent) => void;
  onKeyDown: (handle: FrameHandle) => (event: React.KeyboardEvent) => void;
}) {
  return (
    <>
      {frameHandles.map((handle) => (
        <button
          key={handle.label}
          type="button"
          aria-label={`프레임 크기 조절 (${handle.label})`}
          className={`absolute ${handle.position} ${handle.cursor} grid size-6 touch-none place-items-center rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tt-focus-ring`}
          onPointerDown={onBegin(handle)}
          onPointerMove={onMove}
          onPointerUp={onEnd}
          onPointerCancel={onEnd}
          onKeyDown={onKeyDown(handle)}
        >
          <span className={`size-3 border bg-tt-surface shadow-sm transition ${active ? "border-tt-ink ring-2 ring-tt-focus-ring" : "border-tt-line-strong"}`} />
        </button>
      ))}
    </>
  );
}


/**
 * 말풍선 본체가 끌어서 옮길 수 있다는 표시.
 *
 * 네 모서리에 점을 찍었더니 리사이즈 손잡이로 읽혔다 — 바로 바깥의 프레임 손잡이가 실제로
 * 그 모양이라 더 헷갈렸다. 본체에 걸린 동작은 이동 하나뿐이므로, 뜻이 하나로 읽히는
 * 사방 화살표를 오른쪽 아래에 하나만 둔다. `pointer-events-none`이라 본체 끌기를 가로채지 않고,
 * 끌기는 여전히 본체 어디서나 시작할 수 있다.
 */
export function BodyMoveAffordance({ active }: { active: boolean }) {
  return (
    <span
      className={`pointer-events-none absolute -bottom-1.5 -right-1.5 grid size-5 place-items-center rounded-full border bg-tt-surface shadow-sm transition ${active ? "border-tt-ink text-tt-ink" : "border-tt-line text-tt-ink-soft group-hover:border-tt-ink group-hover:text-tt-ink"}`}
      aria-hidden="true"
    >
      <Move size={11} />
    </span>
  );
}
