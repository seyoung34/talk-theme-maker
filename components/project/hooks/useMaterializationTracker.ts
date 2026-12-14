"use client";

import { useCallback, useRef, useState } from "react";
import type { ProjectNotice } from "@/components/project/editorTypes";
import { createLatestRequestTracker } from "@/lib/theme/project/materializeFile";

/**
 * 아직 초안에 들어가지 않은 파일 읽기·변환 작업의 추적.
 *
 * 파일 선택 직후에는 초안에 File이 없으므로, 저장·내보내기·이탈이 그 빈 초안을 소비하지 않도록
 * 실제 materialize 작업을 따로 센다. 저장·내보내기 차단과 플랫폼 전환 차단이 같은 카운트를 읽는다.
 */
export function useMaterializationTracker({ setNotice }: { setNotice: (notice: ProjectNotice) => void }) {
  const uploadRequestTrackerRef = useRef(createLatestRequestTracker());
  const pendingSlotReadTasksRef = useRef(new Map<string, Set<Promise<void>>>());
  const pendingSlotReadCountRef = useRef(0);
  const [pendingSlotReadCount, setPendingSlotReadCount] = useState(0);
  const pendingBubbleDecorationReadsRef = useRef(false);
  const [pendingBubbleDecorationReads, setPendingBubbleDecorationReads] = useState(false);
  // 슬롯 키로 결과를 쓰는데 await가 끼는 작업(말풍선 짝 복사의 fetch, 추천 에셋 파일 변환). 끝나기 전에 플랫폼이 바뀌면 이전 플랫폼의
  // 슬롯 키가 새 뷰에 써진다. 저장·내보내기 차단(`blockWhileMaterializationPending`)과는 따로 세어, 그쪽 동작은 바꾸지 않고 전환만 막는다.
  const platformBoundInflightRef = useRef(0);

  const updatePendingSlotReadCount = useCallback(() => {
    const count = [...pendingSlotReadTasksRef.current.values()].reduce((total, tasks) => total + tasks.size, 0);
    pendingSlotReadCountRef.current = count;
    setPendingSlotReadCount(count);
  }, []);

  const invalidatePendingSlotUpload = useCallback((slotId: string) => {
    uploadRequestTrackerRef.current.invalidate(slotId);
    pendingSlotReadTasksRef.current.delete(slotId);
    updatePendingSlotReadCount();
  }, [updatePendingSlotReadCount]);

  const handleBubbleDecorationReadPendingChange = useCallback((pending: boolean) => {
    pendingBubbleDecorationReadsRef.current = pending;
    setPendingBubbleDecorationReads(pending);
  }, []);

  const trackPendingSlotRead = useCallback((slotId: string, task: Promise<void>) => {
    const tasks = pendingSlotReadTasksRef.current.get(slotId) ?? new Set<Promise<void>>();
    tasks.add(task);
    pendingSlotReadTasksRef.current.set(slotId, tasks);
    updatePendingSlotReadCount();
    const settle = () => {
      const currentTasks = pendingSlotReadTasksRef.current.get(slotId);
      if (currentTasks) {
        currentTasks.delete(task);
        if (currentTasks.size === 0) pendingSlotReadTasksRef.current.delete(slotId);
        updatePendingSlotReadCount();
      }
    };
    void task.then(settle, settle);
  }, [updatePendingSlotReadCount]);

  /** 저장·내보내기·이탈 직전에 부른다. 읽는 중이면 안내를 띄우고 true를 돌려준다. */
  const blockWhileMaterializationPending = useCallback(() => {
    if (pendingSlotReadCountRef.current === 0 && !pendingBubbleDecorationReadsRef.current) return false;
    setNotice({ tone: "warning", message: "선택한 이미지를 준비 중입니다. 완료된 뒤 다시 시도해 주세요." });
    return true;
  }, [setNotice]);

  const hasPendingMaterializationReads = useCallback(
    () => pendingSlotReadCountRef.current > 0 || pendingBubbleDecorationReadsRef.current,
    [],
  );

  const runPlatformBound = useCallback(async <T,>(task: () => Promise<T>): Promise<T> => {
    platformBoundInflightRef.current += 1;
    try {
      return await task();
    } finally {
      platformBoundInflightRef.current -= 1;
    }
  }, []);

  const isMaterializationPending = useCallback(
    () => pendingSlotReadCountRef.current > 0 || pendingBubbleDecorationReadsRef.current || platformBoundInflightRef.current > 0,
    [],
  );

  const handlePlatformSwitchBlocked = useCallback((reason: string) => {
    if (reason === "materialization-pending") blockWhileMaterializationPending();
  }, [blockWhileMaterializationPending]);

  return {
    uploadRequestTrackerRef,
    hasPendingSlotReads: pendingSlotReadCount > 0,
    hasPendingMaterialization: pendingSlotReadCount > 0 || pendingBubbleDecorationReads,
    hasPendingMaterializationReads,
    invalidatePendingSlotUpload,
    handleBubbleDecorationReadPendingChange,
    trackPendingSlotRead,
    blockWhileMaterializationPending,
    runPlatformBound,
    isMaterializationPending,
    handlePlatformSwitchBlocked,
  };
}
