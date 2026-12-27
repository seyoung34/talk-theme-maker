"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { listAdminAssetLibrary, type AdminAssetKind } from "@/lib/theme/adminAssets";
import {
  type AssetListQuery,
  type AdminAssetListItem,
  type AdminAssetListPayload,
  type AdminAssetListSortDirection,
  type AdminAssetListSortKey,
} from "@/lib/theme/adminAssetList";
import type { AdminInitialData } from "@/lib/admin/initialData";

export function useAdminAssetLibrary(input: {
  readonly assetKind: AdminAssetKind | "legacy";
  readonly filter?: AssetListQuery["filter"];
  readonly usageVersion?: string;
  readonly onError: (message: string) => void;
  readonly initialData?: AdminInitialData<AdminAssetListPayload>;
}) {
  const { assetKind, onError, initialData, filter = "all", usageVersion } = input;
  const [assets, setAssets] = useState<AdminAssetListItem[]>(initialData?.ok ? [...initialData.value.items] : []);
  const [truncated, setTruncated] = useState(initialData?.ok ? initialData.value.truncated : false);
  const [total, setTotal] = useState(initialData?.ok ? initialData.value.total : undefined);
  const [cursor, setCursor] = useState(initialData?.ok ? initialData.value.nextCursor : undefined);
  const [isLoading, setIsLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<AdminAssetListSortKey>("created");
  const [sortDirection, setSortDirection] = useState<AdminAssetListSortDirection>("desc");
  const requestSeqRef = useRef(0);

  /**
   * 알림 콜백은 매 렌더 새 함수로 올 수 있다.
   *
   * `refresh`의 의존성에 그대로 두면 렌더마다 새 `refresh`가 만들어지고, 그걸 보는 effect가
   * 종류를 바꾸지 않았는데도 목록을 다시 받는다.
   */
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const [term, setTerm] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setTerm(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);

  const query = useMemo(() => ({ assetKind, search: term, sort, direction: sortDirection, filter }),
    [assetKind, term, sort, sortDirection, filter]);
  const version = filter === "all" || filter === "missing" ? undefined : usageVersion;
  const load = useCallback(async (after?: string) => {
    const seq = ++requestSeqRef.current;
    if (!after) {
      setAssets([]);
      setCursor(undefined);
      setTotal(undefined);
      setTruncated(false);
    }
    setIsLoading(true);
    try {
      const page = await listAdminAssetLibrary(after ? { ...query, cursor: after } : query);
      if (seq !== requestSeqRef.current) return;
      setAssets(previous => {
        if (!after) return [...page.items];
        const seen = new Set(previous.map(item => item.id));
        return [...previous, ...page.items.filter(item => !seen.has(item.id))];
      });
      if (!after) setTotal(page.total);
      setCursor(page.nextCursor);
      setTruncated(page.truncated);
    } catch (error) {
      if (seq !== requestSeqRef.current) return;
      console.error(error);
      onErrorRef.current("관리 후보를 불러오지 못했습니다.");
    } finally {
      if (seq === requestSeqRef.current) setIsLoading(false);
    }
  }, [query]);

  // Delayed publication callbacks must refresh the current search, even after a filter change.
  const latest = useRef(load);
  const seeded = useRef(initialData ? query : null);
  useEffect(() => {
    latest.current = load;
    if (seeded.current === query) return;
    seeded.current = null;
    void load();
  }, [load, query, version]);
  const refresh = useCallback(() => latest.current(), []);

  useEffect(() => {
    if (initialData && !initialData.ok) onErrorRef.current(initialData.error);
  }, [initialData]);

  const loadMore = cursor ? () => load(cursor) : undefined;
  return { assets, setAssets, visibleAssets: assets, truncated, total: total ?? assets.length, loadMore,
    isLoading, search, setSearch, sort, setSort, sortDirection, setSortDirection, refresh };
}
