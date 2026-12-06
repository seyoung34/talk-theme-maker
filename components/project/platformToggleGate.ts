/**
 * 편집기 플랫폼 토글(role 모델 2b-2b)의 노출 조건. 하나라도 아니면 토글도, 기기 프레임도 그리지 않는다(기존 화면 그대로).
 *
 * 1. 기능 플래그 `NEXT_PUBLIC_PLATFORM_TOGGLE_ENABLED=1`(기본 꺼짐)
 * 2. 읽기 플래그 `NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED=1` (정본이 있어야 전환할 수 있다)
 * 3. 관리자 세션 (`/api/session`의 `isAdmin`; 먼저 관리자에게만 열고, 문제가 없으면 나중에 모두에게 연다)
 * 4. 시스템 템플릿 편집용 관리자 편집기(`mode="admin"`)가 아닌 일반 사용자 편집기
 */

/** `NEXT_PUBLIC_*`는 정적 property access만 브라우저 번들에 주입된다. */
export function isPlatformToggleFlagEnabled(): boolean {
  return process.env.NEXT_PUBLIC_PLATFORM_TOGGLE_ENABLED?.trim() === "1";
}

export type PlatformToggleGate = {
  toggleFlag: boolean;
  roleDraftRead: boolean;
  isAdminSession: boolean;
  isAdminMode: boolean;
  systemAuthorityReady?: boolean;
};

export function shouldShowPlatformToggle({ toggleFlag, roleDraftRead, isAdminSession, isAdminMode, systemAuthorityReady }: PlatformToggleGate): boolean {
  return toggleFlag && roleDraftRead && isAdminSession && (!isAdminMode || Boolean(systemAuthorityReady));
}
