import { describe, expect, it } from "vitest";
import type { SystemTemplateSummary } from "@/lib/theme/systemTemplates";
import { groupSystemTemplateRecords } from "./TemplateGalleryClient";

describe("gallery system template order", () => {
  it("preserves repository bundle order despite variant update times", () => {
    const items = [
      { id: "a-android", bundleId: "a", platform: "android", updatedAt: 1 },
      { id: "a-ios", bundleId: "a", platform: "ios", updatedAt: 2 },
      { id: "b-android", bundleId: "b", platform: "android", updatedAt: 999 },
    ] as SystemTemplateSummary[];
    const groups = groupSystemTemplateRecords(items);
    expect(groups.map((group) => group.id)).toEqual(["a", "b"]);
    expect(Object.keys(groups[0].variants)).toEqual(["android", "ios"]);
  });
});
