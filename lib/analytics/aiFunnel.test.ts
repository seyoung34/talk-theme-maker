import { beforeEach, expect, it, vi } from "vitest";
import { createFirstPreviewReporter, trackAiResultAppliedOnce, trackAiExportStarted, trackAiGenerationStarted } from "./aiFunnel";
import { trackAnalyticsEvent } from "./ga4";
vi.mock("./ga4", () => ({ trackAnalyticsEvent: vi.fn() }));
beforeEach(() => vi.clearAllMocks());
it("reports one rounded terminal outcome", () => {
  vi.spyOn(Date, "now").mockReturnValue(1000.4);
  const reporter = createFirstPreviewReporter({ entry: "edit_panel", platform: "ios", startedAt: 100 });
  reporter.report("failed", "safety"); reporter.report("ready");
  expect(trackAnalyticsEvent).toHaveBeenCalledExactlyOnceWith("ai_first_preview_ready", { entry: "edit_panel", platform: "ios", ttfp_ms: 900, outcome: "failed", failure_kind: "safety" });
  vi.restoreAllMocks();
});
it.each([NaN, Infinity, Date.now() + 60000, Date.now() - 3600001])("rejects invalid elapsed time %s", startedAt => {
  createFirstPreviewReporter({ entry: "template_prompt", platform: "android", startedAt }).report("ready");
  expect(trackAnalyticsEvent).not.toHaveBeenCalled();
});
it("deduplicates applied jobs and validates revisions and counts", () => {
  const params = { platform: "ios", applied_revision: 1, has_bubble_fallback: true };
  trackAiResultAppliedOnce("unique-job", params); trackAiResultAppliedOnce("unique-job", params);
  trackAiExportStarted({ platform: "ios", export_mode: "full", applied_revision: NaN });
  trackAiGenerationStarted({ entry: "edit_panel", platform: "ios", has_references: true, reference_count: -1 });
  expect(trackAnalyticsEvent).toHaveBeenCalledTimes(1);
});
