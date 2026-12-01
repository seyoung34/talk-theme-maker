/**
 * 관리자 양쪽 저장 경로의 오류 표지. `supabaseRepository`가 정적으로 가져오는 가벼운 모듈이라
 * 플래그가 꺼져 있을 때 무거운 오케스트레이터(`saveRoleAuthority.ts`)를 로드하지 않는다.
 */
export const roleAuthorityUnavailableCode = "role-authority-baseline-unavailable";
export const roleAuthorityConflictCode = "role-authority-conflict";
export class RoleAuthorityCancelledError extends Error {}
export class RoleAuthorityUnsupportedEditError extends Error {
  readonly code = "role-authority-unsupported-edit";
  constructor(readonly skipped: { platform: string; key: string; reason: string; roles?: string[] }[]) {
    super(`저장할 수 없는 변경: ${skipped.map(item => `${item.platform}:${item.key}`).join(", ")}`);
    this.name = "RoleAuthorityUnsupportedEditError";
  }
}

/** 새 경로를 쓸 수 없다(새 bundle·새 variant, 정본 재분류 실패). 쓰기 전이라 부작용이 없고 기존 저장으로 폴백한다. */
export class RoleAuthorityUnavailableError extends Error {
  readonly code = roleAuthorityUnavailableCode;
  constructor(message: string) {
    super(message);
    this.name = "RoleAuthorityUnavailableError";
  }
}

/** 다른 곳에서 먼저 저장했다. 이 시도는 활성 variant에 쓰지 못했고, 다시 불러온 뒤 저장해야 한다. */
export class RoleAuthorityConflictError extends Error {
  readonly code = roleAuthorityConflictCode;
  constructor(message = "다른 곳에서 먼저 바뀌었습니다. 다시 불러온 뒤 저장해 주세요.") {
    super(message);
    this.name = "RoleAuthorityConflictError";
  }
}

export function isRoleAuthorityUnavailableError(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === roleAuthorityUnavailableCode;
}
