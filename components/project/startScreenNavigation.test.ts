import { describe, expect, it } from "vitest";
import { getSectionGroups } from "@/components/project/projectModel";
import { isSameStartScene, navigationForStartScreen } from "@/components/project/startScreenNavigation";
import { getAuthoringSlots } from "@/lib/theme/project/authoringPolicy";
import { getThemeSlots } from "@/lib/theme/templates";

describe("navigationForStartScreen", () => {
  it.each([["friends", "main"], ["chats", "tabs"], ["chatroom", "chatroom"], ["profile", "main"], [undefined, "main"]] as const)("%s → %s, 그 섹션에 있는 그룹으로 연다", (screenId, section) => {
    for (const platform of ["android", "ios"] as const) {
      const navigation = navigationForStartScreen(screenId, platform);
      expect(navigation.activeSection).toBe(section);
      expect(getSectionGroups(section, getAuthoringSlots(getThemeSlots(platform), platform))).toContain(navigation.activeGroup);
      expect(navigation.selectedSlotId).toBeUndefined();
    }
  });

  it("친구 화면은 기존 시작 상태와 같다", () => {
    expect(navigationForStartScreen(undefined, "android")).toEqual({ activeSection: "main", activeGroup: "background", selectedSlotId: undefined });
    expect(navigationForStartScreen(undefined, "ios").activeGroup).toBe("background");
  });
});

describe("isSameStartScene", () => {
  it.each([
    ["friends", "android", "main", true],
    ["chatroom", "android", "chatroom", true],
    ["profile", "android", "main", false],
    ["friends", "ios", "main", false],
    ["chats", "android", "main", false],
    [undefined, "android", "main", false],
  ] as const)("%s(%s) → %s: %s", (screenId, platform, section, expected) => {
    expect(isSameStartScene({ screenId, platform }, { section, platform: "android" })).toBe(expected);
  });
});
