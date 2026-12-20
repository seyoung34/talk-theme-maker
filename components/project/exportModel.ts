import type { SlotCandidateSelections, SlotColors, SlotUploads } from "@/components/project/projectModel";
import type { SignupBonusDto } from "@/lib/billing/apiTypes";
import type { ExportQuota } from "@/lib/billing/credits";
import type { createThemeProjectAnalysis } from "@/lib/theme/project/diagnostics";
import type { ThemeAssetSlot, ThemeTemplate, ThemeTemplateId } from "@/lib/theme/templates";
import type { BubbleGeometry, Insets, Markers, StretchPoint } from "@/lib/theme/types";

export type ExportMode = "project" | "apk" | "apk-zip" | "theme-zip" | "ktheme";

export type ExportDownloadResult = {
  fileName: string;
  mode: ExportMode;
  platform: "android" | "ios";
  downloadSessionId?: string;
  exportJobId?: string;
};

export type AccountState = {
  user: { id: string; email?: string } | null;
  credits: number;
  exportQuota?: ExportQuota | null;
  isAdmin: boolean;
  signupBonus?: SignupBonusDto | null;
  error?: string;
};

export type ExportErrorResponse = {
  error?: string;
  reason?: string;
  refunded?: boolean;
  freeQuotaRestored?: boolean;
  /** 413(`export_payload_too_large`)일 때만 있다. 값은 외부 입력이므로 `isExportPayloadDetails`로 확인해 쓴다. */
  details?: unknown;
};

export type AndroidExportPayloadOptions = {
  analysis: ReturnType<typeof createThemeProjectAnalysis>;
  template: ThemeTemplate;
  templateId: ThemeTemplateId;
  exportName: string;
  mode: "project" | "apk" | "apk-zip";
  slots: ThemeAssetSlot[];
  uploads: SlotUploads;
  colors: SlotColors;
  selections: SlotCandidateSelections;
  bubbleGeometry: Partial<Record<string, BubbleGeometry>>;
  bubbleMarkers: Partial<Record<string, Markers>>;
  bubbleInsets: Partial<Record<string, Insets>>;
  bubbleStretch: Partial<Record<string, StretchPoint>>;
  bubbleFlipX: Partial<Record<string, boolean>>;
  /** export dialog에서 확인한 계정으로 catalog canary 범위를 판정한다. */
  catalogExportUserId?: string;
  systemTemplateBundleId?: string | null;
  systemTemplateVariantId?: string | null;
  /** "내 템플릿" 작업이 시작된 시스템 템플릿 bundle(집계용 출처). 직접 사용 bundle과 함께 보내지 않는다. */
  sourceSystemTemplateBundleId?: string | null;
};

export type IosExportPayloadOptions = Omit<AndroidExportPayloadOptions, "mode"> & {
  mode: "theme-zip" | "ktheme";
};

export type ExportPayloadOptions = Omit<AndroidExportPayloadOptions, "mode"> & {
  mode: ExportMode;
};
