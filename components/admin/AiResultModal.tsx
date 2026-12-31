"use client";
/* Blob URLs are local, ephemeral image data and cannot use Next image optimization. */
/* eslint-disable @next/next/no-img-element */

import { useEffect, useMemo, useRef, useState } from "react";
import { PhoneScreenPager } from "@/components/preview/PhoneScreenPager";
import { MobileScaledPreview } from "@/components/project/MobileScaledPreview";
import { ProjectPreviewPanel } from "@/components/project/ProjectPreviewPanel";
import { slotEditFromRole } from "@/components/project/projectImporterHelpers";
import { buildAiResultRecord } from "@/components/template/aiHistoryRecord";
import { withEditorColors, type PreviewRecord } from "@/components/template/userTemplateVisual";
import type { AiJobRow } from "@/lib/admin/aiContracts";
import { downloadAiJobResult } from "@/lib/theme/engineResult/client";
import { createThemeProjectAnalysis } from "@/lib/theme/project/diagnostics";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";
import AiReferencePhotos from "./AiReferencePhotos";
import { assetGroups, listAdminAssets, type AssetTile } from "./aiResultAssets";
import { exportScenes, stepExportScene, type ExportScene } from "./exportScenes";

const template = getThemeTemplate("basic");
const noop = () => {};
const bubbleRoles = ["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"] as const;
const chip = "rounded-lg px-2 py-1.5 aria-pressed:bg-[var(--color-surface-low)] aria-pressed:font-bold";

type Result = Awaited<ReturnType<typeof downloadAiJobResult>>;

function AssetGrid({ result, platform, record }: { result: Result; platform: ThemePlatform; record?: PreviewRecord }) {
  const [selected, setSelected] = useState<string | null>(null);
  // 플랫폼을 바꾼 직후 이전 플랫폼의 타일이 남지 않게 계산한 플랫폼을 함께 둔다.
  const [listed, setListed] = useState<{ platform: ThemePlatform; items: AssetTile[] }>();
  const items = useMemo(() => listed?.platform === platform ? listed.items : [], [listed, platform]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);
  const urlCache = useRef<Record<string, string>>({});
  const opener = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const cache = urlCache.current;
    return () => { for (const key of Object.keys(cache)) { URL.revokeObjectURL(cache[key]); delete cache[key]; } };
  }, []);
  useEffect(() => {
    let active = true;
    setFailed(false);
    listAdminAssets(result.manifest, result.files, platform, record)
      .then(next => {
        if (!active) return;
        const cache = urlCache.current;
        for (const item of next) cache[item.key] ??= URL.createObjectURL(item.blob);
        setUrls({ ...cache });
        setListed({ platform, items: next });
      })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [result, platform, record]);
  const index = items.findIndex(asset => asset.key === selected);
  const step = (delta: 1 | -1) => setSelected(items[(index + delta + items.length) % items.length].key);
  // 상세가 열려 있는 동안 바깥은 inert라서, DOM에서 사라진 뒤에 눌렀던 타일로 초점을 돌린다.
  useEffect(() => { if (selected === null) opener.current?.focus(); }, [selected]);
  const close = () => setSelected(null);
  return <>
    {failed && <p role="alert">에셋 목록을 만들지 못했습니다.</p>}
    {assetGroups.map(group => {
      const groupItems = items.filter(asset => asset.group === group);
      if (!groupItems.length) return null;
      return <section key={group} className="mb-5"><h4 className="mb-2 text-sm font-semibold">{group}</h4>
        <div className="grid grid-cols-4 gap-2">{groupItems.map(asset =>
          // 잠금 배경은 혼자 한 줄을 써야 뒤따르는 표시의 기본·눌림 쌍이 나란히 놓인다.
          <div key={asset.key} className={asset.roles[0] === "passcode_background" ? "col-span-4 grid grid-cols-4 gap-2" : "min-w-0"}>
            <button type="button" className="min-w-0 self-start text-left text-xs" onClick={event => { opener.current = event.currentTarget; setSelected(asset.key); }}>
              <span className="grid aspect-square grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] place-items-center overflow-hidden rounded-lg border border-neutral-200 bg-[repeating-conic-gradient(#ddd_0%_25%,#fff_0%_50%)] bg-size-[16px_16px]">{urls[asset.key] && <img src={urls[asset.key]} alt="" className="h-full w-full object-contain p-1" />}</span>
              <span className="block break-words">{asset.labels.join(", ")}</span>
            </button>
          </div>)}
        </div>
      </section>;
    })}
    {index >= 0 && <Lightbox item={items[index]} url={urls[items[index].key]} step={step} close={close} />}
  </>;
}

/** 중첩 modal dialog라 초점은 안에 갇히고, Esc는 바깥 모달이 아니라 이 상세만 닫는다. */
function Lightbox({ item, url, step, close }: { item: AssetTile; url: string; step: (delta: 1 | -1) => void; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [dark, setDark] = useState(false);
  useEffect(() => { ref.current?.showModal(); }, []);
  const name = item.labels.join(", ");
  const button = "min-h-11 rounded-lg border border-neutral-300 px-3";
  return <dialog ref={ref} aria-label="에셋 상세"
    onCancel={event => { event.preventDefault(); event.stopPropagation(); close(); }}
    onClose={event => { event.stopPropagation(); close(); }}
    onKeyDown={event => {
      if (event.key !== "Escape" && event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") close(); else step(event.key === "ArrowRight" ? 1 : -1);
    }}
    className="m-auto w-[min(92vw,576px)] rounded-xl bg-white p-4 text-sm backdrop:bg-black/70">
    <div className="flex items-start justify-between gap-2"><strong className="min-w-0 break-words">{name}</strong><button type="button" autoFocus className={`${button} shrink-0`} onClick={close}>닫기</button></div>
    <div className={`mt-3 grid h-72 grid-rows-[100%] place-items-center rounded-lg p-2 ${dark ? "bg-neutral-800" : "bg-neutral-100"}`}><img src={url} alt={name} className="max-h-full max-w-full object-contain" /></div>
    <p className="mt-2 break-all text-xs">{item.roles.join(", ")} · {item.ids.join(", ")} · {item.width ?? "?"} × {item.height ?? "?"} px · {item.blob.size} bytes</p>
    <div className="mt-2 flex flex-wrap gap-2">
      <button type="button" className={button} onClick={() => step(-1)}>이전 에셋</button>
      <button type="button" className={button} onClick={() => step(1)}>다음 에셋</button>
      <button type="button" className={button} onClick={() => setDark(!dark)}>배경 {dark ? "밝게" : "어둡게"}</button>
    </div>
  </dialog>;
}

/** 사용자의 AI 원본 결과를 관리자에게 읽기 전용으로 보여 준다. 받은 파일은 메모리에만 두고 저장하지 않는다. */
export default function AiResultModal({ job, close }: { job: AiJobRow; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  // 참고 사진을 쓴 결과는 사람을 닮을 수 있다. 누르기 전에는 받지도, 열람 기록을 남기지도 않는다.
  const [revealed, setRevealed] = useState(!job.has_references);
  const [platform, setPlatform] = useState<ThemePlatform>("android");
  const [scene, setScene] = useState<ExportScene>("main");
  const [result, setResult] = useState<Result>();
  const [message, setMessage] = useState("");
  const [assembled, setAssembled] = useState<{ platform: ThemePlatform; record: PreviewRecord }>();
  const [failedPlatform, setFailedPlatform] = useState<ThemePlatform>();
  const [fallbackPlatform, setFallbackPlatform] = useState<ThemePlatform>();
  const [attempt, setAttempt] = useState(0);
  const [inputs, setInputs] = useState<{concept: string | null; thread: {id: string; text: string; job: {status: string} | null}[]} | null>(null);
  const [inputError, setInputError] = useState("");
  const [inputAttempt, setInputAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/admin/ai/jobs/${encodeURIComponent(job.id)}/inputs`, { cache: "no-store", signal: controller.signal })
      .then(async response => { if (!response.ok) throw new Error("입력 기록을 불러오지 못했습니다."); return response.json(); })
      .then(data => setInputs(data)).catch(error => { if (!controller.signal.aborted) setInputError(error.message); });
    return () => controller.abort();
  }, [job.id, inputAttempt]);
  useEffect(() => {
    if (!revealed) return;
    const controller = new AbortController();
    downloadAiJobResult(job.id, { baseUrl: "/api/admin/ai/jobs", cache: false, proxyOnly: true, signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setResult(data); })
      .catch((error: unknown) => { if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : "결과를 불러오지 못했습니다."); });
    return () => controller.abort();
  }, [job.id, revealed, attempt]);
  useEffect(() => {
    if (!result) return;
    let active = true;
    buildAiResultRecord(result, { engineJobId: job.engine_job_id, titleKo: job.title_ko ?? null, createdAt: job.created_at, updatedAt: job.created_at }, platform, issues => { if (active) setFallbackPlatform(issues ? platform : undefined); })
      .then(withEditorColors).then(record => { if (active) { setAssembled({ platform, record }); setFailedPlatform(undefined); } })
      .catch(() => { if (active) setFailedPlatform(platform); });
    return () => { active = false; };
  }, [result, platform, job.engine_job_id, job.created_at, job.title_ko]);
  const current = assembled?.platform === platform ? assembled : undefined;
  const assemblyFailed = failedPlatform === platform;
  const column = "p-4 xl:min-h-0 xl:overflow-y-auto";
  return <dialog ref={ref} onClose={event => { if (event.target === event.currentTarget) close(); }} aria-labelledby="ai-result-title"
    className="m-auto h-[92dvh] max-h-[92dvh] w-[min(92vw,1360px)] max-w-none flex-col overflow-hidden rounded-2xl bg-white p-0 text-[var(--color-on-surface)] backdrop:bg-black/50 open:flex">
    <header className="shrink-0 border-b border-neutral-200 bg-white p-4">
      <div className="flex items-center gap-2">
        <h2 id="ai-result-title" className="min-w-0 flex-1 truncate text-lg font-bold">{job.title_ko || "AI 생성 결과"}</h2>
        {(["android", "ios"] as const).map(value => <button type="button" key={value} aria-pressed={platform === value} className={chip} onClick={() => setPlatform(value)}>{value === "ios" ? "iOS" : "Android"}</button>)}
        <button type="button" className="shrink-0 p-2" onClick={close}>닫기</button>
      </div>
      <p className="text-xs">AI 원본 결과 — 사용자가 편집한 내용은 포함되지 않음</p>
      <p className="break-all text-xs">작업 ID {job.id} · {job.status} · ${job.cost_usd ?? "미집계"}</p>
    </header>
    {/* 좁은 화면에서는 프리뷰 → 에셋 → 입력 순서로 쌓는다. */}
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto xl:grid xl:overflow-hidden xl:grid-cols-[300px_minmax(0,1fr)_380px] xl:grid-rows-[minmax(0,1fr)]">
      <section className={`${column} order-3 space-y-4 text-sm xl:order-1 xl:border-r xl:border-neutral-200`}><h3 className="font-bold">입력과 수정 지시</h3>
        {inputError ? <div><p role="alert">{inputError}</p><button type="button" className="min-h-11 underline" onClick={() => { setInputError(""); setInputAttempt(inputAttempt + 1); }}>입력 기록 다시 시도</button></div>
          : inputs ? <>
            <div><h4 className="font-semibold">컨셉 문장</h4><p className="whitespace-pre-wrap break-words">{inputs.concept || "기록 없음"}</p></div>
            <div><h4 className="font-semibold">수정 지시</h4>{inputs.thread.length ? inputs.thread.map(item => <p className="mt-2 whitespace-pre-wrap break-words" key={item.id}>{item.text} <span className="text-xs text-neutral-500">({item.job?.status ?? "상태 없음"})</span></p>) : <p>기록 없음</p>}</div>
          </> : <p role="status">입력 기록을 불러오는 중…</p>}
        <p>생성 시각 {new Date(job.created_at).toLocaleString("ko-KR")}</p>
        {job.has_references && <AiReferencePhotos jobId={job.id} />}
      </section>
      {revealed ? <>
        <section className={`${column} order-2 border-t border-neutral-200 xl:border-t-0`}><h3 className="mb-3 font-bold">생성된 에셋</h3>
          {fallbackPlatform === platform && <p role="status" className="mb-3 text-sm">말풍선을 조립하지 못했습니다. 미리보기의 말풍선은 생성 결과가 아닐 수 있습니다.</p>}
          {result ? <AssetGrid result={result} platform={platform} record={current?.record} />
            : message ? <div><p role="alert">{message}</p><button type="button" className="min-h-11 underline" onClick={() => { setMessage(""); setAttempt(attempt + 1); }}>다시 시도</button></div>
            : <p role="status">결과를 준비하고 있습니다…</p>}
        </section>
        <section className={`${column} order-1 xl:order-3 xl:border-l xl:border-neutral-200`}>
          {assemblyFailed ? <p role="alert">결과를 화면으로 조립하지 못했습니다.</p>
            : current ? <ResultPhone assembled={current} platform={platform} scene={scene} setScene={setScene} />
            : <p>{message ? "결과를 불러오지 못해 미리보기를 표시할 수 없습니다." : "미리보기를 기다리는 중입니다."}</p>}
        </section>
      </> : <div className="order-1 grid content-start justify-items-center gap-3 rounded-xl bg-[var(--color-surface-low)] p-8 text-center text-sm xl:order-2 xl:col-span-2">
        <p>참고 사진을 사용한 작업이라 가려 두었습니다. 결과에 사진 속 사람을 닮은 그림이 있을 수 있습니다.</p>
        <button type="button" className="min-h-11 rounded-lg border border-[var(--color-outline-variant)] bg-white px-4 font-bold" onClick={() => setRevealed(true)}>결과 표시</button>
      </div>}
    </div>
  </dialog>;
}

function ResultPhone({ assembled, platform, scene, setScene }: { assembled: { platform: ThemePlatform; record: PreviewRecord }; platform: ThemePlatform; scene: ExportScene; setScene: (scene: ExportScene) => void }) {
  const [mode, setMode] = useState<"number" | "pattern">("number");
  const preview = useMemo(() => {
    if (!assembled) return undefined;
    const { record } = assembled;
    const slots = getThemeSlots(assembled.platform);
    const { geometry, markers, insets, stretch, flipX } = record.bubbleEdits;
    return {
      platform: assembled.platform,
      slots,
      colors: record.colors,
      selections: record.candidateSelections,
      analysis: createThemeProjectAnalysis(template, assembled.platform, slots, record.uploads, record.colors, record.candidateSelections),
      bubbleEdits: Object.fromEntries(bubbleRoles.map(role => [role, slotEditFromRole(role, slots, geometry, markers, insets, stretch, flipX ?? {})])),
    };
  }, [assembled]);

  if (!preview || preview.platform !== platform) return <p role="status">결과를 준비하고 있습니다…</p>;
  const { platform: previewPlatform, ...panel } = preview;
  return <>
    <div className="mb-3 flex flex-wrap justify-center gap-1">
      {(Object.keys(exportScenes) as ExportScene[]).map(key => <button type="button" key={key} aria-pressed={scene === key} className={chip} onClick={() => setScene(key)}>{exportScenes[key]}</button>)}
    </div>
    <PhoneScreenPager className="justify-center" onPrevious={() => setScene(stepExportScene(scene, -1))} onNext={() => setScene(stepExportScene(scene, 1))}>
      <div className="h-[min(56dvh,620px)] w-[calc(min(56dvh,620px)*1080/2340)] min-w-0">
        <MobileScaledPreview section="main">
          <ProjectPreviewPanel {...panel} activeSection={scene} template={template} templateId={template.id}
            passcodeMode={previewPlatform === "android" ? mode : "number"} onPasscodeModeChange={setMode} onSelectSlot={noop}
            className="h-full w-full" deviceFrame readOnly hideContrastWarning showSelectionOutline={false} />
        </MobileScaledPreview>
      </div>
    </PhoneScreenPager>
  </>;
}
