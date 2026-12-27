import { expect, it } from "vitest";
import { parseTemplateStart, templateStartAnalytics, templateStartUrl } from "./templateStartUrl";

it("uses gallery and editor_ready dimensions for basic and system starts", () => {
  const bundle = "11111111-1111-1111-1111-111111111111";
  expect(templateStartAnalytics("basic", "ios")).toEqual({
    template_key: "basic", template_source: "base", platform: "ios",
  });
  expect(templateStartAnalytics(bundle, "android")).toEqual({
    template_key: `system:${bundle}`, template_source: "system", platform: "android",
  });
});

it("round trips nested login targets and rejects unknown tokens", () => {
  const target = templateStartUrl({ template: "basic", platform: "ios", focus: "photo", intent: "download" });
  const login = new URLSearchParams({ returnTo: target });
  const callback = new URLSearchParams({ next: new URLSearchParams(login.toString()).get("returnTo")! });
  const next = new URLSearchParams(callback.toString()).get("next")!;
  expect(next).toBe(target);
  expect(parseTemplateStart(new URL(next, "https://example.org").searchParams, "android")).toMatchObject({ platform: "ios", focus: "photo", intent: "download" });
  expect(parseTemplateStart(new URLSearchParams("template=bad"), "ios")).toBeNull();
  expect(parseTemplateStart(new URLSearchParams("template=basic&platform=x&intent=x&focus=x"), "ios")).toEqual({ templateId: "basic", editMode: "user", urlTemplate: "basic", platform: "ios" });
});
