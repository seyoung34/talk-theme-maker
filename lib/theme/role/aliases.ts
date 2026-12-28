import type { CanonicalRole } from "@/lib/theme/role/registry";
import type { ThemePlatform } from "@/lib/theme/types";

/**
 * 플랫폼마다 이름이 다른 같은 뜻의 role 쌍.
 *
 * - `confirmed`: 정본 키를 `canonical` 하나로 합친다. 두 role 모두 이 키로 읽고 쓴다.
 * - `proposed`: 사람 확인이 필요한 후보. 키를 합치지 않는다(항등). 표에는 근거를 남기기 위해 둔다.
 *
 * P4~P8은 별칭이 아니라 손실 번역 규칙이거나 근거가 부족해 표에 넣지 않는다(설계 §1.2).
 */
export type RoleAliasEntry = {
  group: string;
  members: Partial<Record<ThemePlatform, CanonicalRole>>;
  status: "confirmed" | "proposed";
  /** `confirmed`일 때만 의미가 있다. 합쳐진 키. */
  canonical: CanonicalRole;
};

export const ROLE_ALIASES: readonly RoleAliasEntry[] = [
  {
    // P1: 라벨 동일 "메뉴 버튼 아이콘 색상", section/group 동일, 파생 규칙(입력바 기준 muted-foreground) 동일.
    group: "chat-menu-icon",
    members: { android: "chat_menu_icon_color", ios: "chat_button_foreground_color" },
    status: "confirmed",
    canonical: "chat_menu_icon_color",
  },
  {
    // P2: 라벨·파생 규칙은 같지만 Android는 "입력창 글자", iOS는 "버튼 텍스트"로 읽힌다.
    group: "chat-input-text",
    members: { android: "chat_input_text_color", ios: "chat_button_text_color" },
    status: "proposed",
    canonical: "chat_input_text_color",
  },
  {
    // P3: 실기기에서 같은 요소로 확인했지만 두 플랫폼 값이 다른 저장본은 한쪽이 shadow로 밀리고, iOS는 알파 지원 role이다.
    group: "chat-menu-button-background",
    members: { android: "chat_menu_button_color", ios: "chat_button_background_color" },
    status: "proposed",
    canonical: "chat_menu_button_color",
  },
];

/**
 * 예전에 쓰던 이름. 읽을 때 현재 role로 올린다.
 * `lib/theme/project/legacyOverrides.ts`가 슬롯 ID로 처리하던 개명 2쌍을 role 단위로 흡수한 것이다.
 */
export const LEGACY_ROLE_ALIASES: Readonly<Record<string, CanonicalRole>> = {
  main_body_color: "tab_paragraph_color",
  main_paragraph_pressed_color: "tab_paragraph_pressed_color",
};

export type ResolvedRoleAlias = {
  canonical: CanonicalRole;
  via: "legacy" | "alias" | "identity";
};

/** role 이름을 저장 키로 해석한다. 확정 별칭·레거시만 바꾸고 나머지는 항등이다. */
export function resolveRoleAlias(role: string): ResolvedRoleAlias {
  const legacy = LEGACY_ROLE_ALIASES[role];
  if (legacy) return { canonical: legacy, via: "legacy" };
  for (const entry of ROLE_ALIASES) {
    if (entry.status !== "confirmed") continue;
    if (entry.members.android === role || entry.members.ios === role) {
      return { canonical: entry.canonical, via: role === entry.canonical ? "identity" : "alias" };
    }
  }
  return { canonical: role as CanonicalRole, via: "identity" };
}

/** 저장 키에 대응하는 그 플랫폼의 role. 확정 별칭이 아니면 키 자신이다. */
export function aliasKeyToPlatformRole(key: CanonicalRole, platform: ThemePlatform): CanonicalRole {
  for (const entry of ROLE_ALIASES) {
    if (entry.status === "confirmed" && entry.canonical === key) return entry.members[platform] ?? key;
  }
  return key;
}

/** 키가 제안(proposed) 별칭의 구성원이면 그 항목. 사람 확인이 필요한 role 보고에 쓴다. */
export function findProposedAlias(role: string): RoleAliasEntry | undefined {
  return ROLE_ALIASES.find((entry) => entry.status === "proposed" && (entry.members.android === role || entry.members.ios === role));
}

export type AliasConflictInput<T> = { role: CanonicalRole; value: T };

/**
 * 두 플랫폼에 서로 다른 값이 있을 때의 정리. 활성 플랫폼 값이 정본이 되고 반대 값은 `shadow`로
 * 한 번 보관한다(조용한 폐기 금지). 값이 같으면 `shadow`는 없다. UI에는 노출하지 않는다.
 */
export function resolveAliasConflict<T>(
  active: AliasConflictInput<T>,
  other: AliasConflictInput<T>,
  equals: (a: T, b: T) => boolean = (a, b) => JSON.stringify(a) === JSON.stringify(b),
): { value: T; shadow?: AliasConflictInput<T> } {
  return equals(active.value, other.value) ? { value: active.value } : { value: active.value, shadow: other };
}
