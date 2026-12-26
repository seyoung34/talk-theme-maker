"use client";

import { useAppChannel } from "@/components/runtime/AppChannelProvider";
import { getPersistenceNotice } from "@/lib/theme/project/persistenceNotice";
import { useCallback, useEffect, useRef, useState } from "react";
import { prebakeAutosave } from "@/components/template/thumbnailPrebake";
import type { AutosaveStatus } from "@/components/project/autosaveStatus";
import {
  AutosaveQuotaExceededError,
  clearAutosaveDraft,
  writeAutosaveDraft,
  type EditorAutosaveInput,
} from "@/lib/theme/project/autosaveDraft";
import type { EditorMode } from "@/lib/theme/project/draft";
import { trackAnalyticsEvent } from "@/lib/analytics/ga4";

/** 편집을 멈춘 뒤 이 시간이 지나면 저장한다. 타이핑·드래그 중에 매번 쓰지 않기 위한 값이다. */
export const autosaveDebounceMs = 2500;

/**
 * 부트스트랩이 "이 초안으로 시작한다"를 확정하기 전에는 저장하지 않는다.
 * 확정 전에 쓰면 사용자가 이어할지 답하기도 전에 기존 레코드를 덮어쓴다.
 */
export type AutosaveArm =
  | { state: "pending" }
  /**
   * `expectedUpdatedAt`은 이 탭이 이어받은 레코드의 시각. 새로 시작했으면 null.
   * `startsNewWork`면 그 레코드를 이어 쓰지 않고 첫 저장에서 새 작업으로 교체한다(숨겨진 role 값을 물려받지 않는다).
   */
  | { state: "armed"; expectedUpdatedAt: number | null; startsNewWork?: boolean };

export type AutosaveFlushResult = "saved" | "unchanged" | "conflict" | "failed" | "unavailable";

type UseEditorAutosaveOptions = {
  arm: AutosaveArm;
  mode: EditorMode;
  draftSignature: string;
  /** 저장 직전에 현재 편집 상태를 읽는다. 저장 시점의 값이어야 하므로 콜백으로 받는다. */
  getSnapshot: () => EditorAutosaveInput;
  /** 저장 성공 뒤 현재 편집 출처를 세션 기준으로 확정한다. replace 의도가 다음 진입까지 남지 않게 한다. */
  onSaved?: () => void;
};

export function useEditorAutosave({ arm, mode, draftSignature, getSnapshot, onSaved }: UseEditorAutosaveOptions) {
  const { channel } = useAppChannel();
  const notice = getPersistenceNotice(channel);
  const [status, setStatus] = useState<AutosaveStatus>("idle");
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const getSnapshotRef = useRef(getSnapshot);
  getSnapshotRef.current = getSnapshot;
  const draftSignatureRef = useRef(draftSignature);
  draftSignatureRef.current = draftSignature;

  const savedSignatureRef = useRef<string | null>(null);
  // 기준선은 렌더 없이도 바뀐다(무장·초안 교체). 이탈 경고가 읽는 값이라 state로도 비춘다.
  const [savedSignature, setSavedSignature] = useState<string | null>(null);
  const setBaseline = useCallback((signature: string | null) => {
    savedSignatureRef.current = signature;
    setSavedSignature(signature);
  }, []);
  const expectedUpdatedAtRef = useRef<number | null>(null);
  // 기존 레코드를 남긴 채 새 작업을 시작했다. 다음 저장 한 번이 그 레코드를 이어 쓰지 않고 교체한다.
  const startsNewWorkRef = useRef(false);
  // 다른 탭이 같은 레코드를 쓰고 있으면 이 탭의 저장을 멈춘다. 새로고침하거나, 정리할 때 그 레코드가 이미 없어졌어야 되살아난다.
  const stoppedRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  // 저장과 정리가 겹치면 정리 뒤에 저장이 끝나면서 레코드가 되살아난다. 순서를 강제한다.
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());

  // 큐에 남은 작업 수. 쓰는 중에는 레코드가 곧 바뀌므로 기준선이 지금 초안과 같아도 저장된 것이 아니다.
  const pendingWritesRef = useRef(0);
  const [hasPendingWrites, setHasPendingWrites] = useState(false);
  // 초안 교체·정리로 기준선을 다시 잡은 횟수. 그 전에 시작한 저장이 늦게 끝나면서 새 기준선을 덮지 않게 한다.
  const baselineEpochRef = useRef(0);

  const enqueue = useCallback(<T,>(task: () => Promise<T>) => {
    pendingWritesRef.current += 1;
    setHasPendingWrites(true);
    const run = async () => {
      try {
        return await task();
      } finally {
        pendingWritesRef.current -= 1;
        if (pendingWritesRef.current === 0) setHasPendingWrites(false);
      }
    };
    const next = queueRef.current.then(run, run);
    queueRef.current = next.catch(() => undefined);
    return next;
  }, []);

  /** 다른 탭이 레코드를 가져갔다. 멈춤과 화면 상태는 항상 함께 바꾼다. */
  const stopForConflict = useCallback(() => {
    stoppedRef.current = true;
    setStatus("conflict");
    setMessage("다른 탭에서 같은 편집기를 열어 자동 저장을 멈췄습니다. 이 탭의 변경은 저장되지 않습니다.");
  }, []);

  const armState = arm.state;
  const armExpectedUpdatedAt = arm.state === "armed" ? arm.expectedUpdatedAt : null;
  const armStartsNewWork = arm.state === "armed" && arm.startsNewWork === true;

  // 무장 시점의 초안이 기준선이다. 방금 확정한 내용을 곧바로 다시 쓰지 않기 위해서다.
  useEffect(() => {
    if (armState !== "armed") {
      baselineEpochRef.current += 1;
      setBaseline(null);
      return;
    }
    if (savedSignatureRef.current !== null) return;
    setBaseline(draftSignatureRef.current);
    expectedUpdatedAtRef.current = armExpectedUpdatedAt;
    if (armStartsNewWork) startsNewWorkRef.current = true;
    if (armExpectedUpdatedAt !== null) {
      setLastSavedAt(armExpectedUpdatedAt);
      setStatus("saved");
    }
  }, [armState, armExpectedUpdatedAt, armStartsNewWork, setBaseline]);

  const save = useCallback(
    (): Promise<AutosaveFlushResult> =>
      enqueue(async (): Promise<AutosaveFlushResult> => {
        if (stoppedRef.current) return "conflict";
        // 앞선 쓰기를 기다리는 동안 초안이 바뀌거나 되돌아갔을 수 있다. 스냅샷과 같은 시점의 서명을 쓴다.
        const signature = draftSignatureRef.current;
        const epoch = baselineEpochRef.current;
        // debounce timer와 수동 flush가 같은 signature를 queue에 넣어도 한 번만 쓴다.
        if (savedSignatureRef.current === signature) return "unchanged";
        setStatus("saving");
        // 이전 실패 문구를 지워 둔다. 남겨 두면 재시도가 성공해도 오류 안내가 다시 떠오른다.
        setMessage(null);
        try {
          const result = await writeAutosaveDraft(getSnapshotRef.current(), expectedUpdatedAtRef.current, ...(startsNewWorkRef.current ? [{ startsNewWork: true }] : []));
          if (result.status === "stale") {
            stopForConflict();
            return "conflict";
          }
          const isCurrentBaseline = epoch === baselineEpochRef.current;
          if (isCurrentBaseline) {
            startsNewWorkRef.current = false;
            setBaseline(signature);
          }
          expectedUpdatedAtRef.current = result.record.updatedAt;
          setLastSavedAt(result.record.updatedAt);
          setStatus("saved");
          setMessage(null);
          trackAnalyticsEvent("autosave_completed", { mode });
          if (isCurrentBaseline) onSaved?.();
          prebakeAutosave(result.record);
          return "saved";
        } catch (error) {
          console.error(error);
          // 기준선을 갱신하지 않으므로 다음 편집이나 종료 flush에서 다시 시도한다.
          setStatus("error");
          setMessage(
            error instanceof AutosaveQuotaExceededError
              ? notice.autosaveQuota
              : notice.autosaveFailed,
          );
          trackAnalyticsEvent("autosave_failed", { reason: error instanceof AutosaveQuotaExceededError ? "quota" : "storage" });
          return "failed";
        }
      }),
    [enqueue, mode, notice, onSaved, setBaseline, stopForConflict],
  );

  // 새 초안은 요청과 같은 배치에서 렌더된다. 렌더된 서명을 기준선으로 삼아야 초안 교체 자체가 편집으로 저장되지 않는다.
  // 저장 effect보다 먼저 선언해 같은 커밋에서 기준선이 앞서 바뀐다. 무장 전이면 무장할 때 기준선이 잡힌다.
  const [rebaseRequest, setRebaseRequest] = useState(0);
  useEffect(() => {
    if (rebaseRequest === 0 || savedSignatureRef.current === null) return;
    baselineEpochRef.current += 1;
    setBaseline(draftSignatureRef.current);
  }, [rebaseRequest, setBaseline]);

  const isStopped = status === "conflict";
  useEffect(() => {
    if (armState !== "armed" || isStopped || stoppedRef.current) return;
    if (savedSignatureRef.current === null || savedSignatureRef.current === draftSignature) return;
    // 쓰는 동안 이전 내용으로 되돌아가면 그 쓰기가 끝나면서 기준선이 어긋난다. `savedSignature`가 바뀔 때도 다시 본다.

    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void save();
    }, autosaveDebounceMs);

    return () => {
      if (timerRef.current === null) return;
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    };
  }, [armState, draftSignature, isStopped, savedSignature, save]);

  const flushAutosave = useCallback((): Promise<AutosaveFlushResult> => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (armState !== "armed") return Promise.resolve("unavailable");
    if (stoppedRef.current) return Promise.resolve("conflict");

    if (savedSignatureRef.current === null) return Promise.resolve("unchanged");
    // 쓰는 중이면 그 쓰기가 끝난 뒤의 레코드와 비교해야 한다. 큐 뒤에 서서 판단한다.
    if (pendingWritesRef.current === 0 && savedSignatureRef.current === draftSignatureRef.current) return Promise.resolve("unchanged");
    return save();
  }, [armState, save]);

  /** 렌더를 기다리지 않는 `settled`. 저장을 기다린 뒤 이탈해도 되는지 다시 볼 때 쓴다. */
  const isSettled = useCallback(
    () => pendingWritesRef.current === 0 && !stoppedRef.current && savedSignatureRef.current !== null && savedSignatureRef.current === draftSignatureRef.current,
    [],
  );

  /**
   * 저장한 내용이 다른 곳에 안전하게 남은 시점(내 템플릿 저장·내보내기 성공)이나 새 작업을 시작할 때
   * 레코드를 지우고 기준선을 현재 초안으로 다시 잡는다.
   *
   * 다른 탭이 쓴 레코드는 지우지 않는다. 이미 충돌로 멈췄거나 먼저 시작한 저장이 늦게 충돌하면 멈춘 채로 두고,
   * 그 레코드가 사라져 실제로 정리됐을 때만 다시 저장을 시작한다.
   */
  const resetAutosave = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    startsNewWorkRef.current = false;
    baselineEpochRef.current += 1;
    setBaseline(draftSignatureRef.current);
    const showCleared = () => {
      setStatus("idle");
      setLastSavedAt(null);
      setMessage(null);
    };
    if (!stoppedRef.current) showCleared();
    void enqueue(async () => {
      // 먼저 시작한 저장이 끝난 뒤라 `expectedUpdatedAtRef`는 이 탭이 마지막으로 쓴 레코드를 가리킨다. 자동 저장을 쓰지 않는 편집은 견줄 레코드가 없다.
      const outcome = await clearAutosaveDraft(mode, armState === "armed" ? { expectedUpdatedAt: expectedUpdatedAtRef.current } : undefined);
      if (outcome === "stale") { stopForConflict(); return; }
      expectedUpdatedAtRef.current = null;
      stoppedRef.current = false;
      showCleared();
    }).catch((error) => console.error(error));
  }, [armState, enqueue, mode, setBaseline, stopForConflict]);

  /**
   * 초안을 새 시작 상태로 바꾸면서 기준선만 옮긴다. 기존 레코드와 `expectedUpdatedAt`은 그대로 두어,
   * 첫 실제 편집이 저장될 때 조건부로 교체된다. 초안을 바꾸는 setState와 같은 이벤트에서 부른다.
   */
  const rebaseAutosave = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    startsNewWorkRef.current = true;
    baselineEpochRef.current += 1;
    setRebaseRequest((count) => count + 1);
  }, []);

  /** 지금 초안이 이 기기에 저장된 내용과 같다. 다른 탭이 레코드를 가져간 상태(conflict)는 저장된 것으로 보지 않는다. */
  const settled = !hasPendingWrites && savedSignature !== null && savedSignature === draftSignature && status !== "conflict";

  return { status, lastSavedAt, message, settled, isSettled, flushAutosave, resetAutosave, rebaseAutosave };
}
