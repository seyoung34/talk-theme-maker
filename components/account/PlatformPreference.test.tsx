import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { learnExportPlatform, mobilePlatform, PlatformSetting } from "./PlatformPreference";

afterEach(() => vi.unstubAllGlobals());

it("detects mobile channels and learns desktop exports conditionally", () => {
  expect(mobilePlatform(true, "desktop")).toBe("android");
  expect(mobilePlatform(false, "Android")).toBe("android");
  expect(mobilePlatform(false, "iPhone")).toBe("ios");
  expect(mobilePlatform(false, "Windows")).toBeNull();
  const request = vi.fn().mockResolvedValue(Response.json({ platform: "ios" }));
  vi.stubGlobal("fetch", request);
  learnExportPlatform("ios", false);
  expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({ platform: "ios", if_null: true });
});

it("saves manual choices and rolls back a failed change", async () => {
  const request = vi.fn().mockResolvedValueOnce(Response.json({ platform: "ios" })).mockRejectedValueOnce(new Error());
  vi.stubGlobal("fetch", request);
  render(<dl><PlatformSetting /></dl>);
  const ios = screen.getByRole("button", { name: "iPhone" });
  fireEvent.click(ios);
  expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({ platform: "ios", if_null: false });
  await waitFor(() => expect(ios.hasAttribute("disabled")).toBe(false));
  fireEvent.click(screen.getByRole("button", { name: "Android" }));
  await screen.findByRole("alert");
  expect(ios.getAttribute("aria-pressed")).toBe("true");
});
