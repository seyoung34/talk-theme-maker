/** One dismissed result per project, including blobs, survives later engine revisions. */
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
        const request = write === undefined ? store.get(jobId) : store.put(write, jobId);
        if (write !== undefined && jobId.includes(":")) {
          const prefix = jobId.slice(0, jobId.lastIndexOf(":")) + ":";
          const keys = store.getAllKeys();
          keys.onsuccess = () => {
            const versions = keys.result.filter(k => typeof k === "string" && k.startsWith(prefix)).sort((a,b) => String(a).localeCompare(String(b), undefined, { numeric: true }));
            for (const key of versions.slice(0, Math.max(0, versions.length - 20))) store.delete(key);
          };
        }
        let result: T | undefined;
        request.onsuccess = () => { result = write ?? request.result as T | undefined; };
        tx.oncomplete = () => { db.close(); resolve(result); };
        tx.onerror = tx.onabort = () => { db.close(); resolve(undefined); };
      } catch { db.close(); resolve(undefined); }
    };
  }).catch(() => undefined);
}
