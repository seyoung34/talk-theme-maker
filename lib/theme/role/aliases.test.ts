import { describe, expect, it } from "vitest";
import { applyDerivedColorTransform, getDerivedColorRule } from "@/lib/theme/project/colorInheritance";
import {
  LEGACY_ROLE_ALIASES,
  ROLE_ALIASES,
  aliasKeyToPlatformRole,
  findProposedAlias,
  resolveAliasConflict,
  resolveRoleAlias,
} from "@/lib/theme/role/aliases";
import { isCanonicalRole, roleToSlot } from "@/lib/theme/role/registry";

describe("별칭 표", () => {
  it("확정은 P1 한 쌍뿐이고 P2·P3은 제안이다", () => {
    expect(ROLE_ALIASES.filter((entry) => entry.status === "confirmed").map((entry) => entry.members)).toEqual([
      { android: "chat_menu_icon_color", ios: "chat_button_foreground_color" },
    ]);
    expect(ROLE_ALIASES.filter((entry) => entry.status === "proposed")).toHaveLength(2);
  });

  it("모든 항목의 양쪽 role이 각 플랫폼 슬롯으로 존재하고 kind가 같다", () => {
    for (const entry of ROLE_ALIASES) {
      const android = roleToSlot(entry.members.android!, "android");
      const ios = roleToSlot(entry.members.ios!, "ios");
      expect(android, entry.group).toBeDefined();
      expect(ios, entry.group).toBeDefined();
      expect(android!.kind, entry.group).toBe(ios!.kind);
    }
  });

  it("확정 쌍은 파생 색 규칙(기준 role·변환)이 같다", () => {
    for (const entry of ROLE_ALIASES.filter((item) => item.status === "confirmed")) {
      const a = getDerivedColorRule(entry.members.android!);
      const i = getDerivedColorRule(entry.members.ios!);
      expect(a).toBeDefined();
      expect(a).toEqual(i);
      // 같은 변환이므로 같은 기준색에서 같은 값이 나온다.
      expect(applyDerivedColorTransform("#336699", a!.transform)).toBe(applyDerivedColorTransform("#336699", i!.transform));
    }
  });

  it("제안 쌍은 키를 합치지 않는다(항등)", () => {
    for (const entry of ROLE_ALIASES.filter((item) => item.status === "proposed")) {
      for (const role of Object.values(entry.members)) {
        expect(resolveRoleAlias(role!)).toEqual({ canonical: role, via: "identity" });
        expect(findProposedAlias(role!)).toBe(entry);
      }
    }
  });

  it("확정 별칭은 두 role을 한 키로 합친다", () => {
    expect(resolveRoleAlias("chat_button_foreground_color")).toEqual({ canonical: "chat_menu_icon_color", via: "alias" });
    expect(resolveRoleAlias("chat_menu_icon_color")).toEqual({ canonical: "chat_menu_icon_color", via: "identity" });
    expect(aliasKeyToPlatformRole("chat_menu_icon_color", "ios")).toBe("chat_button_foreground_color");
    expect(aliasKeyToPlatformRole("chat_menu_icon_color", "android")).toBe("chat_menu_icon_color");
    expect(aliasKeyToPlatformRole("main_title_color", "ios")).toBe("main_title_color");
  });

  it("레거시 별칭 2쌍은 현재 role로 올라가고 결과는 canonical이다", () => {
    expect(resolveRoleAlias("main_body_color")).toEqual({ canonical: "tab_paragraph_color", via: "legacy" });
    expect(resolveRoleAlias("main_paragraph_pressed_color")).toEqual({ canonical: "tab_paragraph_pressed_color", via: "legacy" });
    expect(Object.keys(LEGACY_ROLE_ALIASES)).toHaveLength(2);
    for (const target of Object.values(LEGACY_ROLE_ALIASES)) expect(isCanonicalRole(target)).toBe(true);
  });

  it("별칭이 아닌 role은 항등이다", () => {
    expect(resolveRoleAlias("main_title_color")).toEqual({ canonical: "main_title_color", via: "identity" });
  });
});

describe("별칭 충돌", () => {
  it("값이 다르면 활성 값이 이기고 반대 값은 shadow로 남는다", () => {
    const result = resolveAliasConflict(
      { role: "chat_menu_icon_color", value: "#111111" },
      { role: "chat_button_foreground_color", value: "#222222" },
    );
    expect(result).toEqual({ value: "#111111", shadow: { role: "chat_button_foreground_color", value: "#222222" } });
  });

  it("값이 같으면 shadow가 없다", () => {
    expect(resolveAliasConflict({ role: "chat_menu_icon_color", value: "#111111" }, { role: "chat_button_foreground_color", value: "#111111" })).toEqual({ value: "#111111" });
  });
});
