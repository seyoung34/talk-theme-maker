// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { buildExportHandoffPath, buildExportHandoffUrl, normalizeExportJobId } from "./exportHandoff";

const SAMPLE_UUID = "123e4567-e89b-12d3-a456-426614174000";

describe("exportHandoff", () => {
  it("accepts only valid UUID export job ids", () => {
    expect(normalizeExportJobId(SAMPLE_UUID)).toBe(SAMPLE_UUID);
    expect(normalizeExportJobId(`  ${SAMPLE_UUID}  `)).toBe(SAMPLE_UUID);
    expect(normalizeExportJobId("https://storage.googleapis.com/bucket/file.apk?X-Goog-Signature=abc")).toBeNull();
    expect(normalizeExportJobId("secret-token-123")).toBeNull();
    expect(normalizeExportJobId("my-theme.ktheme")).toBeNull();
    expect(normalizeExportJobId(null)).toBeNull();
  });

  it("builds safe relative paths with #exports anchor", () => {
    expect(buildExportHandoffPath()).toBe("/account#exports");
    expect(buildExportHandoffPath("not-a-uuid")).toBe("/account#exports");
    expect(buildExportHandoffPath(SAMPLE_UUID)).toBe(`/account?highlight=${SAMPLE_UUID}#exports`);
  });

  it("builds safe absolute URLs without file URLs, tokens, or filenames", () => {
    const plain = buildExportHandoffUrl({ origin: "https://talktheme.shop" });
    expect(plain).toBe("https://talktheme.shop/account#exports");

    const withJob = buildExportHandoffUrl({
      origin: "https://talktheme.shop",
      exportJobId: SAMPLE_UUID,
    });
    expect(withJob).toBe(`https://talktheme.shop/account?highlight=${SAMPLE_UUID}#exports`);

    const rejectingToken = buildExportHandoffUrl({
      origin: "https://talktheme.shop",
      exportJobId: "token=abc&filename=secret.apk",
    });
    expect(rejectingToken).toBe("https://talktheme.shop/account#exports");
    expect(rejectingToken).not.toContain("token");
    expect(rejectingToken).not.toContain("secret.apk");
  });
});
