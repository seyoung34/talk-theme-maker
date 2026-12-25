// @vitest-environment happy-dom
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { usePersonalAiHistory } from "./usePersonalAiHistory";

afterEach(() => vi.unstubAllGlobals());

it("loads only after entering personal, merges pages once, and does not refetch on tab changes", async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => ({ items: [{ jobId: "a" }], nextCursor: "next" }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ items: [{ jobId: "a" }, { jobId: "b" }], nextCursor: null }) });
  vi.stubGlobal("fetch", fetchMock);
  const { result, rerender } = renderHook(({ active }) => usePersonalAiHistory(active), { initialProps: { active: false } });
  expect(fetchMock).not.toHaveBeenCalled();
  rerender({ active: true });
  await waitFor(() => expect(result.current.map((item) => item.jobId)).toEqual(["a", "b"]));
  expect(fetchMock).toHaveBeenCalledTimes(2);
  rerender({ active: false });
  rerender({ active: true });
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
