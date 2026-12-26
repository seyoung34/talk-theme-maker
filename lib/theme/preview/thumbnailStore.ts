/**
 * 카드 썸네일의 브라우저 영속 캐시.
 *
 * 사용자 작업물 DB(`kakaotalk-theme-maker`)와 일부러 나눈다. 언제든 다시 만들 수 있는 그림 때문에 작업물 DB의
 * version을 올리면, 다른 탭이 붙잡고 있을 때 템플릿 읽기까지 막힌다.
 *
 * 모든 실패(미지원, 프라이빗 모드, 용량 초과)는 "캐시에 없음"으로 돌아간다. 화면은 그때 새로 굽는다.
 * IndexedDB를 못 쓰는 환경에서도 한 세션 안에서는 메모리 층이 다시 굽기를 막는다.
 */

/**
 * 썸네일 그림의 버전. `systemTemplates/thumbnail.ts`의 그림이나 기본 템플릿 에셋이 달라지면 올린다.
 * 올리지 않으면 이미 구운 카드가 옛 모양으로 남는다.
 */
export const thumbnailRendererVersion = 2;
export const thumbnailStoreLimit = 120;

/** `local`은 이 브라우저의 작업물, `account`는 로그인한 계정의 AI 이력. 지우는 시점이 다르다. */
export type ThumbnailScope = "local" | "account";
export type ThumbnailKey = {
  scope: ThumbnailScope;
  /** 템플릿·최근 작업 id, 또는 `engineJobId|platform`. 주인 하나에 그림도 하나만 남는다. */
  ownerId: string;
  /** 커질수록 새 내용이다. 내 템플릿은 `updatedAt`, AI 이력은 `latestRevision`. */
  revision: number;
};
export type ThumbnailTicket = {
  read(): Promise<Blob | undefined>;
  write(blob: Blob): Promise<void>;
  /** 발급한 뒤 주인이 지워지거나 로그아웃했으면 false. 이 표로는 더 굽지도 쓰지도 않는다. */
  isValid(): boolean;
};

type Stored = { key: string; revision: number; renderer: number; buffer: ArrayBuffer; type: string; savedAt: number };

const databaseName = "talktheme-thumbnails";
const storeName = "thumbnails";
const savedAtIndex = "savedAt";
const versionStorageKey = (scope: ThumbnailScope) => `${databaseName}:version:${scope}`;

const memory = new Map<string, { revision: number; version: string; blob: Blob }>();
const memoryLimit = 48;
const scopeEpoch: Record<ThumbnailScope, number> = { local: 0, account: 0 };
const ownerEpoch = new Map<string, number>();

const keyOf = (scope: ThumbnailScope, ownerId: string) => `${scope}:${ownerId}`;

/** 이 범위를 비운 횟수에 해당하는 값. 다른 탭의 비우기도 알 수 있게 `localStorage` 값을 섞는다. */
export function getThumbnailScopeVersion(scope: ThumbnailScope): string {
  let shared = "";
  try { shared = localStorage.getItem(versionStorageKey(scope)) ?? ""; } catch { /* 저장소가 막히면 이 탭만 안다. */ }
  return `${scopeEpoch[scope]}:${shared}`;
}

function openDatabase(): Promise<IDBDatabase | undefined> {
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(databaseName, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(storeName, { keyPath: "key" }).createIndex(savedAtIndex, savedAtIndex);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = request.onblocked = () => resolve(undefined);
    } catch { resolve(undefined); }
  });
}

async function transact<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore, done: (value: T) => void) => void): Promise<T | undefined> {
  const database = await openDatabase();
  if (!database) return undefined;
  return new Promise((resolve) => {
    let value: T | undefined;
    try {
      const transaction = database.transaction(storeName, mode);
      transaction.oncomplete = () => { database.close(); resolve(value); };
      transaction.onerror = transaction.onabort = () => { database.close(); resolve(undefined); };
      run(transaction.objectStore(storeName), (next) => { value = next; });
    } catch { database.close(); resolve(undefined); }
  });
}

/** 먼저 구운 것부터 지워 개수를 맞춘다. 그림 바이트는 읽지 않는다. */
function trim(store: IDBObjectStore) {
  const count = store.count();
  count.onsuccess = () => {
    let excess = count.result - thumbnailStoreLimit;
    if (excess <= 0) return;
    const cursorRequest = store.index(savedAtIndex).openKeyCursor();
    cursorRequest.onsuccess = () => {
      const cursor = cursorRequest.result;
      if (!cursor || excess <= 0) return;
      store.delete(cursor.primaryKey);
      excess -= 1;
      cursor.continue();
    };
  };
}

function remember(key: string, entry: { revision: number; version: string; blob: Blob }) {
  memory.delete(key);
  memory.set(key, entry);
  while (memory.size > memoryLimit) memory.delete(memory.keys().next().value!);
}

/**
 * 썸네일 한 장을 읽고 쓰는 표. **굽기를 시작하기 전에** 받는다. 굽는 동안 템플릿이 지워지거나 로그아웃하면
 * 늦게 끝난 결과가 버려져, 지운 그림이 되살아나지 않는다.
 */
export function openThumbnail({ scope, ownerId, revision }: ThumbnailKey): ThumbnailTicket {
  const key = keyOf(scope, ownerId);
  const version = getThumbnailScopeVersion(scope);
  const owner = ownerEpoch.get(key) ?? 0;
  const isValid = () => version === getThumbnailScopeVersion(scope) && owner === (ownerEpoch.get(key) ?? 0);

  return {
    isValid,
    async read() {
      if (!isValid()) return undefined;
      const remembered = memory.get(key);
      if (remembered?.revision === revision && remembered.version === version) return remembered.blob;
      if (typeof indexedDB === "undefined") return undefined;
      const stored = await transact<Stored | undefined>("readonly", (store, done) => {
        const request = store.get(key);
        request.onsuccess = () => done(request.result as Stored | undefined);
      });
      if (!stored || stored.revision !== revision || stored.renderer !== thumbnailRendererVersion || !isValid()) return undefined;
      const blob = new Blob([stored.buffer], { type: stored.type });
      remember(key, { revision, version, blob });
      return blob;
    },
    async write(blob) {
      if (!isValid()) return;
      if ((memory.get(key)?.revision ?? -Infinity) <= revision) remember(key, { revision, version, blob });
      if (typeof indexedDB === "undefined") return;
      try {
        // Blob 자체를 IndexedDB에 넣으면 일부 Safari에서 다시 읽지 못한다.
        const buffer = await blob.arrayBuffer();
        await transact("readwrite", (store) => {
          const request = store.get(key);
          request.onsuccess = () => {
            const existing = request.result as Stored | undefined;
            // 비우기가 먼저 끝났거나, 더 새 저장본의 그림이 이미 있으면 덮지 않는다.
            if (!isValid() || (existing?.renderer === thumbnailRendererVersion && existing.revision > revision)) return;
            store.put({ key, revision, renderer: thumbnailRendererVersion, buffer, type: blob.type, savedAt: Date.now() } satisfies Stored);
            trim(store);
          };
        });
      } catch { /* 저장하지 못하면 다음에 다시 굽는다. */ }
    },
  };
}

/** 주인이 지워질 때 함께 지운다. 실패해도 주인의 삭제를 막지 않는다. */
export async function deleteThumbnail(scope: ThumbnailScope, ownerId: string): Promise<void> {
  const key = keyOf(scope, ownerId);
  ownerEpoch.set(key, (ownerEpoch.get(key) ?? 0) + 1);
  memory.delete(key);
  if (typeof indexedDB === "undefined") return;
  await transact("readwrite", (store) => { store.delete(key); });
}

/** 한 범위를 통째로 비운다. 로컬 데이터 삭제는 `local`, 로그아웃·탈퇴는 `account`. */
export async function clearThumbnails(scope: ThumbnailScope): Promise<void> {
  scopeEpoch[scope] += 1;
  try { localStorage.setItem(versionStorageKey(scope), `${Date.now()}:${Math.random()}`); } catch { /* 이 탭만 무효화된다. */ }
  for (const key of [...memory.keys()]) if (key.startsWith(`${scope}:`)) memory.delete(key);
  if (typeof indexedDB === "undefined") return;
  await transact("readwrite", (store) => { store.delete(IDBKeyRange.bound(`${scope}:`, `${scope}:\uffff`)); });
}
