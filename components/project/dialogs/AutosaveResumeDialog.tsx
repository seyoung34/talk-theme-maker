"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ThemePlatform } from "@/lib/theme/types";
import { type EditorAutosaveDraft } from "@/lib/theme/project/autosaveDraft";

/**
 * 새 테마를 열려는데 편집하던 작업이 있을 때 묻는 하나뿐인 확인창. `/template` 갤러리와 `/edit?aiJob` 직접 진입이 함께 쓴다.
 *
 * 새로고침이나 `/edit` 직접 진입에서는 묻지 않고 최근 작업을 바로 복원한다(`useEditorBootstrap`).
 * 선택한 작업을 골라도 최근 작업은 바로 지워지지 않고, 새 테마의 첫 수정이 저장될 때 교체된다.
 *
 * 닫기 버튼과 ESC는 어느 쪽도 답하지 않고 이전 화면으로 돌아간다. 바깥 클릭은 실수로 넘어가기 쉬워 막는다.
 */
export function AutosaveResumeDialog({
  record,
  selection,
  onResume,
  onStartNew,
  onClose,
}: {
  record: EditorAutosaveDraft;
  selection: {
    source: "base" | "system" | "user" | "ai" | "generate";
    name?: string;
    platform?: ThemePlatform;
    savedAt?: number;
  };
  onResume: () => void;
  onStartNew: () => void;
  onClose: () => void;
}) {
  const { source, name, platform, savedAt } = selection;
  const startLabel = {
    base: "선택한 템플릿으로 시작",
    system: "선택한 템플릿으로 시작",
    user: "선택한 내 템플릿 열기",
    generate: "AI 테마 생성하기",
    ai: name ? "선택한 AI 테마 열기" : "요청한 AI 테마 열기",
  }[source];
  const formatTime = (time: number) => new Date(time).toLocaleString("ko-KR", { hour12: false });
  return (
    <Dialog.Root open>
      <Dialog.Portal>
        <Dialog.Overlay className="radix-dialog-overlay fixed inset-0 z-[120] bg-[var(--tt-scrim)]" />
        <Dialog.Content
          className="radix-dialog-content fixed left-1/2 top-1/2 z-[121] w-[calc(100vw-32px)] max-w-md max-h-[90dvh] overflow-y-auto -translate-x-1/2 -translate-y-1/2 rounded-[18px] border border-[var(--tt-line)] bg-tt-surface p-6 shadow-tt-dialog outline-none"
          onEscapeKeyDown={(event) => {
            // 갤러리 미리보기 모달은 window에서 ESC를 듣는다. 전파하면 아래 모달까지 함께 닫힌다.
            event.preventDefault();
            event.stopPropagation();
            onClose();
          }}
          onPointerDownOutside={(event) => event.preventDefault()}
          onInteractOutside={(event) => event.preventDefault()}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="absolute right-2 top-2 inline-flex size-11 items-center justify-center rounded-full text-[var(--tt-ink-muted)] transition hover:bg-[var(--tt-surface-faint)] hover:text-[var(--tt-ink-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]"
          >
            <X size={18} aria-hidden="true" />
          </button>
          <Dialog.Title className="pr-10 text-xl font-bold text-[var(--tt-ink)]">어떤 작업을 열까요?</Dialog.Title>
          <Dialog.Description className="mt-2 text-sm leading-6 text-[var(--tt-ink-muted)]">
            {source === "user" ? "선택한 내 템플릿을 수정해 자동 저장하면 최근 작업이 교체돼요." : "새로 연 테마를 수정해 자동 저장하면 최근 작업이 교체돼요."}
          </Dialog.Description>

          <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-3 border-y border-[var(--tt-line)] py-3 text-sm font-semibold">
            <dt>최근 작업</dt>
            <dd>
              <p className="truncate">{record.source.templateName}</p>
              <p className="mt-1 text-xs font-medium text-[var(--tt-ink-muted)]">
                {record.source.platform === "android" ? "Android" : "iOS"} · 마지막 편집 {formatTime(record.updatedAt)}
              </p>
            </dd>
            <dt>선택한 작업</dt>
            <dd>
              <p className="truncate">{name || (source === "ai" ? "요청한 AI 테마" : "새 AI 테마")}</p>
              {platform && <p className="mt-1 text-xs font-medium text-[var(--tt-ink-muted)]">
                {platform === "android" ? "Android" : "iOS"}
                {savedAt != null && Number.isFinite(savedAt) ? ` · 저장 ${formatTime(savedAt)}` : null}
              </p>}
            </dd>
          </dl>

          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              className="tt-press min-h-11 rounded-xl bg-[var(--tt-ink)] px-3 text-sm font-semibold text-tt-on-ink transition hover:bg-[var(--tt-ink-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]"
              onClick={onResume}
              autoFocus
            >
              최근 작업 이어서 편집
            </button>
            <button
              type="button"
              className="min-h-11 rounded-xl border border-[var(--tt-line-strong)] bg-tt-surface px-3 text-sm font-semibold text-[var(--tt-ink-soft)] transition hover:bg-[var(--tt-surface-faint)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]"
              onClick={onStartNew}
            >
              {startLabel}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
