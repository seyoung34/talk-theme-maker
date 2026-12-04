import { expect, it } from "vitest";
import { buildTemplateHref, readTemplateConceptParam } from "./conceptHandoff";
it("never places safety rejected concepts in URLs", () => expect(buildTemplateHref("private concept", { safety: true })).toBe("/template"));
it("sanitizes, bounds and round trips concepts", () => {
  const href = buildTemplateHref(" \n" + "봄".repeat(140), { safety: false });
  expect(readTemplateConceptParam(href.slice(href.indexOf("?")))).toBe("봄".repeat(120));
  expect(href).toContain("from=ai_failure");
  expect(buildTemplateHref(undefined, { safety: false })).toBe("/template");
  expect(readTemplateConceptParam("?concept=%00%0Ahello%7F")).toBe("hello");
});
