import { getThemeSlots, type ThemeAssetSlot } from "@/lib/theme/templates";
import type { ThemePlatform, ThemeResourceRole } from "@/lib/theme/types";

/**
 * 두 매니페스트(`manifest/{android,ios}.slots.json`)에 존재하는 role의 합집합(108개).
 *
 * `ThemeResourceRole` 유니온에는 매니페스트에 없는 이름 5개가 더 있다. 레거시 이름 둘
 * (`main_body_color`, `main_paragraph_pressed_color`)과 `profile_image`, `passcode`, `unknown`이다.
 * 이 타입은 그 5개를 뺀다. 실제로 108개인지는 `registry.test.ts`가 매니페스트를 읽어 단언한다.
 */
export type CanonicalRole = Exclude<
  ThemeResourceRole,
  "main_body_color" | "main_paragraph_pressed_color" | "profile_image" | "passcode" | "unknown"
>;

const platforms: readonly ThemePlatform[] = ["android", "ios"];

type PlatformIndex = {
  roleToSlot: Map<CanonicalRole, ThemeAssetSlot>;
  slotIdToRole: Map<string, CanonicalRole>;
};

/**
 * 슬롯 ID를 규칙(`플랫폼-kebab(role)`)으로 추정하지 않는다. 168개 중 59개가 규칙과 다르다.
 * 매니페스트에서 읽은 슬롯 목록으로만 표를 만든다. 한 플랫폼 안에서 role은 슬롯과 1:1이다.
 */
function buildIndex(platform: ThemePlatform): PlatformIndex {
  const roleToSlot = new Map<CanonicalRole, ThemeAssetSlot>();
  const slotIdToRole = new Map<string, CanonicalRole>();
  for (const slot of getThemeSlots(platform)) {
    const role = slot.role as CanonicalRole;
    if (roleToSlot.has(role)) throw new Error(`role ${role} has more than one ${platform} slot`);
    if (slotIdToRole.has(slot.id)) throw new Error(`slot id ${slot.id} appears twice on ${platform}`);
    roleToSlot.set(role, slot);
    slotIdToRole.set(slot.id, role);
  }
  return { roleToSlot, slotIdToRole };
}

const indexByPlatform: Record<ThemePlatform, PlatformIndex> = {
  android: buildIndex("android"),
  ios: buildIndex("ios"),
};

const visibleRolesByPlatform: Record<ThemePlatform, ReadonlySet<CanonicalRole>> = {
  android: new Set(indexByPlatform.android.roleToSlot.keys()),
  ios: new Set(indexByPlatform.ios.roleToSlot.keys()),
};

/** 매니페스트 슬롯 → role. 플랫폼에 없는 슬롯 ID면 `undefined`. */
export function slotToRole(slot: { id: string; platform: ThemePlatform }): CanonicalRole | undefined {
  return indexByPlatform[slot.platform].slotIdToRole.get(slot.id);
}

/** role → 그 플랫폼의 슬롯. 그 플랫폼에 슬롯이 없으면(한쪽에만 있는 role) `undefined`. */
export function roleToSlot(role: CanonicalRole, platform: ThemePlatform): ThemeAssetSlot | undefined {
  return indexByPlatform[platform].roleToSlot.get(role);
}

/** 그 플랫폼 편집 UI에 노출할 수 있는 role(= 슬롯이 있는 role). 숨김은 삭제가 아니다. */
export function rolesVisibleOn(platform: ThemePlatform): ReadonlySet<CanonicalRole> {
  return visibleRolesByPlatform[platform];
}

/** 두 플랫폼 role의 합집합. */
export function allCanonicalRoles(): CanonicalRole[] {
  const all = new Set<CanonicalRole>();
  for (const platform of platforms) for (const role of visibleRolesByPlatform[platform]) all.add(role);
  return [...all];
}

export function isCanonicalRole(value: string): value is CanonicalRole {
  return platforms.some((platform) => visibleRolesByPlatform[platform].has(value as CanonicalRole));
}

/** 말풍선 편집기가 geometry를 편집하는 role(매니페스트의 `editableInBubbleEditor`). */
export type BubbleRole = Extract<CanonicalRole, "bubble_me_1" | "bubble_me_2" | "bubble_you_1" | "bubble_you_2">;

const bubbleEditableRoles: ReadonlySet<CanonicalRole> = new Set(
  platforms.flatMap((platform) =>
    [...indexByPlatform[platform].roleToSlot.values()].filter((slot) => slot.editableInBubbleEditor).map((slot) => slot.role as CanonicalRole),
  ),
);

export function isBubbleRole(role: string): role is BubbleRole {
  return bubbleEditableRoles.has(role as CanonicalRole);
}
