import Link from "next/link";
import { EditorSkeleton } from "@/components/project/EditorSkeleton";

/** 편집기와 같은 구조의 준비 화면. 무엇을 기다리는지는 위쪽의 짧은 안내 하나로만 알린다. */
export function InitialTemplateLoadingPanel({
  message,
  detail,
  current,
  total,
}: {
  message: string;
  detail?: string;
  current?: number;
  total?: number;
}) {
  const hasProgress = typeof current === "number" && typeof total === "number" && total > 0;
  const progressValue = hasProgress ? Math.max(0, Math.min(100, Math.round((current / total) * 100))) : undefined;

  return (
    <div data-editor-loading="" className="lg:h-full">
      <EditorSkeleton />
      <p role="status" className="tt-editor-loading-status">
        {message}
        {progressValue === undefined ? null : <span className="ml-1.5 tabular-nums opacity-70">{progressValue}%</span>}
        {detail ? <span className="sr-only">{detail}</span> : null}
      </p>
    </div>
  );
}

export function InitialTemplateErrorPanel({ message, detail, onRetry, onStartDefault, backLink = { href: "/template", label: "템플릿으로 돌아가기" } }: {
  message: string;
  detail?: string;
  onRetry?: () => void;
  /** 없으면 기본 템플릿으로 여는 선택지를 두지 않는다. */
  onStartDefault?: () => void;
  backLink?: { href: string; label: string };
}) {
  return (
    // 로딩 화면과 같은 높이 계산을 쓴다. `h-full`은 부모의 `min-h` 아래에서 auto로 풀려 가운데 정렬이 무너진다.
    <div className="grid h-[calc(var(--tt-dvh)-1.5rem)] place-items-center px-5 md:h-[calc(var(--tt-dvh)-2rem)] lg:h-full">
      <section className="grid w-full max-w-xl gap-4 rounded-[18px] border border-rose-100 bg-white p-6 shadow-[0_18px_48px_rgba(15,23,42,0.08)]">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.16em] text-[var(--tt-ink)]">Template load failed</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-[-0.02em] text-[var(--tt-ink)]">{message}</h1>
          <p className="mt-2 text-sm font-semibold leading-6 text-[var(--tt-ink-muted)]">{detail ?? "네트워크 또는 Storage 권한을 확인한 뒤 다시 시도하거나 기본 템플릿으로 시작할 수 있습니다."}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={backLink.href} className="rounded-xl border border-[var(--tt-line-strong)] bg-white px-4 py-2 text-sm font-semibold text-[var(--tt-ink-soft)] transition hover:bg-[var(--tt-surface-faint)]">{backLink.label}</Link>
          {onRetry ? <button type="button" className="rounded-xl border border-[var(--tt-line-strong)] bg-white px-4 py-2 text-sm font-semibold text-[var(--tt-ink-soft)] transition hover:bg-[var(--tt-surface-faint)]" onClick={onRetry}>다시 시도</button> : null}
          {onStartDefault ? <button type="button" className="tt-press rounded-xl bg-[var(--tt-ink)] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[var(--tt-ink-soft)]" onClick={onStartDefault}>기본 템플릿으로 시작</button> : null}
        </div>
      </section>
    </div>
  );
}
