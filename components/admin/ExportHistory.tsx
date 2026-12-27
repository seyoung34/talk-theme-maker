"use client";

import { ExportPreviewCache } from "@/lib/admin/exportPreviewCache";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { ExportRow } from "@/lib/admin/exportHistory";
import { stepExportScene, type ExportScene } from "./exportScenes";

const ExportPhone = dynamic(() => import("./ExportPhone"), { loading: () => <p>프리뷰 준비 중…</p> });
const time = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "medium" });
const statusNames: Record<string, string> = { succeeded: "성공", failed: "실패", pending: "대기" };
const selectStyle = "rounded-lg border border-[var(--color-outline-variant)] bg-[var(--color-surface)] p-2";
const missing = "프리뷰 파일 만료/없음";
const stepStyle = "grid size-9 place-items-center rounded-full text-lg hover:bg-[var(--color-surface)] disabled:opacity-35";

/** 서버 화면을 다시 부르지 않고 주소만 바꾼다. Next의 useSearchParams가 함께 갱신된다. */
function setQuery(changes: Record<string, string>) {
  const search = new URLSearchParams(window.location.search);
  for (const [key, value] of Object.entries(changes)) {
    if (value) search.set(key, value);
    else search.delete(key);
  }
  window.history.replaceState(null, "", `${window.location.pathname}?${search}`);
}

function fetchRows(params: Record<string, string>, signal: AbortSignal): Promise<ExportRow[]> {
  return fetch("/api/admin/exports?" + new URLSearchParams(params), { signal })
    .then(response => response.ok ? response.json() : Promise.reject());
}

export function ExportHistory() {
  const [cache] = useState(() => new ExportPreviewCache());
  useEffect(() => () => cache.clear(), [cache]);
  const searchParams = useSearchParams();
  const platform = searchParams.get("platform") ?? "";
  const status = searchParams.get("status") ?? "";
  const q = searchParams.get("q") ?? "";
  const job = searchParams.get("job") ?? "";
  const [refresh, setRefresh] = useState(0);
  const key = JSON.stringify([platform, status, q, refresh]);
  const [loaded, setLoaded] = useState<{ key: string; rows: ExportRow[] | null }>();
  const rows = loaded?.key === key ? loaded.rows : undefined;
  useEffect(() => {
    const controller = new AbortController();
    fetchRows({ platform, status, q }, controller.signal)
      .then(data => { if (!controller.signal.aborted) setLoaded({ key, rows: data }); })
      .catch(() => { if (!controller.signal.aborted) setLoaded({ key, rows: null }); });
    return () => controller.abort();
  }, [platform, status, q, key]);

  // 진단 탭에서 넘어온 작업은 최근 50건·현재 필터 밖일 수 있어 ID로 한 번 더 찾는다.
  const listed = rows?.find(row => row.id === job);
  const lookup = job && rows !== undefined && !listed ? job : "";
  const [found, setFound] = useState<{ id: string; row?: ExportRow; failed?: boolean }>();
  useEffect(() => {
    if (!lookup) return;
    const controller = new AbortController();
    fetchRows({ q: lookup }, controller.signal)
      .then(data => { if (!controller.signal.aborted) setFound({ id: lookup, row: data.find(row => row.id === lookup) }); })
      .catch(() => { if (!controller.signal.aborted) setFound({ id: lookup, failed: true }); });
    return () => controller.abort();
  }, [lookup]);
  const linked = found?.id === job ? found : undefined;
  const selected = job ? listed ?? linked?.row : undefined;

  return <section className="grid gap-4 text-sm">
    <div className="flex flex-wrap items-center gap-3">
      <label>플랫폼 <select className={selectStyle} value={platform} onChange={e => setQuery({ platform: e.target.value })}>
        <option value="">전체</option><option value="android">Android</option><option value="ios">iOS</option>
      </select></label>
      <label>상태 <select className={selectStyle} value={status} onChange={e => setQuery({ status: e.target.value })}>
        <option value="">전체</option>{Object.entries(statusNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <form className="flex w-full gap-2 sm:w-auto" onSubmit={event => {
        event.preventDefault();
        setQuery({ q: String(new FormData(event.currentTarget).get("q")).trim() });
      }}>
        <input key={q} name="q" type="search" defaultValue={q} aria-label="작업 ID 또는 사용자 ID" placeholder="작업 ID 또는 사용자 ID"
          className={`${selectStyle} min-w-0 flex-1 sm:w-72`} />
        <button type="submit" className={selectStyle}>검색</button>
      </form>
      <button className={selectStyle} onClick={() => setRefresh(n => n + 1)}>새로고침</button>
    </div>
    {linked && !linked.row && !listed && <p role="alert">{linked.failed ? "작업을 불러오지 못했습니다." : "작업을 찾지 못했습니다."} ({job})</p>}
    <div className="overflow-x-auto rounded-2xl border border-[var(--color-outline-variant)]">
      <div className="min-w-[760px] divide-y divide-[var(--color-outline-variant)]">
        <div className="grid grid-cols-[2fr_1fr_1fr_1fr_2fr_1fr] bg-[var(--color-surface-low)] p-4 text-xs font-bold">
          {["테마 · 파일", "플랫폼", "상태", "사용자 ID", "접수 시각 (KST)", "프리뷰"].map(label => <span key={label}>{label}</span>)}
        </div>
        {rows?.map(row => <button key={row.id} onClick={() => setQuery({ job: row.id })}
          className="grid w-full grid-cols-[2fr_1fr_1fr_1fr_2fr_1fr] items-center p-4 text-left hover:bg-[var(--color-surface-low)]">
          <span className="truncate pr-3 font-bold">{row.export_name || row.file_name || "이름 없음"}<small className="block truncate font-normal">{row.file_name}</small></span>
          <span>{row.platform}</span><span>{statusNames[row.status] ?? row.status}</span>
          <code>{row.user_id ?? "—"}</code><span>{time.format(new Date(row.created_at))}</span>
          <span>{row.expired ? "보관 만료" : row.previewable ? "파일 확인 ›" : "상세 ›"}</span>
        </button>)}
        {!rows?.length && <p role="status" className="p-5">{rows === null ? "내역을 불러오지 못했습니다." : rows ? "해당 내역이 없습니다." : "조회 중…"}</p>}
      </div>
    </div>
    {selected && <Details row={selected} cache={cache} rows={rows?.filter(item => item.previewable) ?? []} select={item => setQuery({ job: item.id })} close={() => setQuery({ job: "" })} />}
  </section>;
}

function Details({ row, rows, cache, select, close }: {
  row: ExportRow; rows: ExportRow[]; cache: ExportPreviewCache; select: (item: ExportRow) => void; close: () => void;
}) {
  const index = rows.findIndex(item => item.id === row.id);
  const previous = rows[index - 1];
  const next = index >= 0 ? rows[index + 1] : undefined;
  function move(delta: number) {
    if (index >= 0 && rows[index + delta]) select(rows[index + delta]);
  }
  // 파일을 넘겨도 보던 화면이 유지되도록 여기에 둔다.
  const [scene, setScene] = useState<ExportScene>("main");
  const stepScene = (delta: number) => setScene(current => stepExportScene(current, delta));
  const touch = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => () => cache.cancelExcept(), [cache]);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} onClose={close} aria-labelledby="export-title"
    onKeyDown={event => {
      if (event.altKey || event.ctrlKey || event.metaKey || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      stepScene(event.key === "ArrowLeft" ? -1 : 1);
    }}
    onTouchStart={({ touches }) => {
      touch.current = touches.length === 1 ? { x: touches[0].clientX, y: touches[0].clientY } : null;
    }}
    onTouchEnd={({ changedTouches }) => {
      if (!touch.current) return;
      const dx = changedTouches[0].clientX - touch.current.x;
      const dy = changedTouches[0].clientY - touch.current.y;
      touch.current = null;
      if (Math.abs(dx) >= 55 && Math.abs(dx) > 1.5 * Math.abs(dy)) stepScene(dx < 0 ? 1 : -1);
    }}
    className="m-auto max-h-[95dvh] w-[min(94vw,520px)] rounded-2xl bg-[var(--color-surface)] p-3 sm:p-4 text-[var(--color-on-surface)] backdrop:bg-black/50">
    <div className="flex items-center gap-2">
      <h2 id="export-title" className="min-w-0 flex-1 truncate text-lg font-bold">{row.export_name || row.file_name || "Export 상세"}</h2>
      {index >= 0 && <nav aria-label="Export 항목 이동" className="flex shrink-0 items-center rounded-full bg-[var(--color-surface-low)] font-bold">
        <button aria-label="이전 Export" disabled={!previous} className={stepStyle} onClick={() => move(-1)}>‹</button>
        <span aria-live="polite" className="text-xs tabular-nums">{index + 1}/{rows.length}</span>
        <button aria-label="다음 Export" disabled={!next} className={stepStyle} onClick={() => move(1)}>›</button>
      </nav>}
      <button className="shrink-0 p-2" onClick={() => ref.current?.close()}>닫기</button>
    </div>
    <div className="mb-2 break-all text-xs leading-4">
      <p>{row.platform} · {statusNames[row.status] ?? row.status} · {row.stage} · {row.export_backend} · {time.format(new Date(row.created_at))} KST</p>
      <p>작업 ID {row.id}</p>
      <p>{row.file_name}</p>
      {row.error_code && <p className="font-bold">오류 코드 {row.error_code}</p>}
    </div>
    {row.previewable ? <ExportPhone key={row.id} row={row} cache={cache} previous={previous} next={next} scene={scene} onSceneChange={setScene} /> : <p>{row.expired ? "파일 보관 기간(7일)이 지났습니다." : row.status === "succeeded" && row.file_name ? "프리뷰 용량 제한 초과" : missing}</p>}
  </dialog>;
}
