import { expect, it } from "vitest";
import { allowRevisionDryRun } from "./revisionRateLimit";
it("limits ten previews per user per minute and resets independently", () => {
 for(let n=0;n<10;n++) expect(allowRevisionDryRun("a",1000)).toBe(true);
 expect(allowRevisionDryRun("a",1001)).toBe(false);
 expect(allowRevisionDryRun("b",1001)).toBe(true);
 expect(allowRevisionDryRun("a",61000)).toBe(true);
});
