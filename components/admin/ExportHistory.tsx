"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { ExportRow } from "@/lib/admin/exportHistory";

const ExportPhone = dynamic(() => import("./ExportPhone"), { loading: () => <p>프리뷰 준비 중…</p> });
const time = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "medium" });
const statusNames: Record<string, string> = { succeeded: "성공", failed: "실패", pending: "대기" };
const selectStyle = "rounded-lg border border-[var(--color-outline-variant)] bg-[var(--color-surface)] p-2";
const missing = "프리뷰 파일 만료/없음";

export function ExportHistory() {
  const [platform, setPlatform] = useState("");
  const [status, setStatus] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [selected, setSelected] = useState<ExportRow>();
  const [rows, setRows] = useState<ExportRow[] | null>();
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/admin/exports?" + new URLSearchParams({ platform, status }), { signal: controller.signal })
      .then(response => response.ok ? response.json() : Promise.reject())
      .then(data => { if (!controller.signal.aborted) setRows(data); })
      .catch(() => { if (!controller.signal.aborted) setRows(null); });
    return () => controller.abort();
  }, [platform, status, refresh]);

  return <section className="grid gap-4 text-sm">
    <div className="flex flex-wrap items-center gap-3">
      <label>플랫폼 <select className={selectStyle} value={platform} onChange={e => { setRows(undefined); setPlatform(e.target.value); }}>
        <option value="">전체</option><option value="android">Android</option><option value="ios">iOS</option>
      </select></label>
      <label>상태 <select className={selectStyle} value={status} onChange={e => { setRows(undefined); setStatus(e.target.value); }}>
        <option value="">전체</option>{Object.entries(statusNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <button className={selectStyle} onClick={() => { setRows(undefined); setRefresh(n => n + 1); }}>새로고침</button>
    </div>
    <div className="overflow-x-auto rounded-2xl border border-[var(--color-outline-variant)]">
      <div className="min-w-[760px] divide-y divide-[var(--color-outline-variant)]">
        <div className="grid grid-cols-[2fr_1fr_1fr_1fr_2fr_1fr] bg-[var(--color-surface-low)] p-4 text-xs font-bold">
          {["테마 · 파일", "플랫폼", "상태", "사용자 ID", "접수 시각 (KST)", "프리뷰"].map(label => <span key={label}>{label}</span>)}
        </div>
        {rows?.map(row => <button key={row.id} onClick={() => setSelected(row)}
          className="grid w-full grid-cols-[2fr_1fr_1fr_1fr_2fr_1fr] items-center p-4 text-left hover:bg-[var(--color-surface-low)]">
          <span className="truncate pr-3 font-bold">{row.export_name || row.file_name || "이름 없음"}<small className="block truncate font-normal">{row.file_name}</small></span>
          <span>{row.platform}</span><span>{statusNames[row.status] ?? row.status}</span>
          <code>{row.user_id ?? "—"}</code><span>{time.format(new Date(row.created_at))}</span>
          <span>{row.previewable ? "파일 확인 ›" : "상세 ›"}</span>
        </button>)}
        {!rows?.length && <p role="status" className="p-5">{rows === null ? "내역을 불러오지 못했습니다." : rows ? "해당 내역이 없습니다." : "조회 중…"}</p>}
      </div>
    </div>
    {selected && <Details row={selected} close={() => setSelected(undefined)} />}
  </section>;
}

function Details({ row, close }: { row: ExportRow; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} onClose={close} aria-labelledby="export-title"
    className="m-auto max-h-[95dvh] w-[min(94vw,520px)] rounded-2xl bg-[var(--color-surface)] p-5 text-[var(--color-on-surface)] backdrop:bg-black/50">
    <div className="flex items-center justify-between gap-3">
      <h2 id="export-title" className="truncate text-lg font-bold">{row.export_name || row.file_name || "Export 상세"}</h2>
      <button className="shrink-0 p-2" onClick={() => ref.current?.close()}>닫기</button>
    </div>
    <div className="mb-4 break-all text-xs leading-5">
      <p>{row.platform} · {statusNames[row.status] ?? row.status} · {row.stage} · {row.export_backend} · {time.format(new Date(row.created_at))} KST</p>
      <p>작업 ID {row.id}</p>
      <p>{row.file_name}</p>
      {row.error_code && <p className="font-bold">오류 코드 {row.error_code}</p>}
    </div>
    {row.previewable ? <ExportPhone row={row} /> : <p>{row.status === "succeeded" && row.file_name ? "프리뷰 용량 제한 초과" : missing}</p>}
  </dialog>;
}
