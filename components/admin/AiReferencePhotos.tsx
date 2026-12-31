"use client";
/* Blob URLs are local, ephemeral image data and cannot use Next image optimization. */
/* eslint-disable @next/next/no-img-element */

import { useEffect, useRef, useState } from "react";
import type { AiReferenceList } from "@/lib/admin/aiContracts";

type Photo = AiReferenceList["references"][number] & { url: string };
type Loaded = { brief: AiReferenceList["brief"]; photos: Photo[] };

const button = "min-h-11 rounded-lg border border-neutral-300 bg-white px-3 font-semibold";

async function get(url: string, signal: AbortSignal) {
  const response = await fetch(url, { cache: "no-store", signal });
  if (response.ok) return response;
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  throw new Error(body?.error ?? "참고 사진을 불러오지 못했습니다.");
}

/** 누르기 전에는 아무것도 받지 않는다. 사진은 메모리에만 두고 흐리게 보여 준다. */
export default function AiReferencePhotos({ jobId }: { jobId: string }) {
  const [requested, setRequested] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded>();
  const [error, setError] = useState("");
  const [sharp, setSharp] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!requested) return;
    const controller = new AbortController();
    const urls: string[] = [];
    const base = `/api/admin/ai/jobs/${encodeURIComponent(jobId)}/references`;
    (async () => {
      const list = (await (await get(base, controller.signal)).json()) as AiReferenceList;
      const photos = await Promise.all(list.references.map(async (item) => {
        const blob = await (await get(`${base}/${item.index}`, controller.signal)).blob();
        // 닫은 뒤에 도착한 파일로는 URL을 만들지 않는다.
        controller.signal.throwIfAborted();
        const url = URL.createObjectURL(blob);
        urls.push(url);
        return { ...item, url };
      }));
      controller.signal.throwIfAborted();
      setLoaded({ brief: list.brief, photos });
    })().catch((reason: unknown) => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "참고 사진을 불러오지 못했습니다.");
    });
    return () => {
      controller.abort();
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [jobId, requested, attempt]);

  useEffect(() => { if (selected === null) opener.current?.focus(); }, [selected]);

  const brief = loaded?.brief;
  const blur = sharp ? "" : "scale-110 blur-xl";
  const toggle = <button type="button" aria-pressed={sharp} className={button} onClick={() => setSharp(!sharp)}>{sharp ? "흐리게 보기" : "선명하게 보기"}</button>;
  const photo = loaded && selected !== null ? loaded.photos[selected] : undefined;

  return <div className="space-y-2">
    <h4 className="font-semibold">참고 사진</h4>
    {!requested ? <button type="button" className={button} onClick={() => setRequested(true)}>참고 사진 보기</button>
      : error ? <div><p role="alert">{error}</p><button type="button" className="min-h-11 underline" onClick={() => { setError(""); setAttempt(attempt + 1); }}>참고 사진 다시 시도</button></div>
      : !loaded ? <p role="status">참고 사진을 불러오는 중…</p>
      : !loaded.photos.length ? <p>저장된 참고 사진이 없습니다.</p>
      : <>
        {toggle}
        <ul className="grid grid-cols-2 gap-2">{loaded.photos.map((item, index) => <li key={item.index} className="min-w-0 text-xs">
          <button type="button" aria-label={`참고 사진 ${index + 1} 확대`} className="block aspect-square w-full overflow-hidden rounded-lg border border-neutral-200 bg-neutral-100"
            onClick={(event) => { opener.current = event.currentTarget; setSelected(index); }}>
            <img src={item.url} alt={`참고 사진 ${index + 1}`} draggable={false} className={`h-full w-full object-contain ${blur}`} />
          </button>
          {item.use && <span className="block break-words">용도: {item.use}</span>}
        </li>)}</ul>
      </>}
    {brief && (brief.styleTemplateId || brief.quality !== null || brief.bubbleStructure) && <dl className="text-xs">
      {brief.styleTemplateId && <div><dt className="inline font-semibold">그림체 </dt><dd className="inline break-all">{brief.styleTemplateId}</dd></div>}
      {brief.quality !== null && <div><dt className="inline font-semibold">품질 </dt><dd className="inline">{brief.quality}</dd></div>}
      {brief.bubbleStructure && <div><dt className="inline font-semibold">말풍선 구조 </dt><dd className="inline break-all">{brief.bubbleStructure}</dd></div>}
    </dl>}
    {photo && <PhotoDetail url={photo.url} name={`참고 사진 ${selected! + 1}`} sharp={sharp} toggle={toggle} close={() => setSelected(null)} />}
  </div>;
}

/** 에셋 상세와 같은 중첩 modal dialog. Esc는 이 상세만 닫는다. */
function PhotoDetail({ url, name, sharp, toggle, close }: { url: string; name: string; sharp: boolean; toggle: React.ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} aria-label="참고 사진 상세"
    onCancel={(event) => { event.preventDefault(); event.stopPropagation(); close(); }}
    onClose={(event) => { event.stopPropagation(); close(); }}
    onKeyDown={(event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      close();
    }}
    className="m-auto w-[min(92vw,720px)] rounded-xl bg-white p-4 text-sm backdrop:bg-black/70">
    <div className="flex items-start justify-between gap-2"><strong>{name}</strong><button type="button" autoFocus className={button} onClick={close}>닫기</button></div>
    <div className="mt-3 grid h-[60dvh] grid-rows-[100%] place-items-center overflow-hidden rounded-lg bg-neutral-100">
      <img src={url} alt={name} draggable={false} className={`max-h-full max-w-full object-contain ${sharp ? "" : "blur-2xl"}`} />
    </div>
    <div className="mt-2">{toggle}</div>
  </dialog>;
}
