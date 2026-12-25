import Link from "next/link";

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
  const progressValue = hasProgress ? Math.max(0, Math.min(100, Math.round((current / total) * 100))) : 18;

  return (
    // 로딩 표시는 한 화면을 넘지 않는다. `h-full`은 부모가 `min-h`만 가져서 auto로 풀리고, 그러면
    // 아래 스켈레톤 높이만큼 화면이 늘어나 로딩 중에 스크롤이 생겼다. 편집 화면과 같은 높이 계산을 쓴다.
    <div data-editor-loading="" className="grid h-[calc(var(--tt-dvh)-1.5rem)] place-items-center px-5 md:h-[calc(var(--tt-dvh)-2rem)] lg:h-full">
      <section className="grid max-h-full w-full max-w-3xl gap-5 overflow-hidden rounded-[18px] border border-[var(--tt-line)] bg-white/95 p-6 shadow-[0_18px_48px_rgba(15,23,42,0.08)]">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.16em] text-[var(--tt-ink-muted)]">Loading template</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-[-0.02em] text-[var(--tt-ink)]">{message}</h1>
          <p className="mt-2 text-sm font-semibold leading-6 text-[var(--tt-ink-muted)]">{detail ?? "미리보기에 필요한 에셋을 먼저 준비한 뒤 편집 화면을 엽니다."}</p>
          <div className="grid gap-2 mt-5">
            <div className="flex items-center justify-between gap-3 text-xs font-bold text-[var(--tt-ink-muted)]">
              <span>초기 준비</span>
              <span>{hasProgress ? `${progressValue}%` : "준비 중"}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-[var(--tt-line)]">
              <div className="h-full rounded-full bg-[var(--tt-link)] transition-all duration-[var(--tt-time-progress)]" style={{ width: `${progressValue}%` }} />
            </div>
            {hasProgress ? <p className="text-[11px] font-semibold text-[var(--tt-ink-muted)]">{current}/{total} 단계 완료</p> : null}
          </div>
        </div>
        {/*
          장식용 스켈레톤. 좁은 화면에서는 접는다. 한 칸으로 쌓이면 9:16 블록만 화면 폭의 1.8배 높이가
          되어, 제목과 진행률만으로 충분한 화면을 스크롤해야 하는 상태로 만든다.
          넓은 화면에서도 높이를 묶어 두어 창이 낮을 때 카드가 뷰포트를 넘지 않게 한다.
        */}
        <div data-editor-loading-skeleton="" className="hidden gap-3 sm:grid sm:grid-cols-[220px_minmax(0,1fr)]">
          <div className="aspect-[9/16] max-h-[34dvh] animate-pulse rounded-[18px] bg-[var(--tt-surface-quiet)]" />
          <div className="grid content-start gap-3">
            <span className="h-10 animate-pulse rounded-2xl bg-[var(--tt-surface-quiet)]" />
            <span className="h-24 animate-pulse rounded-2xl bg-[var(--tt-surface-quiet)]" />
            <span className="h-24 animate-pulse rounded-2xl bg-[var(--tt-surface-quiet)]" />
          </div>
        </div>
      </section>
    </div>
  );
}

export function InitialTemplateErrorPanel({ message, detail, onRetry, onStartDefault }: { message: string; detail?: string; onRetry?: () => void; onStartDefault: () => void }) {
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
          <Link href="/template" className="rounded-xl border border-[var(--tt-line-strong)] bg-white px-4 py-2 text-sm font-semibold text-[var(--tt-ink-soft)] transition hover:bg-[var(--tt-surface-faint)]">템플릿으로 돌아가기</Link>
          {onRetry ? <button type="button" className="rounded-xl border border-[var(--tt-line-strong)] bg-white px-4 py-2 text-sm font-semibold text-[var(--tt-ink-soft)] transition hover:bg-[var(--tt-surface-faint)]" onClick={onRetry}>다시 시도</button> : null}
          <button type="button" className="tt-press rounded-xl bg-[var(--tt-ink)] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[var(--tt-ink-soft)]" onClick={onStartDefault}>기본 템플릿으로 시작</button>
        </div>
      </section>
    </div>
  );
}
