import { shouldShowAiSettings } from "@/components/project/aiSettingsGate";

export type TemplateAiPromptGateInput = {
  flagEnabled: boolean;
  roleDraftRead: boolean;
  isAdminSession: boolean;
  devPreview: boolean;
  isDesktop: boolean;
};

/**
 * `/template` 상단 AI 프롬프트 바 노출 여부.
 * `/edit` AI 패널과 같은 권한·플래그 조건을 공유하며, 데스크톱 폭에서만 연다.
 */
export function shouldShowTemplateAiPrompt(input: TemplateAiPromptGateInput): boolean {
  return (
    shouldShowAiSettings({
      flagEnabled: input.flagEnabled,
      isAdminSession: input.isAdminSession,
      isAdminMode: false,
      devPreview: input.devPreview,
    }) &&
    input.roleDraftRead &&
    input.isDesktop
  );
}
