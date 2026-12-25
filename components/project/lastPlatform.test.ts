// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readLastPlatform, saveLastPlatform } from "./lastPlatform";

describe("last editor platform", () => {
  beforeEach(() => localStorage.clear());

  it("defaults to iOS and remembers a successful platform choice", () => {
    expect(readLastPlatform()).toBe("ios");
    saveLastPlatform("android");
    expect(readLastPlatform()).toBe("android");
    saveLastPlatform("ios");
    expect(readLastPlatform()).toBe("ios");
  });

  it("defaults to iOS when storage cannot be read", () => {
    const spy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    expect(readLastPlatform()).toBe("ios");
    spy.mockRestore();
  });
});
