import { describe, expect, it } from "vitest";
import { selectStartVariant } from "./galleryStart";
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
});
