"use client";

import { acquireSharedImageUrl, releaseSharedImageUrl } from "@/lib/theme/preview/sharedImageCache";


import { describeUploadEntry } from "@/lib/theme/project/uploadEntrySource";
import { useEffect, useRef, useState } from "react";
import type { SlotUploads } from "@/components/project/projectModel";

type PreviewUrlEntry = {
  /**
   * 이 URL이 어디서 나왔는지. `undefined`면 catalog 참조라 File이 없다.
   *
   * 재사용 판정에 쓴다. File 없는 항목끼리는 `undefined === undefined`가 참이라 File만 비교하면
   * catalog preview URL이 바뀌어도 옛 URL을 계속 쓴다.
   */
  source: File | string | undefined;
  url: string;
  /**
   * 우리가 만든 blob URL인가.
   *
   * catalog preview는 원격 URL이라 우리 소유가 아니다. revoke 대상에 섞이면 안 된다 —
   * 지금은 no-op이지만 "정리해야 할 자원"과 "빌려 쓰는 주소"를 구분해 두지 않으면
   * 나중에 캐시를 붙일 때 남의 주소를 무효화한다.
   */
  owned: boolean;
};

function hasSameUrls(left: Record<string, string>, right: Record<string, string>) {
  const leftIds = Object.keys(left);
  return leftIds.length === Object.keys(right).length && leftIds.every((id) => left[id] === right[id]);
}

export function useUploadPreviewUrls(uploads: SlotUploads) {
  const entriesRef = useRef<Record<string, PreviewUrlEntry>>({});
  const retiredUrlsRef = useRef<string[]>([]);
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    const nextEntries: Record<string, PreviewUrlEntry> = {};
    // source → 항목. 같은 source를 가진 항목끼리는 같은 PreviewUrlEntry 객체를 공유한다.
    const previousBySource = new Map<File | string, PreviewUrlEntry>();
    for (const item of Object.values(entriesRef.current)) {
      if (item.source !== undefined && !previousBySource.has(item.source)) previousBySource.set(item.source, item);
    }
    const nextBySource = new Map<File | string, PreviewUrlEntry>();
    for (const entry of Object.values(uploads).flatMap((items) => items ?? [])) {
      // File이 있으면 그것이 정본이다. hydrate된 항목은 원격 preview 대신 실제 바이트를 그린다.
      const display = describeUploadEntry(entry).display;
      const source = display.kind === "file" ? display.file : display.kind === "url" ? display.url : undefined;
      // 그릴 것이 없는 항목은 URL을 만들지 않는다. 화면은 후보/템플릿 기본값으로 떨어진다.
      if (!source) continue;

      const current = nextBySource.get(source) ?? previousBySource.get(source);
      if (current) {
        nextEntries[entry.id] = current;
        nextBySource.set(source, current);
        continue;
      }
      const created: PreviewUrlEntry = typeof source === "string"
        ? { source, url: source, owned: false }
        : { source, url: acquireSharedImageUrl(source), owned: true };
      nextEntries[entry.id] = created;
      nextBySource.set(source, created);
    }

    const nextUrlSet = new Set(Object.values(nextEntries).map((next) => next.url));
    for (const entry of new Set(Object.values(entriesRef.current))) {
      if (!nextUrlSet.has(entry.url) && entry.owned) retiredUrlsRef.current.push(entry.url);
    }

    entriesRef.current = nextEntries;
    const nextUrls = Object.fromEntries(Object.entries(nextEntries).map(([id, entry]) => [id, entry.url]));
    setPreviewUrls((current) => (hasSameUrls(current, nextUrls) ? current : nextUrls));
  }, [uploads]);

  useEffect(() => {
    const retiredUrls = retiredUrlsRef.current.splice(0);
    retiredUrls.forEach((url) => releaseSharedImageUrl(url));
  }, [previewUrls]);

  useEffect(() => () => {
    const urls = new Set([
      ...Object.values(entriesRef.current).filter((entry) => entry.owned).map((entry) => entry.url),
      ...retiredUrlsRef.current,
    ]);
    urls.forEach((url) => releaseSharedImageUrl(url));
    entriesRef.current = {};
    retiredUrlsRef.current = [];
  }, []);

  return previewUrls;
}
