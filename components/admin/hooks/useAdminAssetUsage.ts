"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  const [detail, setDetail] = useState<{ id: string; index: AdminAssetUsageIndex | null; error: string | null }>();
  const current = detail?.id === detailId ? detail : undefined;
  // Only membership and uncertainty affect the filtered result set.
  const usageVersion = useMemo(() => {
    if (!usageIndex) return undefined;
    const linked = usageIndex.counts
      ? Object.keys(usageIndex.counts)
      : Object.keys(usageIndex.byAssetId).filter(id => usageIndex.byAssetId[id].length);
    return JSON.stringify([usageIndex.complete && !usageIndex.unknownReferences, linked.sort()]);
  }, [usageIndex]);
  const [revision, setRevision] = useState(0);
  const summary = useRef<AdminAssetUsageIndex | null>(null);
  const details = useRef(new Map<string, { detail: AdminAssetUsageIndex; fetchedAt: number }>());
  const clearUsageDetails = useCallback(() => details.current.clear(), []);
  const lastStartedAtRef = useRef(0);
  /** TTL과 무관하게 다시 조회한다. 저장·삭제 직후와 사용자가 직접 요청한 경우에 쓴다. */
  const refreshUsage = useCallback(() => setRevision((value) => value + 1), []);

  const previousRevision = useRef<number | null>(null);
  const summaryRequest = useRef<AbortController | null>(null);
  useEffect(() => () => {
    summaryRequest.current?.abort();
    summaryRequest.current = null;
    previousRevision.current = null;
  }, []);

  useEffect(() => {
    const initial = previousRevision.current === null;
    const fresh = !initial && previousRevision.current !== revision;
    previousRevision.current = revision;
    if (fresh) {
      clearUsageDetails();
      summary.current = null;
      summaryRequest.current?.abort();
    }
    // A detail response includes counts. Closing the drawer needs no request,
    // even after an explicit retry. Keep an in-flight initial summary alive.
    if (!detailId) {
      setDetail(undefined);
      if (!initial && !fresh) return;
    }
    const known = summary.current;
    if (detailId && known?.complete && !known.unknownReferences && known.counts) {
      // The summary is sparse. Only linked IDs appear in counts.
      const count = known.counts[detailId] ?? 0;
      const cached = details.current.get(detailId);
      if (count === 0) {
        setDetail({ id: detailId, index: known, error: null });
        return;
      }
      if (cached && Date.now() - cached.fetchedAt < 300_000 &&
          cached.detail.byAssetId[detailId]?.length === count) {
        setDetail({ id: detailId, index: cached.detail, error: null });
        return;
      }
    }
    const controller = new AbortController();
    lastStartedAtRef.current = Date.now();
    if (detailId) {
      setDetail(previous => ({ id: detailId, index: previous?.id === detailId ? previous.index : null, error: null }));
    } else {
      summaryRequest.current?.abort();
      summaryRequest.current = controller;
      setUsageError(null);
    }
    const request = detailId ? fetchAdminAssetUsageIndex(controller.signal, "detail", detailId)
      : fetchAdminAssetUsageIndex(controller.signal, fresh ? "fresh" : "summary");
    void request.then(index => {
      if (controller.signal.aborted) return;
      if (detailId) {
        summaryRequest.current?.abort();
        if (index.complete && !index.unknownReferences && index.byAssetId[detailId]?.length) {
          details.current.set(detailId, { detail: index, fetchedAt: Date.now() });
        }
        setDetail({ id: detailId, index, error: null });
      }
      summary.current = index.counts ? { ...index, byAssetId: {} } : index;
      setUsageIndex(summary.current);
      setUsageError(null);
    }).catch(() => {
      if (controller.signal.aborted) return;
      const error = "연결 정보를 불러오지 못했습니다. 다시 조회해 주세요.";
      if (detailId) {
        setDetail({ id: detailId, index: null, error });
      } else {
        setUsageIndex(null);
        setUsageError(error);
      }
    });
    if (detailId) return () => controller.abort();
  }, [revision, detailId, clearUsageDetails]);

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

  return { usageIndex, usageError, usageVersion, refreshUsage, clearUsageDetails,
    detailUsage: current?.index ?? null, detailError: current?.error ?? null };
}
