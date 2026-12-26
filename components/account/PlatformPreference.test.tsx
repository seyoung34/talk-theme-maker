import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { mobilePlatform, PlatformPreferenceProvider, PlatformSetting, useLearnExportPlatform, usePreferredPlatform } from "./PlatformPreference";

const auth = vi.hoisted(() => ({ change: vi.fn<(id: string | null) => void>() as (id: string | null) => void }));
vi.mock("@/lib/supabase/config", () => ({ hasSupabaseBrowserConfig: () => true }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ auth: {
    onAuthStateChange(listener: (event: string, session: unknown) => void) {
      auth.change = id => listener("SIGNED_IN", id ? { user: { id } } : null);
      auth.change("first");
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    },
  } }),
}));

afterEach(() => vi.unstubAllGlobals());

function Consumer() {
  const platform = usePreferredPlatform();
  const learn = useLearnExportPlatform();
  return <button onClick={() => learn("ios")}>export {platform ?? "unset"}</button>;
}

function page() {
  return <PlatformPreferenceProvider><dl><PlatformSetting /></dl><Consumer /></PlatformPreferenceProvider>;
}

it("detects mobile channels and learns desktop exports only once", async () => {
  expect(mobilePlatform(true, "desktop")).toBe("android");
  expect(mobilePlatform(false, "Android")).toBe("android");
  expect(mobilePlatform(false, "iPhone")).toBe("ios");
  expect(mobilePlatform(false, "Windows")).toBeNull();
  const request = vi.fn().mockResolvedValueOnce(Response.json({ platform: null })).mockResolvedValueOnce(Response.json({ platform: "ios" }));
  vi.stubGlobal("fetch", request);
  render(page());
  await waitFor(() => expect(screen.getByText("iPhone").hasAttribute("disabled")).toBe(false));
  fireEvent.click(screen.getByText("export unset"));
  expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({ platform: "ios", if_null: true });
  fireEvent.click(await screen.findByText("export ios"));
  expect(request).toHaveBeenCalledTimes(2);
});

it("caches mobile learning across rerenders until the authenticated user changes", async () => {
  vi.stubGlobal("navigator", { userAgent: "Android" });
  const request = vi.fn().mockResolvedValueOnce(Response.json({ platform: "ios" })).mockResolvedValueOnce(Response.json({ platform: "android" }));
  vi.stubGlobal("fetch", request);
  const view = render(page());
  await screen.findByText("export ios");
  expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({ platform: "android", if_null: true });
  view.rerender(page());
  act(() => auth.change("first"));
  expect(request).toHaveBeenCalledOnce();
  act(() => auth.change(null));
  expect(screen.getByText("export unset")).toBeTruthy();
  act(() => auth.change("second"));
  await screen.findByText("export android");
  expect(request).toHaveBeenCalledTimes(2);
});

it("blocks changes during loading, syncs saved choices and rolls back a failed change", async () => {
  const request = vi.fn().mockResolvedValueOnce(Response.json({ platform: null }))
    .mockResolvedValueOnce(Response.json({ platform: "ios" })).mockRejectedValueOnce(new Error());
  vi.stubGlobal("fetch", request);
  render(page());
  const ios = screen.getByRole("button", { name: "iPhone" });
  expect(ios.hasAttribute("disabled")).toBe(true);
  await waitFor(() => expect(ios.hasAttribute("disabled")).toBe(false));
  fireEvent.click(ios);
  expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({ platform: "ios", if_null: false });
  await screen.findByText("export ios");
  fireEvent.click(screen.getByRole("button", { name: "Android" }));
  await screen.findByRole("alert");
  expect(ios.getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByText("export ios")).toBeTruthy();
});
