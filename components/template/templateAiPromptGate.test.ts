import { afterEach, describe, expect, it, vi } from "vitest";
import { shouldShowTemplateAiPrompt } from "@/components/template/templateAiPromptGate";

describe("shouldShowTemplateAiPrompt", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns true for admin session on desktop when flags are enabled", () => {
    expect(
      shouldShowTemplateAiPrompt({
        flagEnabled: true,
        roleDraftRead: true,
        isAdminSession: true,
        devPreview: false,
        isDesktop: true,
      }),
    ).toBe(true);
  });

  it("returns false when flagEnabled, roleDraftRead, or isDesktop is false", () => {
    expect(
      shouldShowTemplateAiPrompt({
        flagEnabled: false,
        roleDraftRead: true,
        isAdminSession: true,
        devPreview: false,
        isDesktop: true,
      }),
    ).toBe(false);

    expect(
      shouldShowTemplateAiPrompt({
        flagEnabled: true,
        roleDraftRead: false,
        isAdminSession: true,
        devPreview: false,
        isDesktop: true,
      }),
    ).toBe(false);

    expect(
      shouldShowTemplateAiPrompt({
        flagEnabled: true,
        roleDraftRead: true,
        isAdminSession: true,
        devPreview: false,
        isDesktop: false,
      }),
    ).toBe(false);
  });

  it("returns false for non-admin without devPreview", () => {
    expect(
      shouldShowTemplateAiPrompt({
        flagEnabled: true,
        roleDraftRead: true,
        isAdminSession: false,
        devPreview: false,
        isDesktop: true,
      }),
    ).toBe(false);
  });

  it("allows devPreview outside production and ignores it in production", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(
      shouldShowTemplateAiPrompt({
        flagEnabled: true,
        roleDraftRead: true,
        isAdminSession: false,
        devPreview: true,
        isDesktop: true,
      }),
    ).toBe(true);

    vi.stubEnv("NODE_ENV", "production");
    expect(
      shouldShowTemplateAiPrompt({
        flagEnabled: true,
        roleDraftRead: true,
        isAdminSession: false,
        devPreview: true,
        isDesktop: true,
      }),
    ).toBe(false);
  });
});
