import { expect, it } from "vitest";
import { allowRevisionDryRun } from "./revisionRateLimit";
it("limits ten previews per user per minute and resets independently", () => {
 for(let n=0;n<10;n++) expect(allowRevisionDryRun("a",1000)).toBe(true);
 expect(allowRevisionDryRun("a",1001)).toBe(false);
 expect(allowRevisionDryRun("b",1001)).toBe(true);
 expect(allowRevisionDryRun("a",61000)).toBe(true);
});

it("evicts the oldest window to admit a new user at capacity", () => {
 for(let i=0;i<10000;i++) expect(allowRevisionDryRun(`capacity-${i}`,100000)).toBe(true);
 for(let i=1;i<10;i++) expect(allowRevisionDryRun("capacity-0",100000)).toBe(true);
 expect(allowRevisionDryRun("capacity-0",100000)).toBe(false);
 expect(allowRevisionDryRun("new-at-capacity",100000)).toBe(true);
 expect(allowRevisionDryRun("capacity-0",100000)).toBe(true);
});
