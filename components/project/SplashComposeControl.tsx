"use client";

import { useState } from "react";
import { isSplashComposeSlot } from "@/components/project/slotRoles";
import { buildSlotCandidates, getSelectedUpload, type SlotUploads, type SlotColors, type SlotCandidateSelections } from "./projectModel";
import type { ThemeAssetSlot, ThemeTemplate, ThemeTemplateId } from "@/lib/theme/templates";
import type { AdminAssetCandidate } from "@/lib/theme/adminAssets";

type Props = {
  slot: ThemeAssetSlot; slots: ThemeAssetSlot[]; uploads: SlotUploads; colors: SlotColors;
  selections: SlotCandidateSelections; templateId: ThemeTemplateId; template: ThemeTemplate;
  adminAssets: Array<AdminAssetCandidate & { previewUrl?: string }>;
  onUpload: (slot: ThemeAssetSlot, files: readonly File[]) => void;
};

export function SplashComposeControl(props: Props) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  if (!isSplashComposeSlot(props.slot)) return null;
  const generate = async () => {
    setBusy(true); setMessage("");
    try {
      const sources = new Map<string, File | string>();
      const userSources = new Map<string, File | string>();
      for (const slot of props.slots.filter(slot => slot.platform === "android")) {
        const upload = getSelectedUpload(slot, props.uploads, props.selections, props.slots);
        const selected = buildSlotCandidates(slot, props.uploads, props.colors, props.selections, props.templateId, props.template, props.slots, props.adminAssets, {}).find(candidate => candidate.selected);
        const source = upload?.file ?? selected?.previewUrl;
        if (source) {
          sources.set(slot.role, source);
          if (upload?.file || (selected?.id === props.selections[slot.id] && selected?.source !== "default")) {
            userSources.set(slot.role, source);
          }
        }
      }
      const background = userSources.get("passcode_background") ?? sources.get("passcode_background");
      if (!background) throw new Error("잠금 배경 이미지를 먼저 선택해 주세요.");
      const load = async (source: File | string) => {
        if (typeof source !== "string") return source;
        const response = await fetch(source);
        if (!response.ok) throw new Error("이미지를 불러오지 못했습니다. 배경을 다시 선택해 주세요.");
        return response.blob();
      };
      const { composeAndroidSplashes } = await import("@/lib/theme/engineResult/compose/dom/composeAndroidArtwork");
      const blobs = await composeAndroidSplashes(await load(background));
      props.onUpload(props.slot, [new File([blobs[props.slot.role === "splash" ? 0 : 1]], `${props.slot.role}.png`, { type: "image/png" })]);
      setMessage("스플래시를 만들었습니다. 배경을 바꾸면 다시 만들어 주세요.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "스플래시를 만들지 못했습니다."); }
    finally { setBusy(false); }
  };
  return <div className="grid gap-2"><button type="button" disabled={busy} onClick={generate} className="min-h-11 rounded-xl border border-tt-line px-3 text-sm font-semibold disabled:opacity-50">{busy ? "스플래시 만드는 중…" : "배경으로 스플래시 만들기"}</button><p className="text-xs text-tt-ink-soft">현재 선택한 배경으로 이 슬롯에 새 업로드를 추가합니다.</p>{message && <p role="status" className="text-sm">{message}</p>}</div>;
}
