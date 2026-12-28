"use client";
import { useAppChannel } from "@/components/runtime/AppChannelProvider";
import { appSaveNotice, appSaveProgressSteps, appSaveWaitNotice } from "@/lib/runtime/appChannel";

import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { useEditorDialogFocus } from "./useEditorDialogFocus";
import { PolicyLink } from "@/components/policy/PolicyLink";
import { getPersistenceNotice } from "@/lib/theme/project/persistenceNotice";
import { Check, CloudUpload, Download, LoaderCircle, X } from "lucide-react";
import { getExportNotice, getExportProgressSteps, getExportWaitNotice } from "@/components/project/exportClient";
import { ExportInstallGuide } from "@/components/project/dialogs/ExportInstallGuide";
import { focusRing, primaryButton, secondaryButton, textLink } from "@/components/project/dialogs/exportDialogStyles";
import type { AccountState, ExportDownloadResult, ExportMode } from "@/components/project/exportModel";
import type { ThemePlatform } from "@/lib/theme/types";

const savedThemesPath = "/template?tab=personal";

export function ExportDialog({ open = true, onGiftSwitch,
  isExporting, isExportQueued, isPreparingExport, preparationError, downloadResult, platform, exportMode, exportName, progressStep,
  elapsedSeconds, accountState, isAccountLoading, onClose, onModeChange, onNameChange,
  onLogin, onBuyCredits, onRetryPreparation, onSubmit,
}: {
  open?: boolean;
  onGiftSwitch?: () => void;
  isExporting: boolean; isExportQueued: boolean; isPreparingExport: boolean; preparationError: string | null; downloadResult: ExportDownloadResult | null; platform: ThemePlatform; exportMode: ExportMode;
  exportName: string; progressStep: number; elapsedSeconds: number; accountState: AccountState | null;
  isAccountLoading: boolean; onClose: () => void; onModeChange: (mode: ExportMode) => void; onNameChange: (value: string) => void;
  onLogin: () => void; onBuyCredits: () => void; onRetryPreparation: () => void; onSubmit: () => void;
}) {
  const { channel, isAndroidPlayApp } = useAppChannel();

  const dialogFocus = useEditorDialogFocus();
  const steps = isAndroidPlayApp ? appSaveProgressSteps : getExportProgressSteps(exportMode);
  const exportNameError = platform === "ios" && (exportName.trim().length === 0 || exportName.trim().length > 80) ? "테마 이름은 1~80자로 입력해 주세요." : null;
  const canSubmit = exportName.trim().length > 0 && !exportNameError;
  const isLoggedIn = Boolean(accountState?.user);
  const credits = accountState?.credits ?? 0;
  const hasCredits = credits >= 1;
  const quota = accountState?.exportQuota;
  const hasFree = (quota?.remaining ?? 0) > 0;
  const blocked = Boolean(quota && !hasFree && quota.overflowMode === "block");
  const needsCredits = !hasFree && !blocked && !hasCredits;
  const ctaLabel = !isLoggedIn ? (isAndroidPlayApp ? "로그인·가입 후 저장" : "로그인·가입 후 받기") : needsCredits ? (isAndroidPlayApp ? "크레딧이 부족해요" : "크레딧 충전") : isAndroidPlayApp ? "테마 저장" : "테마 파일 받기";
  const canCloseWhileExporting = !isExporting || isExportQueued;
  const waitNotice = isAndroidPlayApp ? appSaveWaitNotice : getExportWaitNotice(exportMode);
  const dialogTitle = isAndroidPlayApp ? (downloadResult ? "테마가 저장되었어요" : "내 계정에 테마 저장") : isPreparingExport
    ? "다운로드"
    : downloadResult
      ? "다운로드가 완료됐어요"
      : isExportQueued
        ? "다운로드 작업이 접수됐어요"
        : platform === "android" ? "Android 테마 파일 받기" : "iPhone 테마 파일 받기";
  // 진행 상태는 본문에서 한 번만 말한다.
  const dialogDescription = isAndroidPlayApp ? (downloadResult ? null : "완성된 테마를 내 계정에 저장합니다.") : downloadResult ? "아래 순서대로 휴대폰 카카오톡에 적용해 주세요." : null;

  return (
    <Dialog.Root open={open} onOpenChange={(open) => { if (!open && canCloseWhileExporting) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="radix-dialog-overlay fixed inset-0 z-[100] bg-[var(--tt-scrim)]" />
        <Dialog.Content {...(dialogDescription ? {} : { "aria-describedby": undefined })} className={`radix-dialog-content fixed left-1/2 top-1/2 z-[101] grid max-h-[calc(var(--tt-dvh)-24px)] w-[calc(100%-32px)] max-w-[420px] -translate-x-1/2 -translate-y-1/2 grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden rounded-[var(--radius-modal)] border border-[var(--tt-line)] bg-[var(--tt-surface)] shadow-tt-dialog focus:outline-none ${downloadResult ? "max-sm:bottom-0 max-sm:top-auto max-sm:max-h-[calc(var(--tt-dvh)*0.9)] max-sm:pb-[env(safe-area-inset-bottom)] max-sm:w-full max-sm:max-w-none max-sm:translate-y-0 max-sm:rounded-b-none max-sm:rounded-t-[18px] max-sm:border-b-0" : ""}`} {...dialogFocus} onEscapeKeyDown={(event) => { if (isExporting && !isExportQueued) event.preventDefault(); }} onPointerDownOutside={(event) => { if (isExporting && !isExportQueued) event.preventDefault(); }}>
          <div className="flex items-center justify-between gap-4 border-b border-tt-line py-3 pl-5 pr-3 sm:pl-6 sm:pr-4">
            <div className="grid gap-0.5"><Dialog.Title className="text-xl font-bold leading-7 text-[var(--tt-ink)]">{dialogTitle}</Dialog.Title>{dialogDescription ? <Dialog.Description className="text-sm text-[var(--tt-ink-muted)]">{dialogDescription}</Dialog.Description> : null}</div>
            <Dialog.Close asChild><button type="button" className={`grid size-11 shrink-0 place-items-center rounded-[8px] text-[var(--tt-ink-muted)] transition hover:bg-[var(--tt-surface-quiet)] disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`} disabled={!canCloseWhileExporting} aria-label={isAndroidPlayApp ? "저장 창 닫기" : "다운로드 창 닫기"}><X size={18} /></button></Dialog.Close>
          </div>
          <div className="overflow-y-auto overscroll-contain px-5 py-5 sm:px-6 [scrollbar-color:var(--tt-line-strong)_transparent] [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[var(--tt-line-strong)]">
            {isExporting ? (
              <div className="grid min-h-56 place-content-center gap-5 py-4 text-center" role="status" aria-live="polite">
                <span className="mx-auto text-tt-ink">{isAndroidPlayApp ? <CloudUpload className="animate-pulse" size={28} strokeWidth={1.5} aria-hidden="true" /> : <Download className="animate-pulse" size={28} strokeWidth={1.5} aria-hidden="true" />}</span>
                <div>
                  <p className="text-base font-bold text-[var(--tt-ink)]">{isAndroidPlayApp ? appSaveNotice : isExportQueued ? "파일을 만들고 있어요" : getExportNotice(exportMode)}</p>
                  <p className="mt-2 text-sm font-medium text-[var(--tt-ink-muted)]">{steps[Math.min(progressStep, steps.length - 1)]} · {formatElapsedTime(elapsedSeconds)}</p>
                </div>
                <div className="mx-auto h-0.5 w-56 max-w-full overflow-hidden bg-[var(--tt-line)]"><div className="h-full w-2/3 animate-pulse bg-[var(--tt-link)]" /></div>
                {isExportQueued
                  ? <p className="text-sm leading-6 text-[var(--tt-ink-muted)]">닫아도 계속 만들어요 · <Link href={isAndroidPlayApp ? savedThemesPath : "/account"} className={textLink}>{isAndroidPlayApp ? "내 템플릿에서 확인" : "마이페이지에서 확인"}</Link></p>
                  : <p className="text-sm leading-6 text-[var(--tt-ink-muted)]">{waitNotice ? <>{waitNotice}<br />접수될 때까지 이 창을 열어 두세요.</> : "다운로드가 끝날 때까지 이 창을 열어 두세요."}</p>}
              </div>
            ) : downloadResult && isAndroidPlayApp ? <div className="grid justify-items-center gap-3 py-6 text-center" role="status">
              <Check size={28} strokeWidth={1.5} className="text-tt-ink" aria-hidden="true" />
              <p className="tt-wrap text-base font-bold text-[var(--tt-ink)]">{exportName}</p>
              <p className="text-sm leading-6 text-[var(--tt-ink-muted)]">내 템플릿에서 저장한 테마를 확인할 수 있어요.</p>
            </div> : downloadResult ? <ExportInstallGuide onGiftSwitch={isAndroidPlayApp ? undefined : onGiftSwitch} result={downloadResult} onClose={onClose} /> : isPreparingExport ? <div className="grid min-h-56 place-content-center gap-4 py-4 text-center" role="status" aria-live="polite"><span className="mx-auto text-tt-ink"><LoaderCircle className="animate-spin" size={28} strokeWidth={1.5} aria-hidden="true" /></span><p className="text-base font-semibold text-[var(--tt-ink)]">계정과 버전 확인 중</p></div> : preparationError ? <div className="grid min-h-56 place-content-center gap-3 py-4 text-center" role="alert"><span className="mx-auto text-tt-ink"><X size={28} strokeWidth={1.5} aria-hidden="true" /></span><div><p className="text-base font-bold text-[var(--tt-ink)]">{isAndroidPlayApp ? "저장 정보를 준비하지 못했습니다" : "다운로드 정보를 준비하지 못했습니다"}</p><p className="mt-2 max-w-md text-sm font-medium leading-6 text-[var(--tt-ink-muted)]">{preparationError}</p></div></div> : <>
              {/* applicationId·identifier 자동 발급은 사용자가 선택하거나 확인할 것이 없는 내부 동작이라 안내하지 않는다. */}
              <Field label={platform === "android" && !isAndroidPlayApp ? "앱 이름" : "테마 이름"} value={exportName} disabled={isExporting} error={exportNameError} onChange={onNameChange} />
              {/* iOS는 .ktheme 하나뿐이고, 앱에서는 형식을 고르지 않는다. 고를 것이 있을 때만 보여 준다. */}
              {!isAndroidPlayApp && platform === "android" ? (
                <div className="mt-6">
                  <p className="text-sm font-semibold leading-5 text-tt-ink">받을 파일</p>
                  <div className="mt-1 divide-y divide-tt-line" role="radiogroup" aria-label="출력 형식">
                    <ModeButton selected={exportMode === "apk"} onClick={() => onModeChange("apk")} disabled={isExporting} label="내가 바로 설치" description=".apk · 이 Android 기기에 설치" />
                    <ModeButton selected={exportMode === "apk-zip"} onClick={() => onModeChange("apk-zip")} disabled={isExporting} label="카카오톡으로 공유하기 쉬운 파일" description=".apk를 압축한 .zip · 받은 뒤 압축 해제" />
                  </div>
                </div>
              ) : null}
              <div className={`border-t border-tt-line pt-4 text-sm leading-5 ${!isAndroidPlayApp && platform === "android" ? "mt-1" : "mt-6"}`}>
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <span className="font-semibold text-tt-ink">{quota ? `오늘 무료 ${quota.remaining}/${quota.limit}회 남음` : "무료 횟수를 확인할 수 없어요"}</span>
                  <span className="tabular-nums text-tt-ink-soft">보유 크레딧 {isAccountLoading ? "확인 중" : `${credits}개`}</span>
                </div>
                {!hasFree ? <p className="mt-1 text-[13px] font-medium text-tt-ink-soft">{blocked ? "오늘 무료 횟수를 모두 사용했어요 (내일 0시 초기화)" : quota ? "크레딧 1개 사용" : isAndroidPlayApp ? "저장할 때 사용 가능 여부를 확인해요" : "내보내기 시 사용 가능 여부를 확인합니다"}</p> : null}
              </div>
              <p className="mt-3 text-[13px] leading-5 text-tt-ink-muted">{getPersistenceNotice(channel).exportTemporary} <PolicyLink slug="privacy" className={textLink}>자세히 보기</PolicyLink></p>
              {!isAndroidPlayApp && onGiftSwitch && <p className="-mb-2 mt-1 flex flex-wrap items-center gap-x-2 text-[13px] leading-5 text-tt-ink-muted">
                다른 기기 친구에게 선물하나요?
                <button type="button" className={`min-h-11 text-[13px]! ${textLink}`} onClick={onGiftSwitch}>
                  {platform === "android" ? "iPhone으로 전환" : "Android로 전환"}
                </button>
              </p>}
            </>}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--tt-line)] bg-[var(--tt-surface)] px-5 py-3 sm:px-6">
            <button type="button" className={secondaryButton} onClick={onClose} disabled={!canCloseWhileExporting}>{downloadResult || isExportQueued ? "닫기" : "취소"}</button>
            {preparationError ? <button type="button" className={primaryButton} onClick={onRetryPreparation}>다시 시도</button> : !isPreparingExport && !downloadResult && !isExporting ? <button type="button" className={primaryButton} onClick={!isLoggedIn ? onLogin : needsCredits ? onBuyCredits : onSubmit} disabled={(isAndroidPlayApp && needsCredits) || isAccountLoading || (isLoggedIn && (blocked || (!needsCredits && !canSubmit)))}>{ctaLabel}</button> : null}
            {downloadResult && isAndroidPlayApp ? <Link href={savedThemesPath} className={primaryButton}>내 템플릿 보기</Link> : null}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Field({ label, value, disabled, error, onChange }: { label: string; value: string; disabled: boolean; error: string | null; onChange: (value: string) => void }) {
  return (
    <label className="grid gap-2">
      <span className="text-sm font-semibold leading-5 text-tt-ink">{label}</span>
      <input type="text" value={value} onChange={(event) => onChange(event.currentTarget.value)} disabled={disabled} aria-invalid={Boolean(error)}
        className={`h-12 w-full rounded-[8px] border bg-tt-surface px-3.5 text-base text-tt-ink outline-none transition-colors focus:border-tt-ink focus:ring-1 focus:ring-tt-ink ${error ? "border-tt-ink" : "border-tt-line-strong"}`} />
      {error ? <span className="text-xs font-medium text-tt-ink">{error}</span> : null}
    </label>
  );
}

function ModeButton({ selected, onClick, disabled, label, description }: { selected: boolean; onClick: () => void; disabled: boolean; label: string; description: string }) {
  return (
    <button type="button" role="radio" aria-checked={selected} onClick={onClick} disabled={disabled}
      className={`group flex w-full items-center gap-3 py-3 text-left ${focusRing}`}>
      <span aria-hidden="true" className={`grid size-5 shrink-0 place-items-center rounded-full border transition-colors ${selected ? "border-tt-ink bg-tt-ink" : "border-tt-line-strong group-hover:border-tt-ink"}`}>
        {selected ? <span className="size-2 rounded-full bg-tt-on-ink" /> : null}
      </span>
      <span className="min-w-0">
        <span className={`block text-[15px] leading-6 ${selected ? "font-semibold text-tt-ink" : "font-medium text-tt-ink-soft"}`}>{label}</span>
        <span className="block text-[13px] leading-5 text-tt-ink-muted">{description}</span>
      </span>
    </button>
  );
}

function formatElapsedTime(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
