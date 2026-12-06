import { afterEach, describe, expect, it, vi } from "vitest";
import { shouldShowTemplateAiPrompt } from "@/components/template/templateAiPromptGate";

describe("shouldShowTemplateAiPrompt", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns true for admin session when flags are enabled", () => {
    expect(
      shouldShowTemplateAiPrompt({
        flagEnabled: true,
        roleDraftRead: true,
        isAdminSession: true,
        devPreview: false,
      }),
    ).toBe(true);
  });

  it("returns false when flagEnabled or roleDraftRead is false", () => {
    expect(
      shouldShowTemplateAiPrompt({
        flagEnabled: false,
        roleDraftRead: true,
        isAdminSession: true,
        devPreview: false,
      }),
    ).toBe(false);

    expect(
      shouldShowTemplateAiPrompt({
        flagEnabled: true,
        roleDraftRead: false,
        isAdminSession: true,
        devPreview: false,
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
      }),
    ).toBe(true);

    vi.stubEnv("NODE_ENV", "production");
    expect(
      shouldShowTemplateAiPrompt({
        flagEnabled: true,
        roleDraftRead: true,
        isAdminSession: false,
        devPreview: true,
      }),
    ).toBe(false);
  });
});
