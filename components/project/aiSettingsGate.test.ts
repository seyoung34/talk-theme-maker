import { afterEach, describe, expect, it, vi } from "vitest";
import { isAiSettingsFlagEnabled, shouldShowAiSettings } from "./aiSettingsGate";

afterEach(() => vi.unstubAllEnvs());

describe("AI settings gate", () => {
  const truthTable: Array<[boolean, boolean, boolean, boolean]> = [
    [true, true, false, true],
    [true, true, true, false],
    [true, false, false, false],
    [true, false, true, false],
    [false, true, false, false],
    [false, true, true, false],
    [false, false, false, false],
    [false, false, true, false],
  ];

  it.each(truthTable)(
    "flagEnabled=%s, isAdminSession=%s, isAdminMode=%s -> %s",
    (flagEnabled, isAdminSession, isAdminMode, expected) => {
      expect(shouldShowAiSettings({ flagEnabled, isAdminSession, isAdminMode })).toBe(expected);
    },
  );

  it("reads NEXT_PUBLIC_AI_SETTINGS_ENABLED as exactly '1' (default off)", () => {
    expect(isAiSettingsFlagEnabled()).toBe(false);
    for (const value of ["0", "true", "", "2"]) {
      vi.stubEnv("NEXT_PUBLIC_AI_SETTINGS_ENABLED", value);
      expect(isAiSettingsFlagEnabled()).toBe(false);
    }
    vi.stubEnv("NEXT_PUBLIC_AI_SETTINGS_ENABLED", "1");
    expect(isAiSettingsFlagEnabled()).toBe(true);
  });
});

it("allows only non-production admin preview to bypass the session", () => {
  const gate = { flagEnabled: true, isAdminSession: false, isAdminMode: false, devPreview: true };
  vi.stubEnv("NODE_ENV", "development");
  expect(shouldShowAiSettings(gate)).toBe(true);
  expect(shouldShowAiSettings({ ...gate, flagEnabled: false })).toBe(false);
  vi.stubEnv("NODE_ENV", "production");
  expect(shouldShowAiSettings(gate)).toBe(false);
});
