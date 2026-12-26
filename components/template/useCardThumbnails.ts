import { useCallback, useEffect, useRef, useState } from "react";

/** 구운 그림의 blob URL. `"failed"`면 만들지 못해 카드가 대신할 그림을 보인다. */
export type CardThumbnailState = { url: string } | "failed";
export type CardThumbnailSource = {
  /** 저장해 둔 그림. 있으면 굽지 않는다. */
  read: () => Promise<Blob | undefined>;
  bake: (signal: AbortSignal) => Promise<Blob | null>;
};

type Session = { controller: AbortController; requested: Set<string>; queue: Promise<void>; urls: string[] };

/**
 * 내 테마 카드의 합성 썸네일. 화면에 들어온 카드만(`request`) 받는다.
 * 저장된 그림은 바로 보이고, 없는 것만 한 번에 하나씩 굽는다. 합성을 동시에 돌리면 모바일에서 화면이 멈춘다.
 */
export function useCardThumbnails() {
  const [thumbnails, setThumbnails] = useState<Record<string, CardThumbnailState>>({});
  const session = useRef<Session | null>(null);

  useEffect(() => () => {
    session.current?.controller.abort();
    session.current?.urls.forEach((url) => URL.revokeObjectURL(url));
    session.current = null;
  }, []);

  /** `key`에는 내용의 버전을 넣는다. 같은 카드라도 저장본이 바뀌면 다시 받아야 한다. */
  const request = useCallback((key: string, source: CardThumbnailSource) => {
    const active = (session.current ??= { controller: new AbortController(), requested: new Set(), queue: Promise.resolve(), urls: [] });
    if (active.requested.has(key)) return;
    active.requested.add(key);
    const { signal } = active.controller;
    const show = (blob: Blob | null) => {
      if (signal.aborted) return;
      if (!blob) {
        setThumbnails((current) => ({ ...current, [key]: "failed" }));
        return;
      }
      const url = URL.createObjectURL(blob);
      active.urls.push(url);
      setThumbnails((current) => ({ ...current, [key]: { url } }));
    };
    void source.read().catch(() => undefined).then((stored) => {
      if (stored) return show(stored);
      active.queue = active.queue.then(async () => {
        if (signal.aborted) return;
        show(await source.bake(signal).catch((error) => {
          if (!signal.aborted) console.error(error);
          return null;
        }));
      });
    });
  }, []);

  return { thumbnails, request };
}
