import { describe, expect, it } from "vitest";
import android from "./android.slots.json";
import ios from "./ios.slots.json";

describe("tab icon guidance", () => {
  it("provides the sample image size and classifies regional icons as advanced", () => {
    for (const slot of [...android, ...ios].filter((item) => item.role.startsWith("tab_icon_"))) {
      expect(slot.constraints?.recommendedSize).toMatchObject({ width: 224, height: 224 });
      if (/^tab_icon_(call|piccoma)/.test(slot.role)) expect(slot.optionLevel).toBe("advanced");
    }
  });
});
