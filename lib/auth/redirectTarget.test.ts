import { expect, it } from "vitest";
import { getSafeReturnTarget } from "./redirectTarget";

it.each(["/\\evil.com", "//evil.com", "/\t/evil.com", "/\n/evil.com", "/edit\\path"])("rejects unsafe path %j", (path) => {
  expect(getSafeReturnTarget(path)).toBe("/account");
});

it("keeps relative paths with query and fragment", () => {
  expect(getSafeReturnTarget("/edit?id=1#preview")).toBe("/edit?id=1#preview");
});
