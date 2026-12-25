// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { rememberSystemStartPlatform, selectStartVariant } from "./galleryStart";
import { readLastPlatform, saveLastPlatform } from "@/components/project/lastPlatform";

describe("system template start variant", () => {
  it("uses the chosen variant and falls back only when role start is active", () => {
    saveLastPlatform("ios");
    const variants = { android: { platform: "android" } };
    expect(selectStartVariant(variants, "android", variants.android, true)).toBe(variants.android);
    expect(selectStartVariant(variants, "ios", variants.android, false)).toBeUndefined();
    expect(selectStartVariant(variants, "ios", variants.android, true)).toBe(variants.android);
    expect(readLastPlatform()).toBe("ios");
    localStorage.clear();
  });

  it("remembers a matching variant start but preserves the preference for a fallback", () => {
    saveLastPlatform("android");
    rememberSystemStartPlatform("ios", "ios");
    expect(readLastPlatform()).toBe("ios");
    rememberSystemStartPlatform("ios", "android");
    expect(readLastPlatform()).toBe("ios");
    localStorage.clear();
  });
});
