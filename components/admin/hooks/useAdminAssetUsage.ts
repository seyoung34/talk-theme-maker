"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchAdminAssetUsageIndex, type AdminAssetUsageIndex } from "@/lib/theme/adminAssetUsage";

/**
 * 창 복귀로 인한 재조회 간격. 조회 한 번이 모든 에셋·템플릿의 `upload_refs`를 훑어 Worker CPU를
 * 크게 쓴다.
 */
export const adminAssetUsageRefreshTtlMs = 60_000;

/**
 * 에셋 사용처 조회. 재조회하는 동안에는 직전 값을 남긴다. 화면의 값이 잠시 낡아도 삭제는 서버가
 * 사용처를 다시 확인한 뒤에만 한다. 실패하면 값을 비워 "확인 필요"로 되돌린다.
 */
export function useAdminAssetUsage(detailId?: string) {
  const [usageIndex, setUsageIndex] = useState<AdminAssetUsageIndex | null>(null);
  const [usageError, setUsageError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const lastStartedAtRef = useRef(0);
  /** TTL과 무관하게 다시 조회한다. 저장·삭제 직후와 사용자가 직접 요청한 경우에 쓴다. */
  const refreshUsage = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    lastStartedAtRef.current = Date.now();
    setUsageError(null);
    const mode = detailId ? "detail" : revision ? "fresh" : "summary";
    const request = detailId ? fetchAdminAssetUsageIndex(controller.signal, mode, detailId)
      : fetchAdminAssetUsageIndex(controller.signal, mode);
    void request.then((index) => {
      if (!controller.signal.aborted) setUsageIndex(index);
    }).catch(() => {
      if (controller.signal.aborted) return;
      setUsageIndex(null);
      setUsageError("연결 정보를 불러오지 못했습니다. 다시 조회해 주세요.");
    });
    return () => controller.abort();
  }, [revision, detailId]);

  useEffect(() => {
    const refreshIfStale = () => {
      if (document.visibilityState === "hidden" || Date.now() - lastStartedAtRef.current < adminAssetUsageRefreshTtlMs) return;
      // focus와 visibilitychange가 함께 와도 한 번만 조회하도록 여기서 바로 갱신한다.
      lastStartedAtRef.current = Date.now();
      refreshUsage();
    };
    window.addEventListener("focus", refreshIfStale);
    document.addEventListener("visibilitychange", refreshIfStale);
    return () => {
      window.removeEventListener("focus", refreshIfStale);
      document.removeEventListener("visibilitychange", refreshIfStale);
    };
  }, [refreshUsage]);

  return { usageIndex, usageError, refreshUsage };
}
