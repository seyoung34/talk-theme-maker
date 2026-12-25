// @vitest-environment happy-dom
import { afterEach, expect, it } from "vitest";
import { discardPendingTemplateStart } from "@/components/project/editorSession";
import { templateStartStorageKey } from "@/lib/theme/templates";

afterEach(() => localStorage.clear());

it("되돌아간 시작 요청은 자기 것이고 아직 남아 있을 때만 거둔다", () => {
  const payload = JSON.stringify({ templateId: "basic", platform: "android", handoffId: "mine" });
  localStorage.setItem(templateStartStorageKey, payload);
  discardPendingTemplateStart("other");
  expect(localStorage.getItem(templateStartStorageKey)).toBe(payload);
  discardPendingTemplateStart("mine");
  expect(localStorage.getItem(templateStartStorageKey)).toBeNull();
  discardPendingTemplateStart("mine");
});
