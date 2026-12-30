"use client";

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
import { exportScenes, stepExportScene, type ExportScene } from "./exportScenes";

const template = getThemeTemplate("basic");
const noop = () => {};
const bubbleRoles = ["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"] as const;
const chip = "rounded-lg px-2 py-1.5 aria-pressed:bg-[var(--color-surface-low)] aria-pressed:font-bold";

type Result = Awaited<ReturnType<typeof downloadAiJobResult>>;

/** 사용자의 AI 원본 결과를 관리자에게 읽기 전용으로 보여 준다. 받은 파일은 메모리에만 두고 저장하지 않는다. */
export default function AiResultModal({ job, close }: { job: AiJobRow; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  // 참고 사진을 쓴 결과는 사람을 닮을 수 있다. 누르기 전에는 받지도, 열람 기록을 남기지도 않는다.
  const [revealed, setRevealed] = useState(!job.has_references);
  return <dialog ref={ref} onClose={close} aria-labelledby="ai-result-title"
    className="m-auto max-h-[95dvh] w-[min(94vw,520px)] rounded-2xl bg-white p-4 text-[var(--color-on-surface)] backdrop:bg-black/50">
    <div className="flex items-center gap-2">
      <h2 id="ai-result-title" className="min-w-0 flex-1 truncate text-lg font-bold">AI 생성 결과</h2>
      <button type="button" className="shrink-0 p-2" onClick={close}>닫기</button>
    </div>
    <p className="text-xs">AI 원본 결과 — 사용자가 편집한 내용은 포함되지 않음</p>
    <p className="mb-3 break-all text-xs">작업 ID {job.id}</p>
    {revealed ? <ResultPhone job={job} /> : <div className="grid justify-items-center gap-3 rounded-xl bg-[var(--color-surface-low)] p-8 text-center text-sm">
      <p>참고 사진을 사용한 작업이라 가려 두었습니다. 결과에 사진 속 사람을 닮은 그림이 있을 수 있습니다.</p>
      <button type="button" className="min-h-11 rounded-lg border border-[var(--color-outline-variant)] bg-white px-4 font-bold" onClick={() => setRevealed(true)}>결과 표시</button>
    </div>}
  </dialog>;
}

function ResultPhone({ job }: { job: AiJobRow }) {
  const [platform, setPlatform] = useState<ThemePlatform>("android");
  const [scene, setScene] = useState<ExportScene>("main");
  const [mode, setMode] = useState<"number" | "pattern">("number");
  const [result, setResult] = useState<Result>();
  const [assembled, setAssembled] = useState<{ platform: ThemePlatform; record: PreviewRecord }>();
  const [message, setMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    downloadAiJobResult(job.id, { baseUrl: "/api/admin/ai/jobs", cache: false, proxyOnly: true, signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setResult(data); })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : "결과를 불러오지 못했습니다.");
      });
    return () => controller.abort();
  }, [job.id]);

  useEffect(() => {
    if (!result) return;
    let active = true;
    buildAiResultRecord(result, { engineJobId: job.engine_job_id, titleKo: null, createdAt: job.created_at, updatedAt: job.created_at }, platform)
      .then(withEditorColors)
      .then(record => { if (active) setAssembled({ platform, record }); })
      .catch(() => { if (active) setMessage("결과를 화면으로 조립하지 못했습니다."); });
    return () => { active = false; };
  }, [result, platform, job.engine_job_id, job.created_at]);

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

  if (message) return <p role="alert">{message}</p>;
  if (!preview || preview.platform !== platform) return <p role="status">결과를 준비하고 있습니다…</p>;
  const { platform: previewPlatform, ...panel } = preview;
  return <>
    <div className="mb-2 flex justify-center gap-1">
      {(["android", "ios"] as const).map(value => <button type="button" key={value} aria-pressed={platform === value} className={chip} onClick={() => setPlatform(value)}>{value === "ios" ? "iOS" : "Android"}</button>)}
    </div>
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
