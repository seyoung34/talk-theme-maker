import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useSignedInSession } from "./useSignedInSession";

function mockSession(user: unknown) {
  const fetchMock = vi.fn().mockImplementation(async () => Response.json({ user, isAdmin: false }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe("useSignedInSession", () => {
  it("does not call the session API when disabled", () => {
    const fetchMock = mockSession({ email: "a@b.c" });
    const { result } = renderHook(() => useSignedInSession(false));
    expect(result.current).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("treats any signed-in user, admin or not, as signed in", async () => {
    mockSession({ email: "a@b.c" });
    const { result } = renderHook(() => useSignedInSession(true));
    await waitFor(() => expect(result.current).toBe(true));
  });

  it("re-reads the session on focus so login/logout in another tab is reflected", async () => {
    const fetchMock = mockSession(null);
    const { result } = renderHook(() => useSignedInSession(true));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(result.current).toBe(false);

    fetchMock.mockImplementation(async () => Response.json({ user: { email: "a@b.c" }, isAdmin: false }));
    act(() => { window.dispatchEvent(new Event("focus")); });
    await waitFor(() => expect(result.current).toBe(true));

    fetchMock.mockImplementation(async () => Response.json({ user: null, isAdmin: false }));
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    await waitFor(() => expect(result.current).toBe(false));
  });
});
