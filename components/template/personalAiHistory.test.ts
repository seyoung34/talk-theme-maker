import { describe, expect, it } from "vitest";
import type { AiHistoryDto } from "@/lib/theme/server/aiGenerationHistory";
import type { UserTemplateSummary } from "@/lib/theme/userTemplates";
import { mergePersonalAiHistory, visiblePersonalAiHistory } from "./personalAiHistory";

describe("personal AI history", () => {
  it("deduplicates job IDs across and within pages while keeping the first item", () => {
    const first = { jobId: "one", concept: "first" } as AiHistoryDto;
    const other = { jobId: "two" } as AiHistoryDto;
    expect(mergePersonalAiHistory([first], [{ ...first, concept: "later" }, other, other])).toEqual([first, other]);
  });
  it("hides empty legacy prompts, deleted jobs and local duplicates", () => {
    const item = { jobId: "one", engineJobId: "engine-one", status: "settled", concept: "꽃", titleKo: null, cleanupState: null } as AiHistoryDto;
    const items = [item, { ...item, jobId: "empty", engineJobId: "empty", concept: "  " }, { ...item, jobId: "old", engineJobId: "old", titleKo: "이전 AI 테마" }, { ...item, jobId: "deleted", engineJobId: "deleted", cleanupState: "deleted" }, { ...item, jobId: "other", engineJobId: "other" }];
    expect(visiblePersonalAiHistory(items, [{ aiJobId: "engine-one" } as UserTemplateSummary]).map((entry) => entry.jobId)).toEqual(["other"]);
    expect(visiblePersonalAiHistory([item], [])).toEqual([item]);
  });
  it.each(["running", "reserved", "refunded", "reconciling"])("hides %s jobs that have nothing to edit", (status) => {
    const item = { jobId: "one", engineJobId: "engine-one", status: "settled", concept: "꽃", titleKo: null, cleanupState: null } as AiHistoryDto;
    expect(visiblePersonalAiHistory([item, { ...item, jobId: "two", engineJobId: "engine-two", status }], [])).toEqual([item]);
  });
});
