import { afterEach, describe, expect, it, vi } from "vitest";
import { isPlatformToggleFlagEnabled, shouldShowPlatformToggle } from "./platformToggleGate";

afterEach(() => vi.unstubAllEnvs());

describe("platform toggle gate", () => {
  const all = { toggleFlag: true, roleDraftRead: true, isAdminSession: true, isAdminMode: false };

  it("shows only when every condition holds", () => {
    expect(shouldShowPlatformToggle(all)).toBe(true);
    expect(shouldShowPlatformToggle({ ...all, isAdminSession: false })).toBe(true);
  });

  it("opens the admin editor only when the authority path is ready", () => {
    expect(shouldShowPlatformToggle({ ...all, isAdminMode: true, systemAuthorityReady: true })).toBe(true);
    expect(shouldShowPlatformToggle({ ...all, isAdminMode: true, systemAuthorityReady: false })).toBe(false);
    expect(shouldShowPlatformToggle({ ...all, isAdminMode: true, systemAuthorityReady: true, roleDraftRead: false })).toBe(false);
  });

  it.each([
    ["toggle flag off", { toggleFlag: false }],
    ["read flag off", { roleDraftRead: false }],
    ["system-template admin editor", { isAdminMode: true }],
  ])("hides when %s", (_name, patch) => {
    expect(shouldShowPlatformToggle({ ...all, ...patch })).toBe(false);
  });

  it("reads the flag as exactly '1' (default off)", () => {
    expect(isPlatformToggleFlagEnabled()).toBe(false);
    for (const value of ["0", "true", "", "2"]) {
      vi.stubEnv("NEXT_PUBLIC_PLATFORM_TOGGLE_ENABLED", value);
      expect(isPlatformToggleFlagEnabled()).toBe(false);
    }
    vi.stubEnv("NEXT_PUBLIC_PLATFORM_TOGGLE_ENABLED", "1");
    expect(isPlatformToggleFlagEnabled()).toBe(true);
  });
});
