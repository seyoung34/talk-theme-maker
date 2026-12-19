import { Blob as NodeBlob } from "node:buffer";
import { afterEach, expect, it, vi } from "vitest";
import { revisionSnapshot } from "./revisionSnapshot";
afterEach(() => vi.unstubAllGlobals());
it("retains only the last dismissed result for each project including blobs", async () => {
 const first = { revision: "one", files: new Map([["a", new NodeBlob(["first"])]]) };
 const last = { revision: "two", files: new Map([["b", new NodeBlob(["last"])]]) };
 await revisionSnapshot("snapshot-p0", first); await revisionSnapshot("snapshot-p0", last);
 const saved = await revisionSnapshot<typeof last>("snapshot-p0");
 expect(saved?.revision).toBe("two"); expect(saved?.files.has("a")).toBe(false);
 expect(await saved?.files.get("b")?.text()).toBe("last");
 expect(await revisionSnapshot("different-project")).toBeUndefined();
});
it("reports unavailable storage without discarding the comparison", async () => {
 vi.stubGlobal("indexedDB", undefined);
 expect(await revisionSnapshot("j", { revision: "r" })).toBeUndefined();
});
it("reports denied storage without an unhandled rejection", async () => {
 vi.stubGlobal("indexedDB", { open: () => { throw new DOMException("denied", "SecurityError"); } });
 expect(await revisionSnapshot("j", { revision: "r" })).toBeUndefined();
});

it("evicts by save order rather than lexical or numeric revision ID", async () => {
 for(let n=0;n<21;n++) await revisionSnapshot(`retention:rev-${100-n}`, {index:n});
 expect(await revisionSnapshot("retention:rev-100")).toBeUndefined();
 expect(await revisionSnapshot("retention:rev-80")).toEqual({index:20});
 expect(await revisionSnapshot("retention:rev-99")).toEqual({index:1});
});
it("still reads legacy unwrapped snapshots",async()=>{
 await revisionSnapshot("legacy-init",{});
 await new Promise<void>((resolve,reject)=>{
  const open=indexedDB.open("talktheme-ai-revision",1);
  open.onsuccess=()=>{const db=open.result;const tx=db.transaction("dismissed","readwrite");tx.objectStore("dismissed").put({legacy:true},"legacy-raw");tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};
 });
 expect(await revisionSnapshot("legacy-raw")).toEqual({legacy:true});
});
