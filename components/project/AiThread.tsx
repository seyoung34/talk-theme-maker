"use client";
import { useEffect, useRef } from "react";
import type { AiThreadEntry } from "@/lib/theme/engineResult/aiProject";
export function AiThread({ entries }: { entries: readonly AiThreadEntry[] }) {
  const tail = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = tail.current;
    const scroller = element?.closest(".tt-ai-drawer");
    if (element && (!scroller || scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 160)) element.scrollIntoView?.({ block: "nearest" });
  }, [entries.length]);
  return <div role="log" aria-label="AI 대화" className="grid gap-3">{entries.map(entry => <div key={entry.id} className={entry.kind === "user" ? "tt-ai-request-bubble" : "tt-ai-reply"}><p className="whitespace-pre-wrap break-words">{entry.text}</p>{entry.intent && <span className="text-xs">{{ pending: "확인 대기", confirmed: "확정됨", edited: "요청 고침", cancelled: "취소됨", expired: "이전 요청" }[entry.intent.resolution]}</span>}</div>)}<div ref={tail} aria-live="polite" className="sr-only">{entries.at(-1)?.text}</div></div>;
}
