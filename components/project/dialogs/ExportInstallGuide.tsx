"use client";
import { useAppChannel } from "@/components/runtime/AppChannelProvider";
import { savedThemeMessage } from "@/lib/runtime/appChannel";

import { androidInstallNotice, installGuideHref, shareHelp, securityHelp } from "@/lib/guide/install";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ExternalLink, FileDown, ShieldAlert, Smartphone } from "lucide-react";
import { trackAnalyticsEvent, type AnalyticsEventMap } from "@/lib/analytics/ga4";
import { detectDeviceType, type DeviceType } from "@/lib/browser/inAppBrowser";
import { buildExportHandoffPath, buildExportHandoffUrl } from "@/lib/shared/exportHandoff";
import { QrCodeSvg } from "@/components/shared/QrCodeSvg";
import type { ExportDownloadResult } from "@/components/project/exportModel";

type InstallBlockedReason = NonNullable<AnalyticsEventMap["install_answer"]["reason"]>;

type BlockedReasonOption = {
  code: InstallBlockedReason;
  label: string;
  help: string;
  linkHref: (platform: "android" | "ios") => string;
  linkLabel: string;
  openInNewTab?: boolean;
};

const BLOCKED_REASON_OPTIONS: readonly BlockedReasonOption[] = [
  {
    code: "download_location",
    label: "다운로드 위치 못 찾음",
    help: "Safari는 ‘다운로드’ 목록, Android는 ‘내 파일 > 다운로드’ 폴더를 확인해 주세요. 인앱 브라우저에서 안 보이면 마이페이지 → 최근 테마 파일에서 완료 후 최대 7일간 무료로 다시 받을 수 있어요.",
    linkHref: () => "/account#exports",
    linkLabel: "마이페이지에서 무료로 다시 받기",
  },
  {
    code: "share_target",
    label: "공유 대상 없음",
    help: "파일 화면의 공유 시트에서 ‘카카오톡’을 찾아 주세요. 목록에 없다면 기기 ‘파일’ 앱에 먼저 저장한 뒤 카카오톡으로 열어보세요.",
    linkHref: () => shareHelp,
    linkLabel: "상세 적용 가이드 열기",
    openInNewTab: true,
  },
  {
    code: "security_warning",
    label: "보안 경고",
    help: androidInstallNotice,
    linkHref: () => securityHelp,
    linkLabel: "보안·설치 안내 보기",
    openInNewTab: true,
  },
  {
    code: "theme_list_missing",
    label: "테마 목록에 안 보임",
    help: "카카오톡을 완전히 종료했다가 다시 열고 ‘설정 > 테마’ 목록을 확인해 주세요. 그래도 안 보이면 마이페이지에서 같은 파일을 7일 내 무료로 다시 받을 수 있어요.",
    linkHref: () => "/account#exports",
    linkLabel: "마이페이지에서 무료로 다시 받기",
  },
  {
    code: "visual_mismatch",
    label: "모양이 다름",
    help: "미리보기와 실제 기기 표시가 다를 수 있어요. OS·카카오톡 버전을 확인하고 가이드의 문제 해결 항목을 살펴보거나 편집 화면에서 해당 요소만 다시 조정해 보세요.",
    linkHref: installGuideHref,
    linkLabel: "문제 해결 가이드 보기",
    openInNewTab: true,
  },
];

const OK_CLOSE_DELAY_MS = 900;

function getInstallSteps(result: ExportDownloadResult): string[] {
  if (result.platform === "ios") {
    return [
      "브라우저 다운로드 목록 열기 (예: Safari의 ‘다운로드’)",
      `${result.fileName} 파일 공유하기`,
      "카카오톡 ‘나에게’로 보내기",
      "대화방에서 파일을 터치해 테마 적용하기",
    ];
  }
  if (result.mode === "apk-zip") {
    return [
      `다운로드한 ${result.fileName} 압축을 풀고 APK 파일 찾기`,
      "APK 파일을 열어 안내에 따라 설치하기",
      "카카오톡 설정 > 테마에서 새 테마 적용하기",
    ];
  }
  return [
    `다운로드한 ${result.fileName} 파일 열기`,
    "안내에 따라 설치 진행하기",
    "카카오톡 설정 > 테마에서 새 테마 적용하기",
  ];
}

export function ExportInstallGuide(props: { onGiftSwitch?: () => void; result: ExportDownloadResult; onClose: () => void; deviceTypeOverride?: DeviceType; handoffOriginOverride?: string }) {
  const { isAndroidPlayApp } = useAppChannel();
  return isAndroidPlayApp ? <p>{savedThemeMessage}</p> : <WebExportInstallGuide {...props} />;
}
function WebExportInstallGuide({
  result,
  onGiftSwitch,
  onClose,
  deviceTypeOverride,
  handoffOriginOverride,
}: {
  result: ExportDownloadResult;
  onGiftSwitch?: () => void;
  onClose: () => void;
  deviceTypeOverride?: DeviceType;
  handoffOriginOverride?: string;
}) {
  const deviceType: DeviceType = useMemo(() => {
    if (deviceTypeOverride) return deviceTypeOverride;
    if (typeof navigator === "undefined") return "desktop";
    return detectDeviceType(navigator.userAgent);
  }, [deviceTypeOverride]);

  const sessionKey = result.downloadSessionId ?? `${result.platform}:${result.mode}:${result.fileName}`;
  const openedSessionKeysRef = useRef<Set<string>>(new Set());
  const answeredSessionKeysRef = useRef<Set<string>>(new Set());
  const blockedSectionRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const [answerState, setAnswerState] = useState<"idle" | "ok" | "blocked">("idle");
  const [selectedReason, setSelectedReason] = useState<InstallBlockedReason | null>(null);

  useEffect(() => {
    if (openedSessionKeysRef.current.has(sessionKey)) return;
    openedSessionKeysRef.current.add(sessionKey);
    trackAnalyticsEvent("install_guide_open", {
      platform: result.platform,
      device_type: deviceType,
    });
  }, [deviceType, result.platform, sessionKey]);

  useEffect(() => {
    setAnswerState("idle");
    setSelectedReason(null);
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [sessionKey]);

  const recordAnswerOnce = (
    answer: AnalyticsEventMap["install_answer"]["answer"],
    reason?: InstallBlockedReason,
  ) => {
    if (answeredSessionKeysRef.current.has(sessionKey)) return;
    answeredSessionKeysRef.current.add(sessionKey);
    const payload: AnalyticsEventMap["install_answer"] =
      answer === "blocked" && reason
        ? { answer, platform: result.platform, device_type: deviceType, reason }
        : { answer, platform: result.platform, device_type: deviceType };
    trackAnalyticsEvent("install_answer", payload);
  };

  const handleOk = () => {
    recordAnswerOnce("ok");
    setAnswerState("ok");
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      onClose();
    }, OK_CLOSE_DELAY_MS);
  };

  const handleBlocked = () => {
    setAnswerState("blocked");
  };

  useEffect(() => {
    if (answerState === "blocked") {
      blockedSectionRef.current?.scrollIntoView?.({ behavior: "smooth", block: "end" });
    }
  }, [answerState]);

  const handleLater = () => {
    recordAnswerOnce("later");
    onClose();
  };

  const handleSelectReason = (reason: InstallBlockedReason) => {
    setSelectedReason(reason);
    recordAnswerOnce("blocked", reason);
  };

  const steps = getInstallSteps(result);
  const selectedReasonOption = selectedReason
    ? BLOCKED_REASON_OPTIONS.find((option) => option.code === selectedReason) ?? null
    : null;
  const isDesktop = deviceType === "desktop";
  const handoffPath = useMemo(
    () => buildExportHandoffPath(result.exportJobId),
    [result.exportJobId],
  );
  const handoffUrl = useMemo(
    () =>
      isDesktop
        ? buildExportHandoffUrl({
            exportJobId: result.exportJobId,
            origin: handoffOriginOverride,
          })
        : "",
    [handoffOriginOverride, isDesktop, result.exportJobId],
  );

  return (
    <div className="grid gap-4 text-left" role="status" aria-live="polite">
      <div className="flex items-center gap-3 rounded-xl border border-[var(--tt-line)] bg-[var(--tt-surface-faint)] px-3.5 py-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-[var(--tt-line)] bg-tt-surface text-[var(--tt-ink)]">
          <FileDown size={16} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--tt-ink-muted)]">
            {result.platform === "ios" ? "iPhone · .ktheme" : result.mode === "apk-zip" ? "Android · .zip (APK)" : "Android · .apk"}
          </p>
          <p className="truncate text-sm font-semibold text-[var(--tt-ink)]" title={result.fileName}>
            {result.fileName}
          </p>
        </div>
      </div>

      <ol className="grid gap-2.5 rounded-xl border border-[var(--tt-line)] bg-tt-surface p-3.5 text-sm leading-5 text-[var(--tt-ink-soft)]">
        {steps.map((step, index) => (
          <li key={step} className="flex items-start gap-2.5">
            <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-[var(--tt-ink)] text-[11px] font-bold text-tt-on-ink">
              {index + 1}
            </span>
            <span className="min-w-0 break-words font-medium text-[var(--tt-ink)]">{step}</span>
          </li>
        ))}
      </ol>

      {result.platform === "android" ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-[var(--tt-line-strong)] bg-[var(--tt-surface-faint)] px-3.5 py-3 text-xs leading-5 text-[var(--tt-ink-soft)]">
          <ShieldAlert size={15} className="mt-0.5 shrink-0 text-[var(--tt-ink)]" aria-hidden="true" />
          <p className="min-w-0 break-words">
            {androidInstallNotice} 설치된 테마는 별도 앱으로 추가돼요.
          </p>
        </div>
      ) : null}

      {isDesktop ? (
        <div
          data-testid="desktop-qr-handoff-card"
          className="flex flex-col gap-3 rounded-xl border border-[var(--tt-line)] bg-[var(--tt-surface-faint)] p-3.5 text-xs leading-5 text-[var(--tt-ink-soft)] sm:flex-row sm:items-center sm:gap-4"
        >
          <div className="shrink-0 self-center rounded-lg border border-[var(--tt-line)] bg-white p-2 sm:self-auto">
            <QrCodeSvg
              value={handoffUrl}
              size={104}
              quietZone={2}
              label="휴대폰으로 이어받기 QR 코드 (마이페이지 내보내기 이력)"
              className="block size-[104px]"
            />
          </div>
          <div className="min-w-0 flex-1 break-words">
            <p className="flex items-center gap-1.5 font-semibold text-[var(--tt-ink)]">
              <Smartphone size={14} className="shrink-0 text-[var(--tt-ink)]" aria-hidden="true" />
              <span>PC에서 다운로드했어요</span>
            </p>
            <p className="mt-1.5">
              휴대폰 카메라로 스캔해 같은 계정으로 로그인하면{" "}
              <strong className="font-semibold text-[var(--tt-ink)]">7일 내 다시 받을 수 있어요.</strong>
            </p>
            <p className="mt-1 text-[11px] leading-4 text-[var(--tt-ink-muted)]">
              PC에서 바로 보려면{" "}
              <Link href={handoffPath} className="font-semibold text-[var(--tt-ink)] underline underline-offset-2">
                마이페이지 내보내기 이력
              </Link>
              을 열어 주세요.
            </p>
          </div>
        </div>
      ) : (
        <p className="text-xs font-medium leading-5 text-[var(--tt-ink-muted)]">
          파일을 놓쳐도{" "}
          <Link href={handoffPath} className="font-semibold text-[var(--tt-ink)] underline underline-offset-2">
            마이페이지 내보내기 이력
          </Link>
          에서 <strong className="font-semibold text-[var(--tt-ink-soft)]">완료 후 최대 7일 내 무료 재다운로드</strong>가 가능해요.
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={installGuideHref(result.platform)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => trackAnalyticsEvent("install_help_requested", { platform: result.platform })}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--tt-line)] bg-tt-surface px-3 text-xs font-semibold text-[var(--tt-ink)] transition hover:bg-[var(--tt-surface-faint)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]"
        >
          <span>상세 가이드 새 탭으로 보기</span>
          <ExternalLink size={13} aria-hidden="true" />
        </Link>
      </div>

      <section aria-label="적용 확인" className="grid gap-3 border-t border-[var(--tt-line)] pt-3.5">
        {answerState === "ok" ? (
          <div className="flex items-center gap-2 rounded-xl border border-[var(--tt-line)] bg-[var(--tt-surface-faint)] px-3.5 py-2.5 text-sm font-semibold text-[var(--tt-ink)]">
            <Check size={16} className="shrink-0" aria-hidden="true" />
            <span>알려 주셔서 고마워요.</span>
          </div>
        ) : (
          <>
            <p className="text-sm font-semibold text-[var(--tt-ink)]">휴대폰 카카오톡에 잘 적용됐나요?</p>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={handleOk}
                className="min-h-11 rounded-xl border border-[var(--tt-ink)] bg-[var(--tt-ink)] px-2.5 text-xs font-semibold text-tt-on-ink transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)] sm:text-sm"
              >
                적용했어요
              </button>
              <button
                type="button"
                onClick={handleBlocked}
                aria-expanded={answerState === "blocked"}
                className={`min-h-11 rounded-xl border px-2.5 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)] sm:text-sm ${
                  answerState === "blocked"
                    ? "border-[var(--tt-ink)] bg-[var(--tt-surface-quiet)] text-[var(--tt-ink)]"
                    : "border-[var(--tt-line-strong)] bg-tt-surface text-[var(--tt-ink)] hover:bg-[var(--tt-surface-faint)]"
                }`}
              >
                막혔어요
              </button>
              <button
                type="button"
                onClick={handleLater}
                className="min-h-11 rounded-xl border border-[var(--tt-line)] bg-tt-surface px-2.5 text-xs font-semibold text-[var(--tt-ink-muted)] transition hover:bg-[var(--tt-surface-faint)] hover:text-[var(--tt-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)] sm:text-sm"
              >
                나중에
              </button>
            </div>

            {answerState === "blocked" ? (
              <div ref={blockedSectionRef} className="grid gap-2.5 rounded-xl border border-[var(--tt-line)] bg-[var(--tt-surface-faint)] p-3">
                <p className="text-xs font-semibold text-[var(--tt-ink-soft)]">어느 단계에서 막혔는지 선택해 주세요</p>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="막힘 사유 선택">
                  {BLOCKED_REASON_OPTIONS.map((option) => {
                    const active = selectedReason === option.code;
                    return (
                      <button
                        key={option.code}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleSelectReason(option.code)}
                        className={`min-h-11 rounded-full border px-3 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)] ${
                          active
                            ? "border-[var(--tt-ink)] bg-[var(--tt-ink)] text-tt-on-ink"
                            : "border-[var(--tt-line-strong)] bg-tt-surface text-[var(--tt-ink-soft)] hover:text-[var(--tt-ink)]"
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>

                {selectedReasonOption ? (
                  <div className="grid gap-1.5 rounded-lg border border-[var(--tt-line)] bg-tt-surface px-3 py-2.5 text-xs leading-5 text-[var(--tt-ink-soft)]">
                    <p>{selectedReasonOption.help}</p>
                    <div>
                      <Link
                        href={selectedReasonOption.linkHref(result.platform)}
                        target={selectedReasonOption.openInNewTab ? "_blank" : undefined}
                        rel={selectedReasonOption.openInNewTab ? "noopener noreferrer" : undefined}
                        onClick={
                          selectedReasonOption.openInNewTab
                            ? () => trackAnalyticsEvent("install_help_requested", { platform: result.platform })
                            : undefined
                        }
                        className="inline-flex items-center gap-1 font-semibold text-[var(--tt-ink)] underline underline-offset-2"
                      >
                        <span>{selectedReasonOption.linkLabel}</span>
                        {selectedReasonOption.openInNewTab ? <ExternalLink size={12} aria-hidden="true" /> : null}
                      </Link>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </>
        )}
      </section>
      {onGiftSwitch && <div className="grid gap-2 text-center">
        <button type="button" onClick={onGiftSwitch} className="min-h-11 rounded-xl border border-[var(--tt-line-strong)] text-sm font-bold">
          {result.platform === "android" ? "iPhone" : "Android"}용으로도 받기
        </button>
        <p className="tt-caption">같은 테마를 다른 기기 친구에게 바로 선물할 수 있어요.</p>
      </div>}
    </div>
  );
}
