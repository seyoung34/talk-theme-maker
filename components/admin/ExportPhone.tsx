"use client";

import { useEffect, useState } from "react";
import { ThemeScreensPreview } from "@/components/preview/ThemeScreensPreview";
import { ChatroomPreview } from "@/components/preview/ChatroomPreview";
import { PasscodePreview } from "@/components/preview/PasscodePreview";
import { PreviewPhoneFrame } from "@/components/project/PreviewPhoneFrame";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import type { ExportRow } from "@/lib/admin/exportHistory";
import { fetchExportPreview } from "@/lib/admin/readExportPreview";
import type { ExportPreviewCache } from "@/lib/admin/exportPreviewCache";

const scenes = { main: "친구", tabs: "채팅", chatroom: "채팅방", passcode: "잠금화면", more: "더보기" };
const template = getThemeTemplate("basic");

export default function ExportPhone({ row, cache, previous, next }: {
  row: ExportRow; cache: ExportPreviewCache; previous?: ExportRow; next?: ExportRow;
}) {
  const [scene, setScene] = useState<keyof typeof scenes>("main");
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
  const props = { ...preview, template, templateId: template.id, slots: getThemeSlots(row.platform), selections: {}, selectedSlotId: "" };
  return <>
    <div className="mb-3 flex flex-wrap justify-center gap-1">
      {(Object.keys(scenes) as (keyof typeof scenes)[]).map(key => <button key={key} aria-pressed={scene === key}
        className="rounded-lg px-2 py-1.5 aria-pressed:bg-[var(--color-surface-low)] aria-pressed:font-bold" onClick={() => setScene(key)}>{scenes[key]}</button>)}
    </div>
    <div className="grid h-[min(56dvh,620px)] place-items-center [container-type:size]">
      <PreviewPhoneFrame platform={row.platform}>
        {scene === "passcode" ? <PasscodePreview {...props} mode={mode} onModeChange={setMode} /> :
          scene === "chatroom" ? <ChatroomPreview {...props} platform={row.platform} bubbleEdits={{}} showSelectionOutline={false} /> :
          <ThemeScreensPreview {...props} section={scene} />}
      </PreviewPhoneFrame>
    </div>
    <p className="mt-3 text-center text-xs">파일에서 읽은 이미지와 색상으로 구성해 실제 말풍선 크기나 여백은 다를 수 있습니다.</p>
  </>;
}
