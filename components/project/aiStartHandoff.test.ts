// @vitest-environment happy-dom
import { AI_GENERATION_QUALITY } from "./aiQuality";
import { afterEach, describe, expect, it, vi } from "vitest";
import { aiStartHandoffKey, takeAiStartHandoff, writeAiStartHandoff } from "@/components/project/aiStartHandoff";

describe("aiStartHandoff", () => {
  afterEach(() => {
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it("writes and takes handoff once, then returns null", () => {
    writeAiStartHandoff({ jobId: "job-123", concept: "치즈 고양이", platform: "ios", quality: AI_GENERATION_QUALITY }, 1000);

    const first = takeAiStartHandoff(2000);
    expect(first).toMatchObject({
      v: 1,
      jobId: "job-123",
      concept: "치즈 고양이",
      platform: "ios",
      createdAt: 1000,
      quality: 4,
    });
    expect(first?.nonce).toBeTruthy();

    expect(takeAiStartHandoff(2500)).toBeNull();
  });

  it("returns null and clears entry when TTL expired", () => {
    writeAiStartHandoff({ jobId: "job-123", concept: "고양이", platform: "android" }, 1000);
    expect(takeAiStartHandoff(1000 + 30 * 60_000 + 1)).toBeNull();
    expect(window.sessionStorage.getItem(aiStartHandoffKey)).toBeNull();
  });

  it("returns null for malformed JSON or mismatched version", () => {
    window.sessionStorage.setItem(aiStartHandoffKey, "{bad-json");
    expect(takeAiStartHandoff()).toBeNull();

    window.sessionStorage.setItem(
      aiStartHandoffKey,
      JSON.stringify({ v: 2, jobId: "job-1", concept: "x", platform: "ios", createdAt: 1000, nonce: "n" }),
    );
    expect(takeAiStartHandoff(1500)).toBeNull();
  });

  it("handles sessionStorage exceptions safely", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(takeAiStartHandoff()).toBeNull();
  });
});

it("preserves a supported style and discards unknown styles", () => {
  writeAiStartHandoff({ jobId: "j", concept: "cat", platform: "ios", styleTemplateId: "pixel-art" }, 1000);
  expect(takeAiStartHandoff(1100)?.styleTemplateId).toBe("pixel-art");
  writeAiStartHandoff({ jobId: "j", concept: "cat", platform: "ios", styleTemplateId: "brand-new-style" }, 1000);
  expect(takeAiStartHandoff(1100)?.styleTemplateId).toBe("brand-new-style");
  writeAiStartHandoff({ jobId: "j", concept: "cat", platform: "ios", styleTemplateId: "../bad" }, 1000);
  expect(takeAiStartHandoff(1100)?.styleTemplateId).toBeUndefined();
});
