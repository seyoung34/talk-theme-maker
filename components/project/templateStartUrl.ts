import type { ThemeStartPayload } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";

const bundleId = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
export function templateStartUrl(input: { template: string; platform: ThemePlatform; focus?: "photo" | "bubble"; intent?: "download" }) {
  const { template, platform, focus, intent } = input;
  if (template !== "basic" && !bundleId.test(template)) throw new Error("Invalid template");
  const params = new URLSearchParams({ template, platform });
  if (focus) params.set("focus", focus);
  if (intent) params.set("intent", intent);
  return "/edit?" + params;
}

export function parseTemplateStart(params: URLSearchParams, fallback: ThemePlatform): ThemeStartPayload | null {
  const template = params.get("template");
  if (!template || (template !== "basic" && !bundleId.test(template))) return null;
  const platform = params.get("platform");
  const focus = params.get("focus");
  return {
    templateId: "basic", editMode: "user", urlTemplate: template,
    platform: platform === "ios" || platform === "android" ? platform : fallback,
    ...(focus === "photo" || focus === "bubble" ? { focus } : {}),
    ...(params.get("intent") === "download" ? { intent: "download" } : {}),
  };
}

export function templateStartAnalytics(template: string, platform: ThemePlatform) {
  return template === "basic"
    ? { template_key: template, template_source: "base", platform }
    : { template_key: `system:${template}`, template_source: "system", platform };
}

export function clearTemplateStart() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("template")) return;
  for (const key of ["template", "platform", "focus", "intent"]) url.searchParams.delete(key);
  window.history.replaceState(window.history.state, "", url);
}
