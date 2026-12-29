"use client";

import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import type { ProjectNotice as Notice } from "@/components/project/editorTypes";
import type { EditorHistory } from "@/components/project/hooks/useEditorHistory";
import type { EditorUndo } from "@/components/project/hooks/useEditorNotice";
import type { ThemeDraft } from "@/lib/theme/project/draft";
import { applyDraftUndo, createDraftUndo } from "@/lib/theme/project/draftUndo";

type Options = {
  getDraft: () => ThemeDraft;
  replaceDraft: (next: ThemeDraft) => void;
  setNotice: Dispatch<SetStateAction<Notice | null>>;
  undoRef: MutableRefObject<EditorUndo | null>;
  clearAutoColorUndo: () => void;
  /** 되돌린 사실은 화면에 바로 보인다. 스크린리더에만 따로 알린다. */
  announce: (message: string) => void;
  onRestored: () => void;
  /** 편집기 이전/다음 히스토리. 동작 전체를 한 단계로 남긴다. */
  history?: Pick<EditorHistory, "begin" | "record" | "topId" | "undo">;
};

export type RunWithUndo = (notice: string | Pick<Notice, "tone" | "message">, run: () => void) => void;

/** 초안을 바꾸는 동작 하나를 실행하고, 그 동작만 되돌리는 "실행 취소" 알림을 띄운다. */
export function useDraftUndo({ getDraft, replaceDraft, setNotice, undoRef, clearAutoColorUndo, announce, onRestored, history }: Options): RunWithUndo {
  return (notice, run) => {
    clearAutoColorUndo();
    announce("");
    const before = getDraft();
    const commit = history?.begin();
    let entryId: number | null | undefined;
    try { run(); } finally { entryId = commit?.(); }
    const undo = createDraftUndo(before, getDraft());
    const base: Notice = typeof notice === "string" ? { tone: "success", message: notice } : notice;
    if (!undo) { setNotice(base); return; }
    const nextNotice: Notice = { ...base, action: { label: "실행 취소", onAct: () => {
      if (undoRef.current?.notice !== nextNotice) return;
      undoRef.current = null;
      // 맨 위 단계면 히스토리에서 한 칸 되돌린다. 그래야 "다음"으로 다시 살릴 수 있다.
      if (history && entryId != null && history.topId() === entryId) history.undo();
      else {
        const revert = () => replaceDraft(applyDraftUndo(getDraft(), undo));
        if (history) history.record(revert); else revert();
        onRestored();
      }
      announce("되돌렸어요");
    } } };
    undoRef.current = { slotIds: undo.slotIds, notice: nextNotice };
    setNotice(nextNotice);
  };
}
