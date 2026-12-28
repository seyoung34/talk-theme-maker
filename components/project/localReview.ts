import { isSlotVisibleInSection, sectionOrder, type SlotCandidateSelections, type SlotColors, type SlotUploads } from "@/components/project/projectModel";
import type { SlotContrastWarning } from "@/components/project/slotContrast";
import type { EngineApplySummary } from "@/lib/theme/engineResult/applyToEditor";
import type { ThemeAssetSlot } from "@/lib/theme/templates";
import type { ThemePlatform, ThemeSection } from "@/lib/theme/types";

export function isLocalReviewEnabled(env: string | undefined = process.env.NODE_ENV): boolean {
  return env !== "production";
}

export function shouldShowLocalReview(isAdmin: boolean, env: string | undefined = process.env.NODE_ENV): boolean {
  return isAdmin && isLocalReviewEnabled(env);
}

export type ReviewSeverity = "blocker" | "warn" | "info";

export type ReviewItem = {
  id: string;
  severity: ReviewSeverity;
  title: string;
  detail?: string;
  slotId?: string;
  section?: ThemeSection;
};

export type ReviewGroup = {
  id: "contrast" | "fill" | "ai";
  label: string;
  items: ReviewItem[];
};

export type LocalReviewReport = {
  platform: ThemePlatform;
  counts: Record<ReviewSeverity, number>;
  fill: { section: ThemeSection; total: number; customized: number }[];
  groups: ReviewGroup[];
};

export type LocalReviewInput = {
  platform: ThemePlatform;
  slots: ThemeAssetSlot[];
  uploads: SlotUploads;
  colors: SlotColors;
  selections: SlotCandidateSelections;
  contrastWarnings: Record<string, SlotContrastWarning>;
  aiSummary: EngineApplySummary | null;
};

const severityOrder: Record<ReviewSeverity, number> = {
  blocker: 0,
  warn: 1,
  info: 2,
};

function sortBySeverity(items: ReviewItem[]): ReviewItem[] {
  return [...items].sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);
}

function isSlotCustomized(
  slotId: string,
  uploads: SlotUploads,
  colors: SlotColors,
  selections: SlotCandidateSelections,
): boolean {
  return Boolean((uploads[slotId] && uploads[slotId].length > 0) || colors[slotId] || selections[slotId]);
}

export function buildLocalReviewReport(input: LocalReviewInput): LocalReviewReport {
  const slotById = new Map(input.slots.map((slot) => [slot.id, slot]));

  const contrastItems: ReviewItem[] = sortBySeverity(
    Object.entries(input.contrastWarnings).map(([slotId, warning]) => {
      const slot = slotById.get(slotId);
      return {
        id: `contrast-${slotId}`,
        severity: warning.severity ?? "warn",
        title: `대비 낮음 · ${slot?.label ?? slotId}`,
        detail: `${warning.backgroundLabel}과 ${warning.ratio.toFixed(1)}:1 (최소 ${warning.minimumRatio}:1)`,
        slotId,
        section: slot?.section,
      };
    }),
  );

  const fill = sectionOrder.map((section) => {
    const sectionSlots = input.slots.filter((slot) => isSlotVisibleInSection(slot, section));
    const customized = sectionSlots.filter((slot) =>
      isSlotCustomized(slot.id, input.uploads, input.colors, input.selections),
    ).length;
    return {
      section,
      total: sectionSlots.length,
      customized,
    };
  });

  const fillItems: ReviewItem[] = [];

  const aiItemsRaw: ReviewItem[] = [];
  if (input.aiSummary) {
    const { report, unmapped, bubbleFallback } = input.aiSummary;

    if (bubbleFallback) {
      aiItemsRaw.push({
        id: "ai-bubble-fallback",
        severity: "blocker",
        title: "말풍선 합성 실패",
        detail: bubbleFallback.issues.length > 0 ? bubbleFallback.issues.join(", ") : "AI 사이드 패널에서 다시 시도하세요.",
      });
    }

    report.missing.forEach((entry, index) => {
      const matchedSlot = slotById.get(entry.slotId);
      aiItemsRaw.push({
        id: `ai-missing-${entry.platform}-${entry.slotId}-${index}`,
        severity: "warn",
        title: `누락 슬롯 · ${entry.slotId}`,
        detail: `${entry.platform} · ${entry.role} (${entry.reason})`,
        slotId: matchedSlot ? matchedSlot.id : undefined,
        section: matchedSlot?.section,
      });
    });

    unmapped.forEach((entry, index) => {
      aiItemsRaw.push({
        id: `ai-unmapped-${entry.bucket}-${entry.slotId}-${index}`,
        severity: "warn",
        title: `미매핑 슬롯 · ${entry.slotId}`,
        detail: entry.bucket,
      });
    });

    report.conflicts.forEach((entry, index) => {
      aiItemsRaw.push({
        id: `ai-conflict-${entry.role}-${index}`,
        severity: "info",
        title: `플랫폼 충돌 · ${entry.role}`,
        detail: `${entry.active.platform}(${entry.active.assetPath}) 적용 · ${entry.other.platform}(${entry.other.assetPath}) 제외`,
      });
    });

    report.needsResize.forEach((entry, index) => {
      aiItemsRaw.push({
        id: `ai-resize-${entry.role}-${index}`,
        severity: "info",
        title: `크기 조정 필요 · ${entry.role}`,
        detail: `${entry.canonical.width}×${entry.canonical.height} → ${entry.target.platform} ${entry.target.width}×${entry.target.height}`,
      });
    });
  }

  const aiItems = sortBySeverity(aiItemsRaw);

  const groups: ReviewGroup[] = [
    { id: "contrast", label: "대비", items: contrastItems },
    { id: "fill", label: "채움", items: fillItems },
    { id: "ai", label: "AI 적용", items: aiItems },
  ];

  const counts: Record<ReviewSeverity, number> = {
    blocker: 0,
    warn: 0,
    info: 0,
  };
  for (const group of groups) {
    for (const item of group.items) {
      counts[item.severity] += 1;
    }
  }

  return {
    platform: input.platform,
    counts,
    fill,
    groups,
  };
}
