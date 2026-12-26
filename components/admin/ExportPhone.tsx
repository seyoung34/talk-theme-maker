"use client";

import { useEffect, useState } from "react";
import { ThemeScreensPreview } from "@/components/preview/ThemeScreensPreview";
import { ChatroomPreview } from "@/components/preview/ChatroomPreview";
import { PasscodePreview } from "@/components/preview/PasscodePreview";
import { PreviewPhoneFrame } from "@/components/project/PreviewPhoneFrame";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import type { ExportRow } from "@/lib/admin/exportHistory";
import { readExportPreview } from "@/lib/admin/readExportPreview";

const scenes = { main: "친구", tabs: "채팅", chatroom: "채팅방", passcode: "잠금화면", more: "더보기" };
const template = getThemeTemplate("basic");

export default function ExportPhone({ row }: { row: ExportRow }) {
  const [scene, setScene] = useState<keyof typeof scenes>("main");
  const [mode, setMode] = useState<"number" | "pattern">("number");
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof readExportPreview>>>();
  const [message, setMessage] = useState("파일을 확인하고 있습니다…");
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const response = await fetch(`/api/admin/exports/${row.id}/preview`, { signal: controller.signal });
      if (!response.ok) {
        setMessage(response.status === 410 ? "프리뷰 파일 만료/없음" : response.status === 413 ? "프리뷰 용량 제한 초과" : "파일을 불러오지 못했습니다.");
        return;
      }
      const data = await readExportPreview(await response.arrayBuffer(), row.platform);
      if (!controller.signal.aborted) setPreview(data);
    }
    load().catch(() => { if (!controller.signal.aborted) setMessage("프리뷰 파일의 형식이나 크기를 확인해 주세요."); });
    return () => controller.abort();
  }, [row]);
  if (!preview) return <p role="status">{message}</p>;
  const props = { ...preview, template, templateId: template.id, slots: getThemeSlots(row.platform), selections: {}, selectedSlotId: "" };
  return <>
    <div className="mb-3 flex flex-wrap justify-center gap-1">
      {(Object.keys(scenes) as (keyof typeof scenes)[]).map(key => <button key={key} aria-pressed={scene === key}
        className="rounded-lg px-2 py-1.5 aria-pressed:bg-[var(--color-surface-low)] aria-pressed:font-bold" onClick={() => setScene(key)}>{scenes[key]}</button>)}
    </div>
    <div className="grid h-[min(60dvh,620px)] place-items-center [container-type:size]">
      <PreviewPhoneFrame platform={row.platform}>
        {scene === "passcode" ? <PasscodePreview {...props} mode={mode} onModeChange={setMode} /> :
          scene === "chatroom" ? <ChatroomPreview {...props} platform={row.platform} bubbleEdits={{}} showSelectionOutline={false} /> :
          <ThemeScreensPreview {...props} section={scene} />}
      </PreviewPhoneFrame>
    </div>
    <p className="mt-3 text-center text-xs">파일에서 읽은 이미지와 색상으로 구성해 실제 말풍선 크기나 여백은 다를 수 있습니다.</p>
  </>;
}
