"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AiProjectState } from "@/lib/theme/engineResult/aiProject";
import type { ThemeDraft } from "@/lib/theme/project/draft";
import { applyDraftUndo, createDraftUndo } from "@/lib/theme/project/draftUndo";
import type { RoleDraft } from "@/lib/theme/role/projection";

/**
 * 편집기의 이전/다음 히스토리.
 *
 * 기록 단위는 사용자 의도 하나다(`begin` → 변경 → commit). 자동 색 재계산처럼 그 뒤에 따라온 파생 변화는
 * 다음 기록이나 되돌리기 직전에 `after`를 잡으면서 같은 단계에 묶인다. 되돌릴 때는 초안을 통째로 덮지 않고
 * 그 단계에서 달라진 값만 되돌린다(`draftUndo`).
 */
type Snapshot = { view: ThemeDraft; role?: RoleDraft; ai?: AiProjectState };
type Entry = { id: number; before: Snapshot; after?: Snapshot; key?: string; at: number };

export type UseEditorHistoryOptions = {
  getDraft: () => ThemeDraft;
  replaceDraft: (next: ThemeDraft) => void;
  getRoleDraft: () => RoleDraft | undefined;
  seedRoleDraft: (next: RoleDraft | undefined) => void;
  getAiProject: () => AiProjectState | undefined;
  changeAiProject: (next: AiProjectState | undefined) => void;
  /** 저장·내보내기·AI 적용 중처럼 초안을 바꾸면 안 되는 동안. */
  isBlocked: () => boolean;
  onRestored: (direction: "undo" | "redo") => void;
};

export type EditorHistory = ReturnType<typeof useEditorHistory>;

const limit = 50;
/** 색 끌기처럼 같은 값을 잇달아 바꾸는 입력은 한 단계로 묶는다. */
const mergeWindowMs = 1000;

function aiApplied(ai: AiProjectState | undefined) {
  return ai ? `${ai.jobId}|${ai.appliedRevision}|${ai.appliedAt}|${ai.applied?.background}|${JSON.stringify(ai.baseline)}` : "";
}

/** AI 연결 중 테마에 적용한 상태만 되돌린다. 대화와 버전 목록은 지금 것을 남긴다. */
function restoreAi(current: AiProjectState | undefined, from: AiProjectState | undefined, to: AiProjectState | undefined) {
  if (!to) return undefined;
  if (!current || current.jobId !== to.jobId) return to;
  const versions = current.versions?.map((version) => {
    const changed = from?.versions?.find((item) => item.revisionId === version.revisionId)?.decision !== to.versions?.find((item) => item.revisionId === version.revisionId)?.decision;
    const target = to.versions?.find((item) => item.revisionId === version.revisionId);
    return changed && target ? { ...version, decision: target.decision } : version;
  });
  return { ...current, baseline: to.baseline, applied: to.applied, appliedRevision: to.appliedRevision, appliedAt: to.appliedAt, ...(versions ? { versions } : {}) };
}

export function useEditorHistory(options: UseEditorHistoryOptions) {
  const latest = useRef(options);
  latest.current = options;
  const past = useRef<Entry[]>([]);
  const future = useRef<Entry[]>([]);
  const open = useRef(false);
  const nextId = useRef(0);
  const [status, setStatus] = useState({ canUndo: false, canRedo: false, revision: 0 });

  const publish = useCallback((restored = false) => {
    setStatus((current) => {
      const canUndo = past.current.length > 0, canRedo = future.current.length > 0;
      if (!restored && current.canUndo === canUndo && current.canRedo === canRedo) return current;
      return { canUndo, canRedo, revision: current.revision + (restored ? 1 : 0) };
    });
  }, []);

  const snapshot = useCallback((): Snapshot => {
    const { getDraft, getRoleDraft, getAiProject } = latest.current;
    return { view: getDraft(), role: getRoleDraft(), ai: getAiProject() };
  }, []);

  /** 변경 직전에 부르고, 돌려받은 함수를 변경 직후(await 없이)에 부른다. 겹쳐 부르면 바깥 기록 하나로 남는다. */
  const begin = useCallback((key?: string): (() => number | null) => {
    if (open.current) return () => null;
    const top = past.current.at(-1);
    const now = Date.now();
    if (key && top && !top.after && top.key === key && !future.current.length && now - top.at < mergeWindowMs) {
      top.at = now;
      return () => top.id;
    }
    open.current = true;
    const before = snapshot();
    return () => {
      open.current = false;
      const { getDraft, getAiProject } = latest.current;
      if (getDraft() === before.view && aiApplied(getAiProject()) === aiApplied(before.ai)) return null;
      const previous = past.current.at(-1);
      if (previous && !previous.after) previous.after = before;
      const entry: Entry = { id: ++nextId.current, before, key, at: now };
      past.current = [...past.current, entry].slice(-limit);
      future.current = [];
      publish();
      return entry.id;
    };
  }, [publish, snapshot]);

  const record = useCallback(<T,>(run: () => T, key?: string): T => {
    const commit = begin(key);
    try { return run(); } finally { commit(); }
  }, [begin]);

  const restore = useCallback((from: Snapshot, to: Snapshot) => {
    const { getDraft, replaceDraft, seedRoleDraft, getAiProject, changeAiProject } = latest.current;
    const diff = createDraftUndo(to.view, from.view);
    const view = diff ? applyDraftUndo(getDraft(), diff) : getDraft();
    // 숨은 플랫폼의 role은 화면 초안에 없으므로 정본도 함께 되돌린다.
    if (to.role) seedRoleDraft(to.role);
    replaceDraft(view);
    if (aiApplied(from.ai) !== aiApplied(to.ai)) changeAiProject(restoreAi(getAiProject(), from.ai, to.ai));
  }, []);

  const step = useCallback((direction: "undo" | "redo") => {
    if (latest.current.isBlocked()) return false;
    const source = direction === "undo" ? past : future;
    const entry = source.current.at(-1);
    if (!entry) return false;
    entry.after ??= snapshot();
    source.current = source.current.slice(0, -1);
    if (direction === "undo") { future.current = [...future.current, entry]; restore(entry.after, entry.before); }
    else { past.current = [...past.current, entry]; restore(entry.before, entry.after); }
    latest.current.onRestored(direction);
    publish(true);
    return true;
  }, [publish, restore, snapshot]);

  const undo = useCallback(() => step("undo"), [step]);
  const redo = useCallback(() => step("redo"), [step]);
  const topId = useCallback(() => past.current.at(-1)?.id ?? null, []);
  const clear = useCallback(() => { past.current = []; future.current = []; open.current = false; publish(); }, [publish]);

  return useMemo(() => ({ ...status, begin, record, undo, redo, topId, clear }), [status, begin, record, undo, redo, topId, clear]);
}

const textInputTypes = new Set(["", "text", "search", "email", "url", "tel", "password", "number"]);

/** 글자를 입력하는 자리에서는 브라우저의 실행 취소를 쓴다. */
function isTextEntry(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLTextAreaElement || target.isContentEditable) return true;
  return target instanceof HTMLInputElement && textInputTypes.has(target.getAttribute("type")?.toLowerCase() ?? "");
}

/** Ctrl/Cmd+Z 이전, Ctrl/Cmd+Shift+Z·Ctrl+Y 다음. 대화상자 안에서는 가로채지 않는다. */
export function useEditorHistoryShortcuts(undo: () => boolean, redo: () => boolean) {
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || !(event.ctrlKey || event.metaKey) || isTextEntry(event.target)) return;
      if (event.target instanceof Element && event.target.closest("[role=dialog], [role=alertdialog]")) return;
      // 한글 입력 상태에서는 `key`가 자모라 물리 키로도 본다.
      const key = event.code === "KeyZ" || event.key.toLowerCase() === "z" ? "z" : event.code === "KeyY" || event.key.toLowerCase() === "y" ? "y" : "";
      const action = key === "z" ? (event.shiftKey ? redo : undo) : key === "y" && event.ctrlKey && !event.shiftKey ? redo : null;
      if (!action) return;
      event.preventDefault();
      action();
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [undo, redo]);
}
