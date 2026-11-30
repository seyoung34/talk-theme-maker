import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAdminSession } from "./useAdminSession";

afterEach(() => vi.unstubAllGlobals());
const stubFetch = (impl: () => Promise<unknown>) => {
  const fetchMock = vi.fn(impl);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};
const json = (body: unknown, ok = true) => Promise.resolve({ ok, json: () => Promise.resolve(body) });

describe("useAdminSession", () => {
  it("does not request the session while disabled", () => {
    const fetchMock = stubFetch(() => json({ isAdmin: true }));
    const { result } = renderHook(() => useAdminSession(false));
    expect(result.current).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is true only for isAdmin === true", async () => {
    stubFetch(() => json({ user: { email: null }, isAdmin: true }));
    const { result } = renderHook(() => useAdminSession(true));
    await waitFor(() => expect(result.current).toBe(true));
  });

  it.each([
    ["non-admin", () => json({ user: null, isAdmin: false })],
    ["truthy but not true", () => json({ isAdmin: "yes" })],
    ["error status", () => json({ isAdmin: true }, false)],
    ["network failure", () => Promise.reject(new Error("offline"))],
  ])("stays false for %s", async (_name, impl) => {
    const fetchMock = stubFetch(impl as () => Promise<unknown>);
    const { result } = renderHook(() => useAdminSession(true));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/session", { cache: "no-store" }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(result.current).toBe(false);
  });
});
