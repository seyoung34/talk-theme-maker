"use client";

import { Maximize2, Minimize2 } from "lucide-react";

/** 후보 그리드 펼쳐 보기/간단히 보기 토글. 펼친 뒤에도 보여야 접을 수 있다. */
export function CandidateGridToggle({ expanded, onToggle, disabled = false }: { expanded: boolean; onToggle: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      className="grid size-11 shrink-0 place-items-center rounded-full text-tt-link focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring disabled:cursor-not-allowed disabled:opacity-35"
      onClick={onToggle}
      aria-pressed={expanded}
      aria-label={expanded ? "후보 간단히 보기" : "후보 펼쳐 보기"}
      title={expanded ? "간단히 보기" : "펼쳐 보기"}
    >
      <span className="grid size-8 place-items-center rounded-full border border-tt-line-strong bg-tt-surface-quiet" aria-hidden="true">
        {expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
      </span>
    </button>
  );
}
