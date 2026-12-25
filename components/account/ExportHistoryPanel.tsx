"use client";

import { useState, type ReactNode } from "react";
import { Download, RefreshCw } from "lucide-react";
import AccountCarousel from "@/components/account/AccountCarousel";
import { useAppChannel } from "@/components/runtime/AppChannelProvider";
import type { AccountExportDto, ExportDownloadLinkResponse } from "@/lib/billing/apiTypes";
import { creditLedgerPageSize } from "@/lib/billing/creditLedger";
import { isAndroidPlayRuntime } from "@/lib/runtime/nativeBridge";
import { readJsonResponse } from "@/lib/shared/api/http";
import { chunkIntoPages } from "@/lib/shared/paging";
import { getExportDownloadState } from "@/lib/theme/android/outputRetention";

/**
 * 최근 테마 파일.
 *
 * 크레딧 내역과 같은 캐러셀·같은 장 크기를 쓴다. 두 목록이 나란히 놓이는 화면이라 넘기는
 * 방식이 다르면 같은 페이지에서 두 가지를 배워야 한다.
 */
export function ExportHistoryPanel({
  exports,
  isLoading,
  highlightedExportId,
  onRefreshed,
  readOnly = false,
}: {
  exports: readonly AccountExportDto[];
  isLoading: boolean;
  highlightedExportId?: string | null;
  onRefreshed?: () => void;
  /** 앱용. 저장한 테마의 이름·상태·날짜만 보여 주고 파일 이름과 받기 버튼은 두지 않는다. */
  readOnly?: boolean;
}) {
  if (isLoading) return <ListSkeleton rows={2} />;
  if (exports.length === 0) return <EmptyPanel>{readOnly ? "아직 저장한 테마가 없어요" : "아직 받은 파일이 없어요"}</EmptyPanel>;

  const pages = chunkIntoPages(exports, creditLedgerPageSize).map((page, index) => (
    <div key={index} className="divide-y divide-tt-line border-t border-tt-line">
      {page.map((item) => readOnly ? (
        <SavedThemeRow key={item.id} item={item} highlighted={Boolean(highlightedExportId && item.id === highlightedExportId)} />
      ) : (
        <ExportRow
          key={item.id}
          item={item}
          highlighted={Boolean(highlightedExportId && item.id === highlightedExportId)}
          onRefreshed={() => onRefreshed?.()}
        />
      ))}
    </div>
  ));

  return <AccountCarousel pages={pages} label={readOnly ? "저장한 테마" : "최근 테마 파일"} />;
}

function SavedThemeRow({ item, highlighted }: { item: AccountExportDto; highlighted: boolean }) {
  return (
    <div id={`export-row-${item.id}`} data-highlighted={highlighted ? "true" : undefined} className={`flex items-center justify-between gap-3 py-3.5 ${highlighted ? "bg-tt-surface-faint ring-1 ring-inset ring-tt-ink" : ""}`}>
      <div className="min-w-0">
        <strong className="tt-wrap block text-sm font-semibold">{item.export_name || "이름 없는 테마"}</strong>
        <p className="mt-1 tt-caption text-tt-ink-muted">{getPlatformLabel(item.platform)} · <time dateTime={item.created_at}>{new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(item.created_at))}</time></p>
      </div>
      <span className="shrink-0"><StatusBadge status={item.status} label={getSavedThemeStatusLabel(item)} /></span>
    </div>
  );
}

function getSavedThemeStatusLabel(item: AccountExportDto) {
  if (item.status === "pending") return "저장 중";
  if (item.status === "failed") return "저장 실패";
  const state = getExportDownloadState({ platform: item.platform, backend: item.export_backend, status: item.status, completedAt: item.completed_at, createdAt: item.created_at });
  // 파일이 이미 지워진 기록을 저장된 것처럼 보이게 하지 않는다.
  return state === "available" ? "저장 완료" : state === "expired" ? "보관 기간 지남" : "기록만 있음";
}

function ExportRow({ item, highlighted, onRefreshed }: { item: AccountExportDto; highlighted?: boolean; onRefreshed: () => void }) {
  const creditLabel = item.status === "failed" ? "차감 없음" : item.credit_cost === 0 ? "무료" : `크레딧 ${item.credit_cost}개`;
  const title = item.export_name || item.file_name || "이름 없는 테마";
  const identifier = item.application_id ?? item.theme_identifier;
  return <div id={`export-row-${item.id}`} data-highlighted={highlighted ? "true" : undefined} className={`grid gap-2 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center ${highlighted ? "bg-[var(--tt-surface-faint)] ring-1 ring-inset ring-[var(--tt-ink)]" : "bg-[var(--tt-surface)]"}`}><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><StatusBadge status={item.status} /><strong className="tt-wrap text-sm font-semibold">{item.export_number ? `#${item.export_number} · ` : ""}{title}</strong>{item.status === "pending" && item.stage ? <span className="rounded-full bg-[var(--tt-surface-quiet)] px-2 py-1 tt-caption font-bold text-[var(--tt-link)]">{getExportStageLabel(item.stage, item.platform)}</span> : null}</div><p className="mt-1 truncate tt-caption font-semibold text-[var(--color-on-surface-variant)]">{getPlatformLabel(item.platform)} · {getExportModeLabel(item.export_mode)}{item.file_name ? ` · ${item.file_name}` : ""}</p>{identifier ? <p className="mt-1 truncate font-mono tt-caption text-[var(--color-outline)]" title={identifier}>{identifier}</p> : null}<ExportRowAction item={item} onRefreshed={onRefreshed} /></div><div className="flex items-center justify-between gap-4 tt-caption font-bold text-[var(--color-on-surface-variant)] sm:block sm:text-right"><span className="sm:block">{creditLabel}</span>{item.duration_ms != null ? <span className="sm:mt-1 sm:block">{formatDuration(item.duration_ms)}</span> : null}<time className="sm:mt-1 sm:block" dateTime={item.created_at}>{new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(item.created_at))}</time></div></div>;
}

/**
 * 내보내기 결과를 다시 받거나, 멈춘 것처럼 보이는 작업의 상태를 확인한다.
 *
 * 비동기 빌드는 최대 12분 폴링인데 그동안 탭이 닫히면 크레딧만 차감된 채 결과를 받을 방법이 없었다.
 * 결과 파일은 보관 기간 동안 남아 있으므로 여기서 서명 URL을 새로 발급받는다.
 */
function ExportRowAction({ item, onRefreshed }: { item: AccountExportDto; onRefreshed: () => void }) {
  const { channel } = useAppChannel();
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const downloadState = getExportDownloadState({
    platform: item.platform,
    backend: item.export_backend,
    status: item.status,
    completedAt: item.completed_at,
    createdAt: item.created_at,
  });

  const download = async () => {
    if (isAndroidPlayRuntime(channel)) return;
    if (isWorking) return;
    setIsWorking(true);
    setError(null);
    try {
      const response = await fetch(`/api/export/${getExportApiPlatform(item.platform)}/download?jobId=${encodeURIComponent(item.id)}`, { cache: "no-store" });
      const payload = await readJsonResponse<ExportDownloadLinkResponse>(response);
      if (!response.ok || !payload.downloadUrl) {
        setError(payload.error ?? "다운로드 링크를 발급하지 못했습니다.");
        // 만료처럼 상태가 실제로 바뀐 경우 목록을 새로 읽어 표시를 맞춘다.
        if (payload.reason === "expired") onRefreshed();
        return;
      }
      if (isAndroidPlayRuntime(channel)) return;
      window.location.href = payload.downloadUrl;
    } catch {
      setError("네트워크 상태를 확인한 뒤 다시 시도해 주세요.");
    } finally {
      setIsWorking(false);
    }
  };

  const refreshStatus = async () => {
    if (isWorking) return;
    setIsWorking(true);
    setError(null);
    try {
      // status 엔드포인트는 조회하면서 멈춘 작업을 정산한다. 오래 진행 중인 작업의 크레딧이 여기서 반환된다.
      const response = await fetch(`/api/export/${getExportApiPlatform(item.platform)}/status?jobId=${encodeURIComponent(item.id)}`, { cache: "no-store" });
      if (!response.ok) {
        setError("상태를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.");
        return;
      }
      onRefreshed();
    } catch {
      setError("네트워크 상태를 확인한 뒤 다시 시도해 주세요.");
    } finally {
      setIsWorking(false);
    }
  };

  if (item.status === "pending" && (item.platform === "android" || item.platform === "ios")) {
    return (
      <div className="mt-2">
        <button type="button" className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--tt-line)] bg-[var(--tt-surface)] px-3 tt-caption font-semibold text-[var(--tt-link)] transition hover:bg-[var(--tt-surface-faint)] disabled:opacity-55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]" onClick={() => void refreshStatus()} disabled={isWorking}>
          <RefreshCw size={14} className={isWorking ? "animate-spin" : undefined} aria-hidden="true" />
          {isWorking ? "확인 중" : "상태 확인"}
        </button>
        {error ? <p className="mt-1.5 tt-caption font-bold text-[var(--color-error)]" role="alert">{error}</p> : null}
      </div>
    );
  }

  if (downloadState === "available") {
    return (
      <div className="mt-2">
        <button type="button" className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--tt-link)] px-3.5 tt-caption font-semibold text-[var(--tt-on-ink)] transition hover:bg-[var(--tt-ink-soft)] disabled:opacity-55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]" onClick={() => void download()} disabled={isWorking}>
          <Download size={14} aria-hidden="true" />
          {isWorking ? "준비 중" : "다시 받기"}
        </button>
        {error ? <p className="mt-1.5 tt-caption font-bold text-[var(--color-error)]" role="alert">{error}</p> : null}
      </div>
    );
  }

  if (downloadState === "expired") {
    return <p className="mt-2 tt-caption font-bold text-[var(--color-outline)]">보관 기간이 지나 결과 파일이 삭제됐습니다. 편집 화면에서 다시 내보내 주세요.</p>;
  }

  if (downloadState === "unsupported") {
    return <p className="mt-2 tt-caption font-bold text-[var(--color-outline)]">iOS 결과 파일은 서버에 보관하지 않습니다. 내려받은 파일을 기기에 보관해 주세요.</p>;
  }

  return null;
}

/** 두 목록이 같은 빈 상태·로딩 모양을 쓰도록 모아 둔다. */
export function EmptyPanel({ children }: { children: ReactNode }) {
  return <div className="px-4 py-5 text-center text-sm font-medium text-[var(--color-on-surface-variant)] sm:py-8">{children}</div>;
}

export function ListSkeleton({ rows }: { rows: number }) {
  return (
    <div className="grid gap-2" aria-busy="true">
      {Array.from({ length: rows }).map((_, index) => <span key={index} className="h-12 animate-pulse rounded-2xl bg-[var(--tt-surface-faint)]" />)}
    </div>
  );
}

function StatusBadge({ status, label = getExportStatusLabel(status) }: { status: string; label?: string }) {
  const className = status === "succeeded" ? "bg-[#e4f6ee] text-[#155d45]" : status === "failed" ? "bg-[var(--color-error-container)] text-[var(--color-on-error-container)]" : "bg-[var(--tt-surface-quiet)] text-[var(--tt-ink-soft)]";
  return <span className={`rounded-full px-2 py-1 tt-caption font-semibold ${className}`}>{label}</span>;
}

function getPlatformLabel(platform: string) { return platform === "android" ? "Android" : platform === "ios" ? "iOS" : platform; }
function getExportApiPlatform(platform: string) { return platform === "ios" ? "ios" : "android"; }
function getExportModeLabel(mode: string) { return ({ project: "프로젝트", apk: "APK", "apk-zip": "APK ZIP", "theme-zip": "테마 ZIP", ktheme: "KTheme" } as Record<string, string>)[mode] ?? mode; }
function getExportStatusLabel(status: string) { return ({ pending: "처리 중", succeeded: "완료", failed: "실패" } as Record<string, string>)[status] ?? status; }
function getExportStageLabel(stage: string, platform: string) {
  if (stage === "building") return platform === "ios" ? "iOS 파일 생성" : "APK 빌드";
  if (stage === "packaging") return platform === "ios" ? "KTheme 압축" : "APK 압축";
  return ({ queued: "대기 중", preparing: "리소스 준비", finalizing: "결과 정리" } as Record<string, string>)[stage] ?? stage;
}
function formatDuration(durationMs: number) { return durationMs >= 60_000 ? `${Math.floor(durationMs / 60_000)}분 ${Math.round((durationMs % 60_000) / 1000)}초` : `${Math.max(1, Math.round(durationMs / 1000))}초`; }
