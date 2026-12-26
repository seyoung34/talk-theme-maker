"use client";

import { useAppBack } from "@/components/runtime/useAppBack";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check, Moon, Sun, X } from "lucide-react";
import { SelectionIndicator } from "@/components/common/SelectionIndicator";
import { trackAiInteraction } from "@/lib/analytics/aiFunnel";

export const AI_PROVIDER_PROFILE_KEY = "tt-ai-provider-profile";

export type AiProviderProfile = "api" | "codex" | "agy";

type ProviderOption = {
  id: AiProviderProfile;
  label: string;
  description: string;
  localOnly: boolean;
};

const PROVIDER_OPTIONS: ProviderOption[] = [
  {
    id: "api",
    label: "서비스(API)",
    description: "서버 API를 통해 생성합니다.",
    localOnly: false,
  },
  {
    id: "codex",
    label: "로컬 시험(codex)",
    description: "로컬 개발 환경 전용 시험 프로파일입니다.",
    localOnly: true,
  },
  {
    id: "agy",
    label: "로컬 시험(agy)",
    description: "로컬 개발 환경 전용 시험 프로파일(연결 예정)입니다.",
    localOnly: true,
  },
];

const FEATURE_CAPABILITIES = [
  { id: "plan", label: "기획" },
  { id: "image", label: "이미지" },
  { id: "judge", label: "심사" },
] as const;

const THEME_MODES = [
  { id: "light", label: "라이트" },
  { id: "dark", label: "다크" },
] as const;

type ColorThemeId = "default";

type ColorThemeOption = {
  id: ColorThemeId;
  label: string;
  swatches: readonly [string, string, string];
};

const COLOR_THEME_OPTIONS: readonly ColorThemeOption[] = [
  {
    id: "default",
    label: "기본",
    swatches: ["#ffffff", "#f5f5f5", "#171717"],
  },
];

function parseProviderProfile(raw: string | null): AiProviderProfile {
  if (raw === "api" || raw === "codex" || raw === "agy") return raw;
  return "api";
}

function readStoredProviderProfile(): AiProviderProfile {
  try {
    return parseProviderProfile(localStorage.getItem(AI_PROVIDER_PROFILE_KEY));
  } catch {
    return "api";
  }
}

function AiJobInfo({ jobId }: { jobId?: string | null }) {
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(""), 1800);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  async function copy() {
    if (!jobId) return;
    try {
      await navigator.clipboard.writeText(jobId);
      setFeedback("복사됨");
    } catch {
      setFeedback("복사 실패");
    }
  }

  return (
    <fieldset className="mb-[18px] min-w-0 border-0 p-0">
      <legend className="mb-2 p-0 text-xs font-bold text-tt-ink-muted">AI Job ID</legend>
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-tt-line bg-tt-surface-faint px-3.5 py-2.5 text-xs text-tt-ink-soft">
        {jobId ? <>
          <code className="select-all break-all font-mono">{jobId}</code>
          <button type="button" onClick={copy} aria-live="polite" className="shrink-0 rounded-full border border-tt-line-strong bg-tt-surface px-3 py-2 font-bold text-tt-ink hover:bg-tt-surface-quiet focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring">
            {feedback || "복사"}
          </button>
        </> : "연결된 AI 작업 없음"}
      </div>
    </fieldset>
  );
}

export function AiSettingsModal({
  jobId,
  open,
  onClose,
  previewOutline,
  onPreviewOutlineChange,
  isProduction = process.env.NODE_ENV === "production",
}: {
  open: boolean;
  onClose: () => void;
  /** 프리뷰 활성 슬롯 외곽선. 새로고침하면 켜진 상태로 돌아가며 저장하지 않는다. */
  previewOutline: boolean;
  onPreviewOutlineChange: (visible: boolean) => void;
  isProduction?: boolean;
  jobId?: string | null;
}) {
  const [storedProfile, setStoredProfile] = useState<AiProviderProfile>("api");
  const [section, setSection] = useState<"theme" | "ai">("theme");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [colorTheme] = useState<ColorThemeId>("default");
  const reduced = useReducedMotion();
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<Element | null>(null);

  const effectiveProfile: AiProviderProfile = isProduction ? "api" : storedProfile;
  const activeOption = PROVIDER_OPTIONS.find((item) => item.id === effectiveProfile) ?? PROVIDER_OPTIONS[0];

  const close = useCallback(() => {
    onClose();
    const target = returnFocus.current;
    if (target instanceof HTMLElement) {
      requestAnimationFrame(() => target.focus());
    }
  }, [onClose]);

  useAppBack(open, close);

  useEffect(() => {
    if (!open) return;
    setStoredProfile(readStoredProviderProfile());
    setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const activeEl = document.activeElement;
    if (dialogRef.current && activeEl !== dialogRef.current && !dialogRef.current.contains(activeEl)) {
      returnFocus.current = activeEl;
    }
    dialogRef.current?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        close();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const items = Array.from(dialogRef.current.querySelectorAll<HTMLElement>("button:not(:disabled)"));
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, close]);

  const selectProfile = (next: AiProviderProfile) => {
    if (isProduction && next !== "api") return;
    setStoredProfile(next);
    try {
      localStorage.setItem(AI_PROVIDER_PROFILE_KEY, next);
    } catch {
      /* Keep UI usable even if localStorage is unavailable. */
    }
  };

  const selectThemeMode = (next: "light" | "dark") => {
    if (next !== theme) trackAiInteraction("theme_mode_changed", { mode: next, source: "settings_modal" });
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("tt-theme", next);
    } catch {
      /* Keep UI usable even if localStorage is unavailable. */
    }
  };

  const panelTransition = reduced
    ? { duration: 0.1 }
    : { type: "spring" as const, stiffness: 420, damping: 26 };

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          className="fixed inset-0 z-[100] grid place-items-center overflow-clip bg-[var(--tt-scrim)] p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0.1 : 0.18 }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) close();
          }}
        >
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            className="flex h-[min(520px,calc(100dvh-48px))] w-[min(640px,calc(100vw-32px))] flex-col overflow-hidden rounded-tt-panel bg-tt-surface p-5 text-tt-ink shadow-tt-dialog focus:outline-none"
            initial={{ opacity: 0, scale: 0.98, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 8, transition: { duration: 0.12 } }}
            transition={panelTransition}
          >
            <div className="mb-[18px] flex shrink-0 items-center justify-between">
              <h2 id={titleId} className="m-0 text-[19px] font-extrabold tracking-[-0.03em] text-tt-ink">
                설정
              </h2>
              <button
                type="button"
                aria-label="설정 닫기"
                onClick={close}
                className="tt-press grid size-11 place-items-center rounded-full bg-tt-surface-quiet text-tt-ink-soft hover:bg-tt-line hover:text-tt-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-4 sm:flex-row">
              <nav aria-label="설정 항목" className="flex shrink-0 gap-2 sm:w-[140px] sm:flex-col">
                {([ ["theme", "테마"], ["ai", "AI 엔진"] ] as const).map(([id, label]) => (
                  <button key={id} type="button" aria-current={section === id ? "page" : undefined} onClick={() => setSection(id)} className={`min-h-11 rounded-xl px-3 py-2 text-left text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-tt-focus-ring ${section === id ? "bg-tt-surface-quiet text-tt-ink" : "text-tt-ink-soft hover:text-tt-ink"}`}>{label}</button>
                ))}
              </nav>
              <div className="tt-thin-scroll min-h-0 flex-1 overflow-y-auto pr-1">
              {section === "theme" ? (
                <div className="grid gap-5">
                  <fieldset className="border-0 p-0">
                    <legend className="mb-2 p-0 text-xs font-bold text-tt-ink-muted">화면 모드</legend>
                    <div
                      role="radiogroup"
                      aria-label="화면 모드"
                      className="tt-selection-group relative inline-flex rounded-xl border border-tt-line bg-tt-surface-quiet p-1"
                    >
                      <SelectionIndicator activeKey={theme} className="rounded-lg border border-tt-line bg-tt-surface shadow-sm" />
                      {THEME_MODES.map((mode) => {
                        const selected = theme === mode.id;
                        return (
                          <button
                            key={mode.id}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            data-indicator-active={selected ? "" : undefined}
                            onClick={() => selectThemeMode(mode.id)}
                            className={`relative z-10 inline-flex items-center min-h-11 gap-1.5 rounded-lg px-4 py-2 text-xs font-bold transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring ${
                              selected ? "text-tt-ink" : "text-tt-ink-soft hover:text-tt-ink"
                            }`}
                          >
                            {mode.id === "light" ? <Sun size={14} aria-hidden="true" /> : <Moon size={14} aria-hidden="true" />}
                            <span>{mode.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>

                  <fieldset className="border-0 p-0">
                    <legend className="mb-2 p-0 text-xs font-bold text-tt-ink-muted">색상 테마</legend>
                    <div className="grid gap-2">
                      {COLOR_THEME_OPTIONS.map((option) => {
                        const selected = colorTheme === option.id;
                        return (
                          <div
                            key={option.id}
                            data-selected={selected ? "true" : undefined}
                            className={`flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 ${
                              selected ? "border-tt-line-strong bg-tt-surface-quiet text-tt-ink" : "border-tt-line bg-tt-surface text-tt-ink-soft"
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <span className="flex shrink-0 -space-x-1" aria-hidden="true">
                                {option.swatches.map((hex, index) => (
                                  <span
                                    key={`${option.id}-${index}`}
                                    className="size-4 rounded-full border border-black/15"
                                    style={{ backgroundColor: hex }}
                                  />
                                ))}
                              </span>
                              <span className="min-w-0">
                                <span className="block text-[13px] font-bold text-tt-ink">{option.label}</span>
                              </span>
                            </div>
                            {selected ? (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-tt-line bg-tt-surface px-2.5 py-0.5 text-[11px] font-bold text-tt-ink">
                                <Check size={12} aria-hidden="true" />
                                적용 중
                              </span>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </fieldset>

                  <fieldset className="border-0 p-0">
                    <legend className="mb-2 p-0 text-xs font-bold text-tt-ink-muted">미리보기</legend>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={previewOutline}
                      onClick={() => onPreviewOutlineChange(!previewOutline)}
                      className="flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl border border-tt-line bg-tt-surface px-3.5 py-2.5 text-left transition-colors hover:bg-tt-surface-faint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring"
                    >
                      <span className="min-w-0">
                        <span className="block text-[13px] font-bold text-tt-ink">활성 슬롯 외곽선 표시</span>
                        <span className="block text-[11px] text-tt-ink-muted">새로고침하면 다시 켜져요.</span>
                      </span>
                      <span aria-hidden="true" className={`flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition-colors motion-reduce:transition-none ${previewOutline ? "bg-tt-ink" : "bg-tt-line-strong"}`}>
                        <span className={`size-5 rounded-full bg-tt-surface shadow-sm transition-transform motion-reduce:transition-none ${previewOutline ? "translate-x-4" : ""}`} />
                      </span>
                    </button>
                  </fieldset>
                </div>
              ) : <>
            <AiJobInfo key={jobId} jobId={jobId} />
            <fieldset className="mb-[18px] border-0 p-0">
              <legend className="mb-2 p-0 text-xs font-bold text-tt-ink-muted">실행 환경</legend>
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-tt-line bg-tt-surface-faint px-3.5 py-2.5">
                <span className="text-xs font-medium text-tt-ink-soft">현재 편집기 모드</span>
                <span
                  data-testid="ai-settings-env-badge"
                  className="inline-flex items-center rounded-full border border-tt-line-strong bg-tt-surface px-2.5 py-1 text-xs font-bold text-tt-ink"
                >
                  {isProduction ? "서비스(API)" : "로컬 개발"}
                </span>
              </div>
            </fieldset>

            <fieldset className="mb-[18px] border-0 p-0">
              <legend className="mb-2 p-0 text-xs font-bold text-tt-ink-muted">공급자 프로파일</legend>
              <div role="radiogroup" aria-label="공급자 프로파일" className="grid gap-2">
                {PROVIDER_OPTIONS.map((option) => {
                  const selected = effectiveProfile === option.id;
                  const disabled = isProduction && option.localOnly;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={disabled}
                      onClick={() => selectProfile(option.id)}
                      className={`tt-press flex w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring ${
                        selected
                          ? "border-tt-line-strong bg-tt-surface-quiet text-tt-ink"
                          : "border-tt-line bg-tt-surface text-tt-ink-soft hover:border-tt-line-strong hover:bg-tt-surface-faint hover:text-tt-ink"
                      } disabled:cursor-not-allowed disabled:opacity-50`}
                    >
                      <span className="min-w-0">
                        <span className="block text-[13px] font-bold text-tt-ink">{option.label}</span>
                        <span className="block text-[11px] text-tt-ink-muted">
                          {disabled ? "프로덕션 빌드에서는 선택할 수 없습니다." : option.description}
                        </span>
                      </span>
                      {selected ? <Check size={15} className="shrink-0 text-tt-ink" aria-hidden="true" /> : null}
                    </button>
                  );
                })}
              </div>
              {!isProduction ? <p className="mt-2 text-[11px] leading-relaxed text-tt-ink-muted">
                1단계에서는 개인 브라우저(localStorage)에만 저장되며, 실제 생성 요청 경로는 다음 단계에서 연결됩니다.
              </p> : null}
            </fieldset>

            <fieldset className="mb-3 border-0 p-0">
              <legend className="mb-2 p-0 text-xs font-bold text-tt-ink-muted">기능별 공급자 현황</legend>
              <div className="divide-y divide-tt-line rounded-2xl border border-tt-line bg-tt-surface-faint">
                {FEATURE_CAPABILITIES.map((cap) => (
                  <div key={cap.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                    <span className="font-bold text-tt-ink">{cap.label}</span>
                    <span className="font-medium text-tt-ink-soft">
                      {activeOption.label} · {effectiveProfile === "agy" ? "연결 예정" : "읽기 전용"}
                    </span>
                  </div>
                ))}
              </div>
            </fieldset>

            {!isProduction ? <p className="m-0 rounded-xl bg-tt-surface-quiet px-3 py-2 text-[11px] leading-relaxed text-tt-ink-soft">
              로컬 시험용 설정은 서비스 결과와 품질이 다를 수 있습니다. 비밀값과 토큰은 표시하거나 저장하지 않습니다.
            </p> : null}
              </>}
              </div>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
