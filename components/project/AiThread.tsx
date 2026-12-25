"use client";
import { useEffect, useRef } from "react";
import type { AiRevisionVersionEntry, AiThreadEntry } from "@/lib/theme/engineResult/aiProject";
export function AiThread({ entries, versions, onVersion }: { entries: readonly AiThreadEntry[]; versions?: AiRevisionVersionEntry[]; onVersion?: (v: AiRevisionVersionEntry) => void }) {
  const tail = useRef<HTMLDivElement>(null);
  const previousLength = useRef(entries.length);
  useEffect(() => {
    // 저장된 대화를 불러온 것은 새 답장이 아니다. 새로 이어진 말만 따라간다.
    const previous = previousLength.current;
    previousLength.current = entries.length;
    if (entries.length <= previous || (previous === 0 && entries.length > 1)) return;
    const element = tail.current;
    const scroller = element?.closest(".tt-ai-drawer");
    if (element && (!scroller || scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 160)) element.scrollIntoView?.({ block: "nearest" });
  }, [entries.length]);
  return <div role="log" aria-label="AI 대화" className="tt-ai-thread grid gap-3">{entries.map(entry => <div key={entry.id} className={entry.kind === "user" ? "tt-ai-request-bubble" : "tt-ai-reply"}><p className="whitespace-pre-wrap break-words">{entry.text}</p>{entry.intent && <span className="text-xs">{{ pending: "확인 대기", confirmed: "확정됨", edited: "요청 고침", cancelled: "취소됨", expired: "이전 요청" }[entry.intent.resolution]}</span>}</div>)}{versions?.map(v => <div key={v.revisionId} className="tt-ai-reply"><p>{v.instruction || "수정 버전"}</p><p className="text-xs">{v.chargedCredits === 0 ? (v.isFree ? "무료" : "자동 환불") : `${v.chargedCredits}크레딧`} · {{ applied: "적용", dismissed: "적용 안 함", pending: "적용 대기" }[v.decision]} · {{ succeeded: "완료", partial: "일부 완료", failed: "실패" }[v.outcome]}</p>{v.outcome !== "failed" && <button type="button" className="mt-1 min-h-11 rounded-full border border-tt-line-strong px-4 text-xs font-semibold" onClick={() => onVersion?.(v)}>이 버전 다시 보기/적용</button>}</div>)}<div ref={tail} aria-live="polite" className="sr-only">{entries.at(-1)?.text}</div></div>;
}
