"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { aiJobEditPath } from "@/components/project/aiJobUrl";
import { useAppChannel } from "@/components/runtime/AppChannelProvider";
import { getPersistenceNotice } from "@/lib/theme/project/persistenceNotice";
import type { AiHistoryDto } from "@/lib/theme/server/aiGenerationHistory";

export default function AiHistoryList() {
  const { channel } = useAppChannel();
  const [items, setItems] = useState<AiHistoryDto[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  async function load(next?: string) {
    setBusy(true); setError(false);
    try {
      const res = await fetch(`/api/ai/jobs${next ? `?cursor=${encodeURIComponent(next)}` : ""}`,{ cache:"no-store" });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setItems(old => next ? [...old,...data.items] : data.items); setCursor(data.nextCursor);
    } catch { setError(true); } finally { setBusy(false); }
  }
  useEffect(() => { void load(); },[]);
  return <section className="my-6 rounded-tt-panel border border-tt-line bg-tt-surface p-4 sm:p-6" aria-labelledby="ai-history-title">
    <h2 id="ai-history-title" className="text-lg font-semibold">내 AI 테마</h2>
    <p className="mt-1 text-sm text-tt-ink-soft">{getPersistenceNotice(channel).aiSplit}.</p>
    {error ? <p role="alert" className="mt-3 text-sm">생성 이력을 불러오지 못했어요. <button onClick={() => void load(cursor ?? undefined)} className="underline">다시 시도</button></p> : null}
    {!busy && !error && !items.length ? <p className="mt-4 text-sm text-tt-ink-muted">아직 내역이 없어요</p> : null}
    <ul className="mt-4 grid gap-3 sm:grid-cols-2">{items.map(item => <li key={item.jobId} className="min-w-0 rounded-xl border border-neutral-200 p-3">
      {item.thumbnailUrl ? <Image unoptimized src={item.thumbnailUrl} alt="" width={72} height={72} className="mb-2 h-18 w-18 rounded-lg object-contain" /> : null}
      <h3 className="break-words font-semibold">{item.titleKo?.trim() || (item.concept.trim() ? "AI 테마" : "이전 AI 테마")}</h3><p className="mt-1 break-words text-sm text-tt-ink-soft">{item.concept}</p>
      <p className="mt-2 text-xs text-tt-ink-muted">{new Date(item.createdAt).toLocaleDateString("ko-KR")} · {item.cleanupState === "deleted" ? "삭제됨" : ({ settled:"완료", running:"생성 중", reserved:"대기 중", refunded:"종료", reconciling:"확인 중" } as Record<string,string>)[item.status] || "확인 중"}</p>
      {item.engineJobId && item.cleanupState !== "deleted" ? <Link className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4" href={aiJobEditPath(item.engineJobId)}>이어서 편집</Link> : null}
    </li>)}</ul>
    {busy ? <p role="status" className="mt-3 text-sm">불러오는 중</p> : cursor ? <button className="mt-4 min-h-11 rounded-xl border border-tt-line-strong px-4 text-sm font-semibold" onClick={() => void load(cursor)}>더 보기</button> : null}
  </section>;
}
