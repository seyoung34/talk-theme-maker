import { expect, it } from "vitest";
import { readAiProject, readAiVersions } from "./aiProject";
const entry = {revisionId:"r",manifestRevision:2,baseManifestRevision:1,instruction:"배경 수정",targets:["background"],outcome:"partial",chargedCredits:0,isFree:false,decision:"dismissed",createdAt:"2026-12-19T00:00:00Z"};
it("sanitizes additive versions without breaking legacy projects", () => {
 expect(readAiVersions(undefined)).toEqual([]);
 expect(readAiVersions([entry,entry,{...entry,revisionId:"bad",manifestRevision:0}])).toEqual([entry]);
 expect(readAiVersions(Array.from({length:25},(_,i)=>({...entry,revisionId:`r${i}`})))).toHaveLength(20);
 const old = {schema:1,jobId:"j",appliedRevision:1,baseline:{},appliedAt:entry.createdAt};
 expect(readAiProject(old)?.versions).toBeUndefined();
 expect(readAiProject({...old,versions:[entry]})?.versions).toEqual([entry]);
});
