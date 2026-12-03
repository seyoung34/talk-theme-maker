import { describe, expect, it } from "vitest";
import { showLocalTemplate } from "./localTemplate";

describe("local template guard", () => {
  it("never shows in production", () => {
    expect(showLocalTemplate("production", undefined, false, 0)).toBe(false);
    expect(showLocalTemplate("production", "configured", false, 0)).toBe(false);
  });
  it("shows only when unconfigured or a completed query is empty", () => {
    expect(showLocalTemplate("development", undefined, true, 0)).toBe(true);
    expect(showLocalTemplate("development", "configured", true, 0)).toBe(false);
    expect(showLocalTemplate("development", "configured", false, 0)).toBe(true);
    expect(showLocalTemplate("development", "configured", false, 1)).toBe(false);
  });
});
