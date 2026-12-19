/** Public values stay backward compatible; stored envelopes track retention order. */
let lastSavedAt = 0;
export async function revisionSnapshot<T>(jobId: string, write?: T): Promise<T | undefined> {
  if (typeof indexedDB === "undefined") return undefined;
  return new Promise<T | undefined>(resolve => {
    const open = indexedDB.open("talktheme-ai-revision", 1);
    open.onupgradeneeded = () => { open.result.createObjectStore("dismissed"); };
    open.onerror = () => resolve(undefined);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction("dismissed", write === undefined ? "readonly" : "readwrite");
        const store = tx.objectStore("dismissed");
        const savedAt = lastSavedAt = Math.max(Date.now(), lastSavedAt + 1);
        const request = write === undefined ? store.get(jobId) : store.put({ snapshotFormat: 1, savedAt, value: write }, jobId);
        if (write !== undefined && jobId.includes(":")) {
          const prefix = jobId.slice(0, jobId.lastIndexOf(":")) + ":";
          const keys = store.getAllKeys();
          const values = store.getAll();
          values.onsuccess = () => {
            const versions = keys.result.map((key, index) => ({ key, savedAt: values.result[index]?.savedAt ?? (Date.parse(values.result[index]?.revision?.createdAt ?? "") || 0) }))
              .filter(v => typeof v.key === "string" && v.key.startsWith(prefix)).sort((a,b) => a.savedAt - b.savedAt);
            for (const version of versions.slice(0, Math.max(0, versions.length - 20))) store.delete(version.key);
          };
        }
        let result: T | undefined;
        request.onsuccess = () => { result = write ?? (request.result?.snapshotFormat === 1 ? request.result.value : request.result) as T | undefined; };
        tx.oncomplete = () => { db.close(); resolve(result); };
        tx.onerror = tx.onabort = () => { db.close(); resolve(undefined); };
      } catch { db.close(); resolve(undefined); }
    };
  }).catch(() => undefined);
}
