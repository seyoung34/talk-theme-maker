"use client";

import { useEffect, useState } from "react";
import { PhoneScreenPager } from "@/components/preview/PhoneScreenPager";
import { MobileScaledPreview } from "@/components/project/MobileScaledPreview";
import { ProjectPreviewPanel } from "@/components/project/ProjectPreviewPanel";
import { exportScenes, stepExportScene, type ExportScene } from "./exportScenes";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import type { ExportRow } from "@/lib/admin/exportHistory";
import { fetchExportPreview } from "@/lib/admin/readExportPreview";
import type { ExportPreviewCache } from "@/lib/admin/exportPreviewCache";

const template = getThemeTemplate("basic");
const noop = () => {};

export default function ExportPhone({ row, cache, previous, next, scene, onSceneChange }: {
  row: ExportRow; cache: ExportPreviewCache; previous?: ExportRow; next?: ExportRow;
  scene: ExportScene; onSceneChange: (scene: ExportScene) => void;
}) {
  const [mode, setMode] = useState<"number" | "pattern">("number");
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof fetchExportPreview>>>();
  const [message, setMessage] = useState("파일을 확인하고 있습니다…");
  useEffect(() => {
    let active = true;
    cache.cancelExcept(row.id);
    cache.load(row, fetchExportPreview).then(data => {
      if (!active) return;
      setPreview(data);
      for (const other of [next, previous]) {
        if (other) void cache.load(other, fetchExportPreview).catch(() => {});
      }
    }).catch(error => {
      if (active) setMessage(error.message === "410" ? "프리뷰 파일 만료/없음" :
        error.message === "413" ? "프리뷰 용량 제한 초과" : "프리뷰 파일의 형식이나 크기를 확인해 주세요.");
    });
    return () => { active = false; };
  }, [cache, row, previous, next]);
  if (!preview) return <p role="status">{message}</p>;
  return <>
    <div className="mb-3 flex flex-wrap justify-center gap-1">
      {(Object.keys(exportScenes) as ExportScene[]).map(key => <button key={key} aria-pressed={scene === key}
        className="rounded-lg px-2 py-1.5 aria-pressed:bg-[var(--color-surface-low)] aria-pressed:font-bold" onClick={() => onSceneChange(key)}>{exportScenes[key]}</button>)}
    </div>
    <PhoneScreenPager className="justify-center" onPrevious={() => onSceneChange(stepExportScene(scene, -1))} onNext={() => onSceneChange(stepExportScene(scene, 1))}>
      {/* 폭을 폰 비율에 맞춰 두어야 화살표가 폰 바로 옆에 붙는다. 좁은 화면에서는 줄어든다. */}
      <div className="h-[min(56dvh,620px)] w-[calc(min(56dvh,620px)*1080/2340)] min-w-0">
        {/* 잠금화면·목록은 고정 px로 그려져 작은 폰에서 잘린다. 편집기 모바일처럼 기준 크기로 그린 뒤 통째로 줄인다.
            화면마다 폰 크기가 달라지지 않게 section은 고정한다. */}
        <MobileScaledPreview section="main">
          <ProjectPreviewPanel {...preview} activeSection={scene} template={template} templateId={template.id} slots={getThemeSlots(row.platform)}
            selections={{}} passcodeMode={mode} onPasscodeModeChange={setMode} onSelectSlot={noop}
            className="h-full w-full" deviceFrame readOnly hideContrastWarning showSelectionOutline={false} />
        </MobileScaledPreview>
      </div>
    </PhoneScreenPager>
    <p className="mt-3 text-center text-xs">파일의 이미지·색상·말풍선 형상을 반영합니다. 일부 Android 간접 색상과 눌림 상태 이미지는 다를 수 있습니다.</p>
  </>;
}
