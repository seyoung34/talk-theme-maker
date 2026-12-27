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

type LibraryPage = {
  kind: AdminAssetKind | "legacy";
  items: AdminAssetListItem[];
  total?: number;
  cursor?: string;
  truncated: boolean;
  loadedPages: number;
  fetchedAt: number;
  previewTimes: Map<string, number>;
};

export function useAdminAssetLibrary(input: {
  readonly assetKind: AdminAssetKind | "legacy";
  readonly filter?: AssetListQuery["filter"];
  readonly usageVersion?: string;
  readonly editingId?: string;
  readonly onError: (message: string) => void;
  readonly initialData?: AdminInitialData<AdminAssetListPayload>;
}) {
  const { assetKind, onError, initialData, filter = "all", usageVersion } = input;
  const [assets, setVisibleItems] = useState<AdminAssetListItem[]>(initialData?.ok ? [...initialData.value.items] : []);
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
  const key = JSON.stringify({ ...query, usageVersion: version });
  const cache = useRef(new Map<string, LibraryPage>());
  const active = useRef<LibraryPage | undefined>(undefined);
  const setAssets = useCallback((update: Parameters<typeof setVisibleItems>[0]) => {
    const page = active.current;
    if (!page) return setVisibleItems(update);
    // A cursor request can start before React commits the local edit. Keep its
    // page reference current without putting an invalidated key back in the LRU.
    page.items = typeof update === "function" ? update(page.items) : update;
    setVisibleItems(page.items);
  }, []);
  const currentKind = useRef(assetKind);
  const invalidate = useCallback((kind: LibraryPage["kind"]) => {
    for (const [id, page] of cache.current) {
      if (page.kind === kind) cache.current.delete(id);
    }
    if (currentKind.current === kind) {
      requestSeqRef.current++;
      setIsLoading(false);
    }
  }, []);
  const load = useCallback(async (after?: string, reset = false) => {
    currentKind.current = query.assetKind;
    const seq = ++requestSeqRef.current;
    const previous = reset ? cache.current.get(key) : active.current;
    if (reset) {
      active.current = previous;
      if (previous) {
        cache.current.delete(key);
        cache.current.set(key, previous);
      }
      setVisibleItems(previous?.items ?? []);
      setCursor(previous?.cursor);
      setTotal(previous?.total);
      setTruncated(previous?.truncated ?? false);
      if (previous && Date.now() - previous.fetchedAt < 60_000) {
        setIsLoading(false);
        return;
      }
    }
    const depth = previous?.loadedPages ?? 1;
    const fetchedAt = Date.now();
    setIsLoading(true);
    try {
      // Rebuild the same depth from fresh cursors after a mutation. Commit
      // atomically so a failure on a later page leaves the old list intact.
      let page = await listAdminAssetLibrary(after ? { ...query, cursor: after } : query);
      if (seq !== requestSeqRef.current) return;
      const firstTotal = page.total;
      const items = [...page.items];
      let pages = 1;
      while (!after && pages < depth && page.nextCursor) {
        page = await listAdminAssetLibrary({ ...query, cursor: page.nextCursor });
        if (seq !== requestSeqRef.current) return;
        items.push(...page.items);
        pages++;
      }
      const old = new Map(previous?.items.map(item => [item.id, item]));
      const merged = after ? new Map(old) : new Map<string, AdminAssetListItem>();
      // Revalidation must never renew the lifetime of a reused signature.
      const previewTimes = new Map(after ? previous?.previewTimes : undefined);
      for (const item of items) {
        const prior = old.get(item.id);
        const received = previous?.previewTimes.get(item.id);
        if (item.previewUrl && prior?.previewUrl && prior.updatedAt === item.updatedAt &&
            received !== undefined && Date.now() - received < 480_000) {
          merged.set(item.id, { ...item, previewUrl: prior.previewUrl });
          previewTimes.set(item.id, received);
        } else {
          merged.set(item.id, item);
          previewTimes.set(item.id, fetchedAt);
        }
      }
      const next = { kind: query.assetKind, items: [...merged.values()], previewTimes,
        fetchedAt: after && previous ? previous.fetchedAt : fetchedAt,
        loadedPages: after ? depth + 1 : pages, total: after ? previous?.total : firstTotal,
        cursor: page.nextCursor, truncated: page.truncated };
      active.current = next;
      cache.current.delete(key);
      cache.current.set(key, next);
      if (cache.current.size > 20) cache.current.delete(cache.current.keys().next().value!);
      setVisibleItems(next.items);
      setTotal(next.total);
      setCursor(next.cursor);
      setTruncated(next.truncated);
    } catch (error) {
      if (seq !== requestSeqRef.current) return;
      console.error(error);
      onErrorRef.current("관리 후보를 불러오지 못했습니다.");
    } finally {
      if (seq === requestSeqRef.current) setIsLoading(false);
    }
  }, [query, key]);

  // Delayed publication callbacks must refresh the current search, even after a filter change.
  const latest = useRef(load);
  const seed = useRef(initialData).current;
  const seeded = useRef(seed ? query : null);
  useEffect(() => {
    const changed = latest.current !== load;
    latest.current = load;
    if (seeded.current === query && seed) {
      if (seed.ok && !active.current) {
        const fetchedAt = Date.now();
        const page = { ...seed.value, kind: query.assetKind, items: [...seed.value.items],
          cursor: seed.value.nextCursor, loadedPages: 1, fetchedAt,
          previewTimes: new Map(seed.value.items.map(item => [item.id, fetchedAt])) };
        active.current = page;
        cache.current.set(key, page);
      }
      return;
    }
    seeded.current = null;
    void load(undefined, changed);
  }, [load, query, key, seed]);
  const refresh = useCallback(() => {
    invalidate(currentKind.current);
    return latest.current();
  }, [invalidate]);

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
  return { invalidate, assets, setAssets, currentItem, visibleAssets: assets, truncated, total: total ?? assets.length, loadMore,
    isLoading, search, setSearch, sort, setSort, sortDirection, setSortDirection, refresh };
}
