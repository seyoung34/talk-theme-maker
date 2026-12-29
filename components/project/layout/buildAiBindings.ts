import type { ReactNode } from "react";
import type { LocalVariantsControl } from "@/components/project/hooks/useLocalVariants";
import type { useAiEditorBridge } from "@/components/project/hooks/useAiEditorBridge";
import type { useAiResultApply } from "@/components/project/hooks/useAiResultApply";
import type { EditorAiBindings } from "@/components/project/layout/editorLayoutTypes";
import type { ThemeAssetSlot, ThemeTemplateId } from "@/lib/theme/templates";
import type { RoleDraft } from "@/lib/theme/role/projection";
import type { BubbleBodyRole } from "@/lib/theme/engineResult/compose/bodyStyle";
import type { ThemePlatform } from "@/lib/theme/types";

type Context = {
  bridge: ReturnType<typeof useAiEditorBridge>;
  aiResultApply: ReturnType<typeof useAiResultApply>;
  roleDraft: RoleDraft | undefined;
  /** AI 패널은 사용자가 고른 슬롯만 문맥으로 받는다. */
  selectedSlot: ThemeAssetSlot | undefined;
  platform: ThemePlatform;
  templateId: ThemeTemplateId;
  flags: Pick<EditorAiBindings, "showAiEntry" | "showAiSettings" | "roleDraftEnabled" | "isSignedIn">;
  loginRequired: ReactNode;
  openSettings: () => void;
  onBubbleEdit?: (role?: BubbleBodyRole) => void;
  localVariants?: LocalVariantsControl;
};

/** AI 패널(데스크톱 drawer·모바일 시트)이 함께 읽는 값. 상태는 `useAiEditorBridge`·`useAiResultApply`가 가진다. */
export function buildAiBindings({ bridge, aiResultApply, roleDraft, selectedSlot, platform, templateId, flags, loginRequired, openSettings, onBubbleEdit, localVariants }: Context): EditorAiBindings {
  return {
    ...flags,
    aiJob: bridge.aiJob,
    readyResultKey: bridge.readyResultKey,
    lastAiJobId: bridge.lastAiJobId,
    aiSummary: aiResultApply.lastSummary,
    sidePanelProps: {
      onBubbleEdit,
      localVariants,
      analyticsVisible: bridge.aiPanelVisible,
      canResetAiRole: aiResultApply.canResetAiRole,
      onResetAiRole: aiResultApply.resetAiRole,
      initialQuality: bridge.initialAiQuality,
      aiProject: bridge.aiProject,
      currentRoleDraft: roleDraft,
      selectedSlot,
      platform,
      templateId,
      onPreviewRevision: bridge.setAiPreview,
      onApplyEngineRevision: aiResultApply.applyEngineRevision,
      onSelectBackground: aiResultApply.selectBackground,
      aiJob: bridge.aiJob,
      applying: aiResultApply.applying,
      bubbleFallback: aiResultApply.bubbleFallback,
      lastSummary: aiResultApply.lastSummary,
      onApplyEngineResult: aiResultApply.applyEngineResult,
      onRetryBubbleCompose: aiResultApply.retryBubbleCompose,
    },
    loginRequired,
    clearPreview: () => bridge.setAiPreview(null),
    openSettings,
  };
}
