import { describe, expect, it } from "vitest";
import androidManifest from "@/lib/theme/manifest/android.slots.json";
import iosManifest from "@/lib/theme/manifest/ios.slots.json";
import { getDerivedColorRule } from "@/lib/theme/project/colorInheritance";
import { allCanonicalRoles, isBubbleRole, isCanonicalRole, roleToSlot, rolesVisibleOn, slotToRole } from "@/lib/theme/role/registry";
import { getThemeSlots } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";

const platforms: ThemePlatform[] = ["android", "ios"];
const nonCanonical = ["main_body_color", "main_paragraph_pressed_color", "profile_image", "passcode", "unknown"];

describe("role registry: 108 role 왕복", () => {
  it("매니페스트에서 읽은 role 수가 설계 수치와 같다", () => {
    // 매니페스트가 바뀌면 이 숫자가 먼저 깨진다. 그때 별칭표(§1)를 다시 검토한다.
    const android = rolesVisibleOn("android");
    const ios = rolesVisibleOn("ios");
    const common = [...android].filter((role) => ios.has(role));
    expect(android.size).toBe(89);
    expect(ios.size).toBe(79);
    expect(common.length).toBe(60);
    expect([...android].filter((role) => !ios.has(role)).length).toBe(29);
    expect([...ios].filter((role) => !android.has(role)).length).toBe(19);
    expect(allCanonicalRoles().length).toBe(108);
  });

  it("registry가 보는 슬롯은 매니페스트 원본 JSON과 같다", () => {
    expect(androidManifest.map((slot) => slot.role).sort()).toEqual([...rolesVisibleOn("android")].sort());
    expect(iosManifest.map((slot) => slot.role).sort()).toEqual([...rolesVisibleOn("ios")].sort());
  });

  it("role이 슬롯을 가지면 slotToRole이 같은 role로 돌아오고, 없으면 undefined다", () => {
    for (const platform of platforms) {
      for (const role of allCanonicalRoles()) {
        const slot = roleToSlot(role, platform);
        if (slot) {
          expect(slot.platform).toBe(platform);
          expect(slot.role).toBe(role);
          expect(slotToRole({ id: slot.id, platform })).toBe(role);
        } else {
          expect(rolesVisibleOn(platform).has(role)).toBe(false);
        }
      }
    }
  });

  it("모든 슬롯이 role로 올라가고, 플랫폼 안에서 role↔슬롯이 1:1이다", () => {
    for (const platform of platforms) {
      const slots = getThemeSlots(platform);
      const roles = slots.map((slot) => slotToRole({ id: slot.id, platform }));
      expect(roles.every((role) => role !== undefined)).toBe(true);
      expect(new Set(roles).size).toBe(slots.length);
      expect(new Set(slots.map((slot) => slot.id)).size).toBe(slots.length);
    }
  });

  it("다른 플랫폼 슬롯 ID나 모르는 ID는 role로 해석하지 않는다", () => {
    expect(slotToRole({ id: "ios-bubble-me-1", platform: "android" })).toBeUndefined();
    expect(slotToRole({ id: "android-bubble-me-1", platform: "ios" })).toBeUndefined();
    expect(slotToRole({ id: "nope", platform: "android" })).toBeUndefined();
  });

  it("슬롯 ID를 규칙으로 추정하지 않는다(규칙과 다른 슬롯이 실제로 있다)", () => {
    const kebab = (role: string) => role.replace(/_/g, "-");
    let mismatched = 0;
    for (const platform of platforms) {
      for (const slot of getThemeSlots(platform)) if (slot.id !== `${platform}-${kebab(slot.role)}`) mismatched += 1;
    }
    expect(mismatched).toBeGreaterThan(0);
  });

  it("레거시 이름과 비매니페스트 role은 canonical에 없다", () => {
    for (const name of nonCanonical) expect(isCanonicalRole(name)).toBe(false);
    for (const role of allCanonicalRoles()) expect(nonCanonical).not.toContain(role);
  });

  it("말풍선 geometry 편집 role은 4개이고 양 플랫폼에 있다", () => {
    const roles = allCanonicalRoles().filter(isBubbleRole);
    expect([...roles].sort()).toEqual(["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"]);
    for (const role of roles) for (const platform of platforms) expect(roleToSlot(role, platform)).toBeDefined();
  });
});

describe("파생 색 규칙의 baseRole", () => {
  it("규칙 26개 각각의 baseRole이 규칙 role이 있는 같은 플랫폼에 존재한다", () => {
    const ruleRoles = allCanonicalRoles().filter((role) => getDerivedColorRule(role));
    expect(ruleRoles.length).toBe(26);
    for (const platform of platforms) {
      for (const role of rolesVisibleOn(platform)) {
        const rule = getDerivedColorRule(role);
        if (!rule) continue;
        const base = rule.baseRole;
        expect(rolesVisibleOn(platform).has(base as never), `${platform}:${role} → ${base}`).toBe(true);
      }
    }
  });
});
