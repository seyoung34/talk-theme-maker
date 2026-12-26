import { createClient } from "@/lib/supabase/client";
import { clearThumbnails } from "@/lib/theme/preview/thumbnailStore";

/**
 * AI 결과 에셋의 브라우저 캐시. 매니페스트의 `sha256` 파일은 바뀌지 않으므로 재오픈 때 그대로 쓴다.
 * 키는 계정(`userId`) 단위이고 로그아웃·탈퇴 때 비운다. 캐시는 순수 가속 수단이라 모든 실패(미지원,
 * 프라이빗 모드, 할당량 초과)는 조용히 네트워크 경로로 돌아간다.
 */
export const AI_ASSET_CACHE_LIMITS = { entries: 200, bytes: 30 * 1024 * 1024 };

const DB_NAME = "talktheme-ai-assets";
const DATA = "data";
/** 바이트를 읽지 않고 정리 대상을 고르기 위한 색인. */
const META = "meta";

type Meta = { key: string; bytes: number; usedAt: number };
type Stored = { buffer: ArrayBuffer; type: string };

/** 비우기 뒤에 늦게 도착한 쓰기를 버린다. */
let epoch = 0;
/** 다른 탭의 비우기도 알 수 있게 `localStorage`에 두는 무효화 버전. */
const VERSION_KEY = "talktheme-ai-assets:version";
function sharedVersion(): string | null {
  try { return localStorage.getItem(VERSION_KEY); } catch { return null; }
}
async function currentUserId(): Promise<string | undefined> {
  try {
    // 쿠키의 세션만 읽는다(서버 확인 없음). 접근 권한은 매니페스트 요청이 이미 확인한다.
    return (await createClient().auth.getSession()).data.session?.user.id;
  } catch { return undefined; }
}
let lastUsedAt = 0;
const nextUsedAt = () => (lastUsedAt = Math.max(Date.now(), lastUsedAt + 1));

export type AiAssetCache = {
  get(sha: string): Promise<Blob | undefined>;
  put(sha: string, blob: Blob): Promise<void>;
};

function openDatabase(): Promise<IDBDatabase | undefined> {
  return new Promise(resolve => {
    try {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(DATA);
        request.result.createObjectStore(META, { keyPath: "key" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = request.onblocked = () => resolve(undefined);
    } catch { resolve(undefined); }
  });
}

/** 트랜잭션 하나를 끝까지 실행한다. 실패하면 `undefined`다. */
async function transact<T>(mode: IDBTransactionMode, run: (data: IDBObjectStore, meta: IDBObjectStore, done: (value: T) => void) => void): Promise<T | undefined> {
  const db = await openDatabase();
  if (!db) return undefined;
  return new Promise<T | undefined>(resolve => {
    let value: T | undefined;
    try {
      const tx = db.transaction([DATA, META], mode);
      tx.oncomplete = () => { db.close(); resolve(value); };
      tx.onerror = tx.onabort = () => { db.close(); resolve(undefined); };
      run(tx.objectStore(DATA), tx.objectStore(META), next => { value = next; });
    } catch { db.close(); resolve(undefined); }
  });
}

/** 오래 안 쓴 것부터 지워 개수·용량 상한을 맞춘다. */
function trim(data: IDBObjectStore, meta: IDBObjectStore) {
  const request = meta.getAll();
  request.onsuccess = () => {
    const rows = (request.result as Meta[]).sort((a, b) => b.usedAt - a.usedAt);
    let bytes = 0;
    rows.forEach((row, index) => {
      bytes += row.bytes;
      if (index < AI_ASSET_CACHE_LIMITS.entries && bytes <= AI_ASSET_CACHE_LIMITS.bytes) return;
      data.delete(row.key);
      meta.delete(row.key);
    });
  };
}

/** 로그인한 계정의 캐시. 계정을 알 수 없거나 IndexedDB가 없으면 `undefined`다. */
export async function openAiAssetCache(): Promise<AiAssetCache | undefined> {
  if (typeof indexedDB === "undefined") return undefined;
  const startedAt = epoch;
  const startedVersion = sharedVersion();
  const userId = await currentUserId();
  if (!userId) return undefined;
  const isCleared = () => startedAt !== epoch || startedVersion !== sharedVersion();
  // 다른 탭에서 로그아웃하거나 계정을 바꾸면 이 핸들은 더 읽지도 쓰지도 않는다.
  const isInvalid = async () => isCleared() || (await currentUserId()) !== userId;
  const keyOf = (sha: string) => `${userId}:${sha}`;
  return {
    async get(sha) {
      try {
        if (await isInvalid()) return undefined;
        const key = keyOf(sha);
        const stored = await transact<Stored>("readwrite", (data, meta, done) => {
          const request = data.get(key);
          request.onsuccess = () => {
            const value = request.result as Stored | undefined;
            if (!value || isCleared()) return;
            done(value);
            meta.put({ key, bytes: value.buffer.byteLength, usedAt: nextUsedAt() } satisfies Meta);
          };
        });
        return stored && !(await isInvalid()) ? new Blob([stored.buffer], { type: stored.type }) : undefined;
      } catch { return undefined; }
    },
    async put(sha, blob) {
      try {
        if (blob.size > AI_ASSET_CACHE_LIMITS.bytes) return;
        const buffer = await blob.arrayBuffer();
        if (await isInvalid()) return;
        const key = keyOf(sha);
        await transact("readwrite", (data, meta) => {
          // DB를 여는 사이의 비우기. 이 뒤의 비우기는 트랜잭션 순서상 이 쓰기를 지운다.
          if (isCleared()) return;
          data.put({ buffer, type: blob.type } satisfies Stored, key);
          meta.put({ key, bytes: buffer.byteLength, usedAt: nextUsedAt() } satisfies Meta);
          trim(data, meta);
        });
      } catch { /* 저장 실패는 다음에 다시 받으면 된다. */ }
    },
  };
}

/** 로그아웃·탈퇴 때 모든 계정의 캐시를 비운다. AI 이력 썸네일도 같은 결과로 만든 계정 데이터라 함께 비운다. */
export async function clearAiAssetCache(): Promise<void> {
  epoch += 1;
  try { localStorage.setItem(VERSION_KEY, `${Date.now()}:${Math.random()}`); } catch { /* 저장소가 막히면 이 탭만 무효화된다. */ }
  await clearThumbnails("account");
  if (typeof indexedDB === "undefined") return;
  try {
    await transact("readwrite", (data, meta) => { data.clear(); meta.clear(); });
  } catch { /* 남더라도 다른 계정은 읽지 못한다. */ }
}
