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
      <ExportRowSummary item={item} title={item.export_name || "이름 없는 테마"} />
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

/** 웹용 한 줄. 왼쪽은 이름·플랫폼·날짜, 오른쪽은 지금 할 수 있는 일 하나만 둔다. */
function ExportRow({ item, highlighted, onRefreshed }: { item: AccountExportDto; highlighted?: boolean; onRefreshed: () => void }) {
  return (
    <div id={`export-row-${item.id}`} data-highlighted={highlighted ? "true" : undefined} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 py-3.5 ${highlighted ? "bg-tt-surface-faint ring-1 ring-inset ring-tt-ink" : ""}`}>
      <ExportRowSummary item={item} title={item.export_name || item.file_name || "이름 없는 테마"} />
      <ExportRowAction item={item} onRefreshed={onRefreshed} />
    </div>
  );
}

function ExportRowSummary({ item, title }: { item: AccountExportDto; title: string }) {
  return (
    <div className="min-w-0">
      <strong className="tt-wrap block text-sm font-semibold">{title}</strong>
      <p className="mt-1 tt-caption text-tt-ink-muted">{getPlatformLabel(item.platform)} · <time dateTime={item.created_at}>{new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(item.created_at))}</time></p>
    </div>
  );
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

  // 오류 문구는 버튼 옆이 아니라 행 아래 전체 폭을 쓴다. 좁은 화면에서 이름을 밀어내지 않기 위해서다.
  const errorMessage = error ? <p className="col-span-2 mt-1.5 tt-caption font-semibold text-[var(--color-error)]" role="alert">{error}</p> : null;

  if (item.status === "pending") {
    if (item.platform !== "android" && item.platform !== "ios") return <ExportRowNote>만드는 중</ExportRowNote>;
    return (
      <>
        <div className="flex flex-wrap items-center justify-end gap-x-2.5">
          <span className="tt-caption text-tt-ink-muted">만드는 중</span>
          <button type="button" className="inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--tt-line)] bg-[var(--tt-surface)] px-3 tt-caption font-semibold text-[var(--tt-link)] transition hover:bg-[var(--tt-surface-faint)] disabled:opacity-55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]" onClick={() => void refreshStatus()} disabled={isWorking}>
            <RefreshCw size={14} className={isWorking ? "animate-spin" : undefined} aria-hidden="true" />
            {isWorking ? "확인 중" : "상태 확인"}
          </button>
        </div>
        {errorMessage}
      </>
    );
  }

  if (downloadState === "available") {
    return (
      <>
        <button type="button" className="inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--tt-link)] px-3.5 tt-caption font-semibold text-[var(--tt-on-ink)] transition hover:bg-[var(--tt-ink-soft)] disabled:opacity-55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]" onClick={() => void download()} disabled={isWorking}>
          <Download size={14} aria-hidden="true" />
          {isWorking ? "준비 중" : "다시 받기"}
        </button>
        {errorMessage}
      </>
    );
  }

  if (item.status === "failed") return <ExportRowNote>실패 · 차감 없음</ExportRowNote>;
  if (downloadState === "expired") return <ExportRowNote>보관 기간 지남</ExportRowNote>;
  if (downloadState === "unsupported") return <ExportRowNote>서버 보관 안 함</ExportRowNote>;
  return null;
}

/** 할 수 있는 일이 없는 행의 오른쪽 자리에 이유만 짧게 적는다. */
function ExportRowNote({ children }: { children: ReactNode }) {
  return <span className="whitespace-nowrap tt-caption text-tt-ink-muted">{children}</span>;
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

function StatusBadge({ status, label }: { status: string; label: string }) {
  const className = status === "succeeded" ? "bg-[#e4f6ee] text-[#155d45]" : status === "failed" ? "bg-[var(--color-error-container)] text-[var(--color-on-error-container)]" : "bg-[var(--tt-surface-quiet)] text-[var(--tt-ink-soft)]";
  return <span className={`rounded-full px-2 py-1 tt-caption font-semibold ${className}`}>{label}</span>;
}

function getPlatformLabel(platform: string) { return platform === "android" ? "Android" : platform === "ios" ? "iOS" : platform; }
function getExportApiPlatform(platform: string) { return platform === "ios" ? "ios" : "android"; }
