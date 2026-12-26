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
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.cards).toEqual([]); unmount(); vi.unstubAllGlobals();
  });
  it("falls back on network failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const { result, unmount } = renderHook(() => useAiTemplates(true));
    await waitFor(() => expect(result.current.cards).toHaveLength(3)); unmount(); vi.unstubAllGlobals();
  });
  it("renders the server list in DB order at first render without fetching", () => {
    const fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock);
    const server = [{ ...card, slug: "silly-doodle", title: "하찮은 낙서" }, { ...card, slug: "pixel", title: "픽셀" }];
    const { result, unmount } = renderHook(() => useAiTemplates(true, server));
    expect(result.current.loading).toBe(false);
    expect(result.current.cards.map(item => item.id)).toEqual(["silly-doodle", "pixel"]);
    expect(fetchMock).not.toHaveBeenCalled(); unmount(); vi.unstubAllGlobals();
  });
  it("treats an empty server list as final and does not fetch", () => {
    const fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock);
    const { result, unmount } = renderHook(() => useAiTemplates(true, []));
    expect(result.current).toEqual({ cards: [], loading: false });
    expect(fetchMock).not.toHaveBeenCalled(); unmount(); vi.unstubAllGlobals();
  });
  it("shows loading instead of built-in cards until the response arrives, then uses server order", async () => {
    let resolve!: (value: unknown) => void;
    vi.stubGlobal("fetch", vi.fn().mockReturnValue(new Promise(r => { resolve = r; })));
    const { result, unmount } = renderHook(() => useAiTemplates(true));
    expect(result.current).toEqual({ cards: [], loading: true });
    resolve({ ok: true, json: async () => ({ templates: [{ ...card, slug: "silly-doodle", title: "하찮은 낙서" }, { ...card, slug: "pixel", title: "픽셀" }] }) });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.cards.map(item => item.id)).toEqual(["silly-doodle", "pixel"]); unmount(); vi.unstubAllGlobals();
  });
});
