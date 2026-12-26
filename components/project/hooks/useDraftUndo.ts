"use client";

import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import type { ProjectNotice as Notice } from "@/components/project/editorTypes";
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
};

export type RunWithUndo = (notice: string | Pick<Notice, "tone" | "message">, run: () => void) => void;

/** 초안을 바꾸는 동작 하나를 실행하고, 그 동작만 되돌리는 "실행 취소" 알림을 띄운다. */
export function useDraftUndo({ getDraft, replaceDraft, setNotice, undoRef, clearAutoColorUndo, announce, onRestored }: Options): RunWithUndo {
  return (notice, run) => {
    clearAutoColorUndo();
    announce("");
    const before = getDraft();
    run();
    const undo = createDraftUndo(before, getDraft());
    const base: Notice = typeof notice === "string" ? { tone: "success", message: notice } : notice;
    if (!undo) { setNotice(base); return; }
    const nextNotice: Notice = { ...base, action: { label: "실행 취소", onAct: () => {
      if (undoRef.current?.notice !== nextNotice) return;
      undoRef.current = null;
      replaceDraft(applyDraftUndo(getDraft(), undo));
      onRestored();
      announce("되돌렸어요");
    } } };
    undoRef.current = { slotIds: undo.slotIds, notice: nextNotice };
    setNotice(nextNotice);
  };
}
