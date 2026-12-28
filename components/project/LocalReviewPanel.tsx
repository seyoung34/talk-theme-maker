"use client";

import { AlertOctagon, AlertTriangle, Info } from "lucide-react";
import dynamic from "next/dynamic";
import type { ApplyResultFolderFn } from "@/components/project/DevResultFolderLoader";
import { LocalEngineReviewSection } from "@/components/project/LocalEngineReviewSection";
import type { LocalReviewReport, ReviewItem, ReviewSeverity } from "@/components/project/localReview";
import { sectionLabels, sectionOrder } from "@/components/project/projectModel";
import type { EngineApplySummary } from "@/lib/theme/engineResult/applyToEditor";
import type { ThemeSection } from "@/lib/theme/types";

// 운영 빌드에서는 조건이 상수로 접혀 로더 청크 자체가 만들어지지 않는다.
const DevResultFolderLoader = process.env.NODE_ENV === "production"
  ? null
  : dynamic(() => import("@/components/project/DevResultFolderLoader").then((module) => module.DevResultFolderLoader), { ssr: false });

export type LocalReviewPanelProps = {
  onApplyResultFolder?: ApplyResultFolderFn;
  report: LocalReviewReport;
  aiSummary?: EngineApplySummary | null;
  lastAiJobId?: string | null;
  previewSection: ThemeSection;
  onPreviewSection: (section: ThemeSection) => void;
  onGoToSlot: (slotId: string) => void;
};

const severityMeta: Record<ReviewSeverity, { label: string; badgeClass: string; Icon: typeof AlertTriangle }> = {
  blocker: {
    label: "차단",
    badgeClass: "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400",
    Icon: AlertOctagon,
  },
  warn: {
    label: "주의",
    badgeClass: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    Icon: AlertTriangle,
  },
  info: {
    label: "참고",
    badgeClass: "border-tt-line bg-tt-surface-faint text-tt-ink-soft",
    Icon: Info,
  },
};

function ReviewItemRow({ item, onGoToSlot }: { item: ReviewItem; onGoToSlot: (slotId: string) => void }) {
  const { label, badgeClass, Icon } = severityMeta[item.severity];
  const content = (
    <div className="flex w-full items-start gap-2.5 text-left">
      <span
        className={`mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-bold leading-none ${badgeClass}`}
      >
        <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold text-tt-ink">{item.title}</p>
        {item.detail ? <p className="mt-0.5 text-xs text-tt-ink-soft">{item.detail}</p> : null}
      </div>
    </div>
  );

  if (item.slotId) {
    const targetSlotId = item.slotId;
    return (
      <button
        type="button"
        onClick={() => onGoToSlot(targetSlotId)}
        className="tt-press flex w-full items-start rounded-xl border border-tt-line bg-tt-surface px-3 py-2.5 text-left transition hover:border-tt-line-strong hover:bg-tt-surface-faint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring"
      >
        {content}
      </button>
    );
  }

  return (
    <div className="flex w-full items-start rounded-xl border border-tt-line bg-tt-surface-faint px-3 py-2.5">
      {content}
    </div>
  );
}

export function LocalReviewPanel({
  report,
  aiSummary = null,
  lastAiJobId = null,
  previewSection,
  onPreviewSection,
  onGoToSlot,
  onApplyResultFolder,
}: LocalReviewPanelProps) {
  const totalIssues = report.counts.blocker + report.counts.warn + report.counts.info;
  const summaryText =
    totalIssues === 0
      ? "점검 항목 없음"
      : `차단 ${report.counts.blocker} · 주의 ${report.counts.warn} · 참고 ${report.counts.info}`;

  const activeGroups = report.groups.filter((group) => group.items.length > 0);

  return (
    <section
      role="region"
      aria-label="로컬 검토"
      className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto rounded-2xl border border-tt-line bg-tt-surface p-4 text-tt-ink"
    >
      {/* 헤더 및 요약 */}
      <header className="flex flex-col gap-2 border-b border-tt-line pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold tracking-[-0.01em] text-tt-ink">검토</h2>
            <span className="rounded border border-tt-line bg-tt-surface-faint px-1.5 py-0.5 text-[10px] font-bold leading-none text-tt-ink-soft">
              LOCAL
            </span>
          </div>
          <span className="rounded-full border border-tt-line bg-tt-surface-faint px-2.5 py-0.5 text-[11px] font-semibold text-tt-ink-soft">
            {report.platform === "android" ? "Android" : "iOS"}
          </span>
        </div>
        <p className="text-xs font-medium text-tt-ink-soft">{summaryText}</p>
      </header>

      {/* 화면 훑기 (프리뷰 전환 칩) */}
      <section aria-label="화면 훑기" className="grid gap-2">
        <h3 className="text-xs font-bold text-tt-ink-soft">화면 훑기</h3>
        <div className="flex flex-wrap gap-1.5">
          {sectionOrder.map((section) => {
            const pressed = previewSection === section;
            return (
              <button
                key={section}
                type="button"
                aria-pressed={pressed}
                onClick={() => onPreviewSection(section)}
                className={`tt-press rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring ${
                  pressed
                    ? "border-tt-line-strong bg-tt-surface-quiet text-tt-ink"
                    : "border-tt-line bg-tt-surface-faint text-tt-ink-soft hover:border-tt-line-strong hover:text-tt-ink"
                }`}
              >
                {sectionLabels[section]}
              </button>
            );
          })}
        </div>
      </section>

      {/* 섹션별 수정 현황 */}
      <section aria-label="섹션별 수정 현황" className="grid gap-2">
        <h3 className="text-xs font-bold text-tt-ink-soft">섹션별 수정 현황</h3>
        <div className="grid gap-2 rounded-xl border border-tt-line bg-tt-surface-faint p-3">
          {report.fill.map((row) => {
            const ratio = row.total > 0 ? Math.round((row.customized / row.total) * 100) : 0;
            return (
              <div key={row.section} className="grid grid-cols-[minmax(76px,auto)_1fr_auto] items-center gap-3 text-xs">
                <span className="font-semibold text-tt-ink">{sectionLabels[row.section]}</span>
                <div className="h-1.5 overflow-hidden rounded-full bg-tt-surface-quiet" aria-hidden="true">
                  <div
                    className="h-full rounded-full bg-tt-ink transition-[width]"
                    style={{ width: `${ratio}%` }}
                  />
                </div>
                <span className="tabular-nums text-tt-ink-soft">
                  {row.customized}/{row.total}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* 점검 목록 */}
      <section aria-label="점검 목록" className="grid gap-3">
        <h3 className="text-xs font-bold text-tt-ink-soft">점검 목록</h3>
        {activeGroups.length === 0 ? (
          <p className="rounded-xl border border-tt-line bg-tt-surface-faint px-3 py-3 text-xs text-tt-ink-soft">
            현재 발견된 점검 항목이 없습니다.
          </p>
        ) : (
          <div className="grid gap-3">
            {activeGroups.map((group) => (
              <div key={group.id} className="grid gap-1.5">
                <h4 className="text-[11px] font-bold text-tt-ink-soft">
                  {group.label} ({group.items.length})
                </h4>
                <div className="grid gap-1.5">
                  {group.items.map((item) => (
                    <ReviewItemRow key={item.id} item={item} onGoToSlot={onGoToSlot} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* AI 적용 리포트 요약 */}
      {aiSummary ? (
        <section aria-label="AI 적용 리포트" className="grid gap-2 border-t border-tt-line pt-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-tt-ink-soft">AI 적용 리포트</h3>
            <span className="truncate text-xs font-semibold text-tt-ink">{aiSummary.name}</span>
          </div>
          <div className="grid grid-cols-2 gap-2 rounded-xl border border-tt-line bg-tt-surface-faint p-3 text-xs sm:grid-cols-4">
            <div>
              <span className="text-tt-ink-soft">누락</span>
              <p className="mt-0.5 font-bold tabular-nums text-tt-ink">{aiSummary.report.missing.length}</p>
            </div>
            <div>
              <span className="text-tt-ink-soft">충돌</span>
              <p className="mt-0.5 font-bold tabular-nums text-tt-ink">{aiSummary.report.conflicts.length}</p>
            </div>
            <div>
              <span className="text-tt-ink-soft">리사이즈</span>
              <p className="mt-0.5 font-bold tabular-nums text-tt-ink">{aiSummary.report.needsResize.length}</p>
            </div>
            <div>
              <span className="text-tt-ink-soft">미매핑</span>
              <p className="mt-0.5 font-bold tabular-nums text-tt-ink">{aiSummary.unmapped.length}</p>
            </div>
          </div>
          {aiSummary.bubbleFallback ? (
            <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
              말풍선 합성 폴백이 활성 상태입니다. AI 사이드 패널에서 재시도할 수 있습니다.
            </p>
          ) : null}
        </section>
      ) : null}

      {DevResultFolderLoader && onApplyResultFolder ? <DevResultFolderLoader onApply={onApplyResultFolder} /> : null}

      {/* 로컬 엔진 검토 (읽기 전용) */}
      <LocalEngineReviewSection lastJobId={lastAiJobId} />
    </section>
  );
}
