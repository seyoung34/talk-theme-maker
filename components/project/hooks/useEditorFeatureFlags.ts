"use client";

import type { ActiveSystemTemplate } from "@/components/project/editorTypes";
import { isAiSettingsFlagEnabled, shouldShowAiSettings } from "@/components/project/aiSettingsGate";
import { useAdminSession } from "@/components/project/hooks/useAdminSession";
import { useSignedInSession } from "@/components/project/hooks/useSignedInSession";
import { isLocalReviewEnabled, shouldShowLocalReview } from "@/components/project/localReview";
import { isPlatformToggleFlagEnabled, shouldShowPlatformToggle } from "@/components/project/platformToggleGate";
import { isAdminRoleAuthorityEnabled, isRoleDraftReadEnabled, isSystemTemplateSwitchEnabled } from "@/lib/theme/role/persistence";

/**
 * 편집기의 기능 플래그와 세션 조건을 한곳에서 읽는다.
 *
 * 플랫폼 토글·기기 프레임은 기능 플래그 + 읽기 플래그 + 관리자 세션 + 일반 사용자 편집기에서만 보인다(`platformToggleGate.ts`).
 * 아니면 기존 화면 그대로다. 일반 사용자는 읽기 플래그를 따르고, 관리자(`/admin/edit`)는 role 통합 편집이
 * 기본 활성화된다(kill-switch=0일 때만 비활성).
 */
export function useEditorFeatureFlags({ isAdminMode, activeSystemTemplate }: { isAdminMode: boolean; activeSystemTemplate: ActiveSystemTemplate | null }) {
  const adminRoleAuthorityEnabled = isAdminMode && isAdminRoleAuthorityEnabled();
  const roleDraftEnabled = isRoleDraftReadEnabled() || adminRoleAuthorityEnabled;
  const systemAuthorityReady = (adminRoleAuthorityEnabled || (process.env.NEXT_PUBLIC_SYSTEM_ROLE_AUTHORITY_WRITE_ENABLED?.trim() === "1" && isSystemTemplateSwitchEnabled())) && Boolean(activeSystemTemplate?.roleMerge?.editorBaseline && activeSystemTemplate.bundleId && activeSystemTemplate.roleMerge.variantIds.android && activeSystemTemplate.roleMerge.variantIds.ios);
  const platformToggleFlags = (isPlatformToggleFlagEnabled() && roleDraftEnabled && (!isAdminMode || systemAuthorityReady)) || (adminRoleAuthorityEnabled && systemAuthorityReady);
  const aiSettingsFlags = isAiSettingsFlagEnabled() && !isAdminMode;
  const isAdminSession = useAdminSession(platformToggleFlags || aiSettingsFlags || isLocalReviewEnabled());
  const isSignedIn = useSignedInSession(aiSettingsFlags);
  return {
    adminRoleAuthorityEnabled,
    roleDraftEnabled,
    isSignedIn,
    showLocalReview: shouldShowLocalReview(isAdminSession),
    showPlatformToggle: (adminRoleAuthorityEnabled && systemAuthorityReady) || shouldShowPlatformToggle({ toggleFlag: isPlatformToggleFlagEnabled(), roleDraftRead: roleDraftEnabled, isAdminSession, isAdminMode, systemAuthorityReady }),
    showAiEntry: isAiSettingsFlagEnabled() && roleDraftEnabled && !isAdminMode,
    showAiSettings: shouldShowAiSettings({ flagEnabled: isAiSettingsFlagEnabled(), isSignedIn, isAdminMode, devPreview: process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_DEV_ADMIN_PREVIEW === "1" }),
  };
}
