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
  readonly editingId?: string;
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
  const version = filter === "all" || filter === "hidden" || filter === "missing" ? undefined : usageVersion;
  const loadedPages = useRef(1);
  const load = useCallback(async (after?: string, reset = false) => {
    const seq = ++requestSeqRef.current;
    if (reset) {
      loadedPages.current = 1;
      setAssets([]);
      setCursor(undefined);
      setTotal(undefined);
      setTruncated(false);
    }
    setIsLoading(true);
    try {
      // Rebuild the same depth from fresh cursors after a mutation. Commit
      // atomically so a failure on a later page leaves the old list intact.
      let page = await listAdminAssetLibrary(after ? { ...query, cursor: after } : query);
      if (seq !== requestSeqRef.current) return;
      const firstTotal = page.total;
      const items = [...page.items];
      let pages = 1;
      while (!after && pages < loadedPages.current && page.nextCursor) {
        page = await listAdminAssetLibrary({ ...query, cursor: page.nextCursor });
        if (seq !== requestSeqRef.current) return;
        items.push(...page.items);
        pages++;
      }
      loadedPages.current = after ? loadedPages.current + 1 : pages;
      setAssets(previous => {
        const merged = new Map((after ? previous : []).map(item => [item.id, item]));
        for (const item of items) merged.set(item.id, item);
        return [...merged.values()];
      });
      if (!after) setTotal(firstTotal);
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
    const changed = latest.current !== load;
    latest.current = load;
    if (seeded.current === query) return;
    seeded.current = null;
    void load(undefined, changed);
  }, [load, query, version]);
  const refresh = useCallback(() => latest.current(), []);

  useEffect(() => {
    if (initialData && !initialData.ok) onErrorRef.current(initialData.error);
  }, [initialData]);

  // An edit may move the selected item outside the loaded range or filter.
  // Resolve its catalog status independently without adding it back to the grid.
  const { editingId } = input;
  const selected = assets.find(item => item.id === editingId);
  const [drawerItem, setDrawerItem] = useState<AdminAssetListItem>();
  useEffect(() => {
    if (!editingId || selected) {
      setDrawerItem(selected);
      return;
    }
    if (isLoading) return;
    let active = true;
    void listAdminAssetLibrary({ assetKind, assetId: editingId }).then(page => {
      if (active) setDrawerItem(page.items.find(item => item.id === editingId));
    }).catch(() => {
      if (active) setDrawerItem(undefined);
    });
    return () => { active = false; };
  }, [assetKind, editingId, selected, isLoading]);
  const currentItem = selected ?? (drawerItem?.id === editingId ? drawerItem : undefined);
  const loadMore = cursor ? () => load(cursor) : undefined;
  return { assets, setAssets, currentItem, visibleAssets: assets, truncated, total: total ?? assets.length, loadMore,
    isLoading, search, setSearch, sort, setSort, sortDirection, setSortDirection, refresh };
}
