import { describe, expect, it } from "vitest";
import { androidSplashLayout, selectDockRoles } from "./androidSplashLayout";
describe("Android splash dock", () => {
  it("uses active tabs with normal fallback in navigation order", () => {
    expect(selectDockRoles(new Set(["tab_icon_chats", "tab_icon_friends", "tab_icon_friends_focused"]))).toEqual(["tab_icon_friends_focused", "tab_icon_chats"]);
  });
  it.each([false, true])("fits a separately arranged safe dock: landscape=%s", landscape => {
    const plan = androidSplashLayout(landscape, 5);
    expect([plan.width, plan.height]).toEqual(landscape ? [2560, 1440] : [1440, 2560]);
    expect(plan.icons).toHaveLength(5);
    for (const r of plan.icons) {
      expect(r.x).toBeGreaterThan(0);
      expect(r.x + r.width).toBeLessThan(plan.width);
      expect(r.y + r.height).toBeLessThan(plan.height);
    }
  });
});
