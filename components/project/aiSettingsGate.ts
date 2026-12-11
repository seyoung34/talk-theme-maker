/**
 * `/edit` AI 설정 버튼 및 설정 모달의 3중 비노출 게이트(S0).
 * 하나라도 참이 아니면 설정 버튼도, 설정 모달도 렌더하지 않는다.
 *
 * 1. 빌드 플래그 `NEXT_PUBLIC_AI_SETTINGS_ENABLED=1` (기본 꺼짐)
 * 2. 로그인 세션 (`/api/session`의 `user`). 관리자 권한은 필요 없다.
 * 3. 일반 사용자 편집기 (`mode === "user"`, 즉 `isAdminMode === false`)
 */

/** `NEXT_PUBLIC_*`는 정적 property access만 브라우저 번들에 주입된다. */
export function isAiSettingsFlagEnabled(): boolean {
  return process.env.NEXT_PUBLIC_AI_SETTINGS_ENABLED?.trim() === "1";
}

export type AiSettingsGate = {
  flagEnabled: boolean;
  isSignedIn: boolean;
  isAdminMode: boolean;
  devPreview?: boolean;
};

export function shouldShowAiSettings({ flagEnabled, isSignedIn, isAdminMode, devPreview = false }: AiSettingsGate): boolean {
  return flagEnabled && (isSignedIn || (process.env.NODE_ENV !== "production" && devPreview)) && !isAdminMode;
}
