import { describe, expect, it } from "vitest";
import { AiEngineClientError } from "@/lib/theme/engineResult/client";
import { keyAfterFailure } from "./aiRequestKey";

describe("template request key after failure", () => {
  const current = { signature: "cat", key: "request-1" };
  it.each(["AI_REQUEST_CLOSED", "AI_INTAKE_PAUSED"])("clears a confirmed closed request (%s)", (code) => {
    expect(keyAfterFailure(current, current.key, new AiEngineClientError("closed", 409, code))).toBeNull();
  });
  it("keeps the key when no response or an uncertain response arrives", () => {
    for (const cause of [new TypeError("network error"), new DOMException("timeout", "TimeoutError"), new AiEngineClientError("error", 503), new AiEngineClientError("conflict", 409)]) {
      expect(keyAfterFailure(current, current.key, cause)).toBe(current);
    }
  });
  it("does not clear a newer request when an older response arrives", () => {
    expect(keyAfterFailure(current, "older", new AiEngineClientError("closed", 409, "AI_REQUEST_CLOSED"))).toBe(current);
  });
});
