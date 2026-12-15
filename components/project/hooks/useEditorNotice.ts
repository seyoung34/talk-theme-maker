"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ProjectNotice as Notice } from "@/components/project/editorTypes";
import type { AutoColorSnapshot } from "@/lib/theme/project/autoColorUndo";

/**
 * 헤더 알림과 자동 색 "실행 취소" 상태를 한곳에서 관리한다.
 *
 * `undoRef`는 현재 떠 있는 알림이 실행 취소 알림일 때만 값을 가진다. 알림이 바뀌거나
 * `resetKey`(플랫폼·템플릿 전환)가 바뀌면 되돌릴 대상이 사라지므로 함께 비운다.
 */
export function useEditorNotice(resetKey: string) {
  const [notice, setNotice] = useState<Notice | null>(null);
  const undoRef = useRef<{ snapshot: AutoColorSnapshot; notice: Notice } | null>(null);

  const clearAutoColorUndo = useCallback((slotId?: string) => {
    const undo = undoRef.current;
    if (!undo || (slotId && !(slotId in undo.snapshot))) return;
    undoRef.current = null;
    setNotice((current) => (current === undo.notice ? null : current));
  }, []);

  const dismissNotice = useCallback(() => {
    if (undoRef.current?.notice === notice) undoRef.current = null;
    setNotice((current) => (current === notice ? null : current));
  }, [notice]);

  useEffect(() => { clearAutoColorUndo(); }, [resetKey, clearAutoColorUndo]);
  useEffect(() => { if (undoRef.current && notice !== undoRef.current.notice) undoRef.current = null; }, [notice]);

  return { notice, setNotice, undoRef, clearAutoColorUndo, dismissNotice };
}
