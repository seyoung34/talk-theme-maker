// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { parseAiTemplateCards, useAiTemplates } from "./useAiTemplates";
const card = { slug: "sample", title: "강아지", promptKo: "귀여운 강아지", subjectHighlight: "강아지", thumbnailUrl: "/images/ai-templates/paper.webp", styleTemplateId: "../bad" };
describe("AI gallery data", () => {
  it("skips malformed cards and keeps removed styles without hints", () => {
    expect(parseAiTemplateCards({ templates: [null, {}, card, card] })).toEqual([{ id: "sample", title: card.title, promptKo: card.promptKo, subjectHighlight: card.subjectHighlight, thumbnail: card.thumbnailUrl, styleTemplateId: undefined }]);
  });
  it("keeps a style id this build has never heard of", () => {
    expect(parseAiTemplateCards({ templates: [{ ...card, styleTemplateId: "brand-new-style" }] })[0].styleTemplateId).toBe("brand-new-style");
  });
  it("keeps successful empty lists empty", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ templates: [] }) }));
    const { result, unmount } = renderHook(() => useAiTemplates(true));
    await waitFor(() => expect(result.current).toEqual([])); unmount(); vi.unstubAllGlobals();
  });
  it("falls back on network failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const { result, unmount } = renderHook(() => useAiTemplates(true));
    await waitFor(() => expect(result.current).toHaveLength(3)); unmount(); vi.unstubAllGlobals();
  });
});
