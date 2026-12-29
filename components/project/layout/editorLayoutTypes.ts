import type { ComponentProps, ReactNode } from "react";
import type { HistoryControl } from "@/components/project/HistoryButtons";
import type { AutosaveStatus } from "@/components/project/autosaveStatus";
import type { AiSidePanel } from "@/components/project/AiSidePanel";
import type { useAiJob } from "@/components/project/hooks/useAiJob";
import type { LocalReviewReport } from "@/components/project/localReview";
import type { SlotCandidateSelections, SlotColors, SlotUploads } from "@/components/project/projectModel";
import type { SlotContrastWarning } from "@/components/project/slotContrast";
import type { AdminAssetCandidate } from "@/lib/theme/adminAssets";
import type { ThemeAssetSlot, ThemeTemplate, ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";

/** 데스크톱·모바일 레이아웃이 함께 읽는 값 묶음. 상태는 `ProjectImporterClient`가 가진다. */

export type EditorHeaderBindings = {
  isAdminMode: boolean;
  platform: ThemePlatform;
  displayTemplateName: string;
  renameProject: (name: string) => void;
  showPlatformToggle: boolean;
  platformToggle: (size: "default" | "touch") => ReactNode;
  autosaveStatus: AutosaveStatus;
  autosaveSavedAt: number | null;
  isSavingSystemTemplate: boolean;
  isSavingTemplate: boolean;
  isPreparingExport: boolean;
  isExporting: boolean;
  requestExit: () => void;
  openSystemSaveDialog: () => void;
  openSaveDialog: () => void;
  requestExport: () => void;
  history: HistoryControl;
};

export type EditorAiBindings = {
  aiJob: ReturnType<typeof useAiJob>;
  readyResultKey: string | undefined;
  lastAiJobId: string | null;
  aiSummary: ComponentProps<typeof AiSidePanel>["lastSummary"];
  showAiEntry: boolean;
  showAiSettings: boolean;
  roleDraftEnabled: boolean;
  isSignedIn: boolean;
  sidePanelProps: ComponentProps<typeof AiSidePanel>;
  loginRequired: ReactNode;
  /** 비교 프리뷰를 닫는다(직접 편집으로 돌아갈 때). */
  clearPreview: () => void;
  openSettings: () => void;
};

export type EditorListBindings = {
  slots: ThemeAssetSlot[];
  authoringSlots: ThemeAssetSlot[];
  uploads: SlotUploads;
  colors: SlotColors;
  candidateSelections: SlotCandidateSelections;
  templateId: ThemeTemplateId;
  activeTemplate: ThemeTemplate;
  contrastWarnings: Record<string, SlotContrastWarning>;
  adminAssetsWithPreview: AdminAssetCandidate[];
};

export type EditorReviewBindings = {
  showLocalReview: boolean;
  localReviewReport: LocalReviewReport | null;
};
