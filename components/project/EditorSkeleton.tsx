import type { CSSProperties } from "react";
import { mobileSheetHeight } from "@/components/project/mobileSheetHeight";

/** 섹션 레일의 기본 항목 수(`sectionOrder`). 장식이라 실제 목록을 읽지 않는다. */
const sections = Array.from({ length: 6 }, (_, index) => index);
const onCanvas = "bg-tt-line";
const onSurface = "bg-tt-surface-quiet";

/**
 * 편집기가 준비되는 동안 보이는 화면. 실제 편집기와 같은 자리에 같은 구조를 그린다.
 *
 * `[data-editor-skeleton-phone]`의 자리는 편집기 폰(`[data-preview-frame]`)의 자리와 같아야 한다. `/template`에서 온 폰이
 * 편집기가 뜨기 전에 이 자리를 보고 출발한다. `EditorDesktopLayout`·`EditorMobileLayout`·`MobileScaledPreview`의 배치를
 * 바꾸면 여기도 함께 바꾼다(`template-phone-transition.spec.ts`가 오차를 잰다). 두 레이아웃은 `useViewportMode`와 같은 1024px에서 갈린다.
 */
export function EditorSkeleton() {
  return (
    <div data-editor-skeleton="" aria-hidden="true" className="lg:h-full">
      <div className="hidden h-full min-w-0 grid-rows-[auto_minmax(0,1fr)] gap-4 lg:grid">
        <div className="flex h-11 items-center justify-between pl-3">
          <div className="flex items-center gap-4">
            <Block className={`size-8 ${onCanvas}`} />
            <Block className={`h-6 w-44 ${onCanvas}`} />
            <Block className={`h-5 w-16 rounded-full ${onCanvas}`} />
          </div>
          <div className="flex gap-2">
            <Block className={`size-11 ${onCanvas}`} />
            <Block className={`size-11 ${onCanvas}`} />
          </div>
        </div>
        <div className="grid min-h-0 grid-cols-[auto_minmax(360px,1fr)_clamp(320px,30vw,460px)] grid-rows-1 gap-tt-4">
          <div className="grid h-full w-[116px] content-start gap-1 border-x border-tt-line bg-tt-surface px-2 pb-3 pt-2.5">
            <Block className={`mb-2 ml-auto size-9 ${onSurface}`} />
            {sections.map((section) => <div key={section} className="flex h-10 items-center px-[9px]"><Block className={`h-4 w-16 ${onSurface}`} /></div>)}
          </div>
          <div className="grid min-h-0 grid-cols-[minmax(150px,224px)_minmax(0,1fr)] gap-tt-3 overflow-hidden">
            <div className="grid content-start gap-tt-4 overflow-hidden p-tt-2">
              <div className="grid gap-2">{[0, 1, 2].map((group) => <Block key={group} className={`h-11 ${onCanvas}`} />)}</div>
              <div className="h-px bg-tt-line" />
              <div className="grid gap-2">{[0, 1, 2, 3].map((slot) => <Block key={slot} className={`h-14 ${onCanvas}`} />)}</div>
            </div>
            <div className="grid min-h-0 content-start gap-4 overflow-hidden rounded-xl bg-tt-surface p-4 ring-1 ring-inset ring-tt-line">
              <Block className={`h-[52px] ${onSurface}`} />
              <Block className={`mt-4 h-6 w-40 ${onSurface}`} />
              <div className="grid grid-cols-3 gap-3">{sections.map((card) => <Block key={card} className={`aspect-square ${onSurface}`} />)}</div>
            </div>
          </div>
          <div className="grid min-h-0 min-w-0 place-items-center py-2 [container-type:size]">
            <Phone width="min(46.154cqh, calc(100% - 28px))" />
          </div>
        </div>
      </div>

      <div className="flex h-[calc(var(--tt-dvh)-1.5rem)] md:h-[calc(var(--tt-dvh)-2rem)] flex-col overflow-hidden lg:hidden">
        <div className="shrink-0 px-1 pb-2 pt-[max(0.25rem,env(safe-area-inset-top))]">
          <div className="flex h-14 items-center gap-2 px-2 py-1.5">
            <Block className={`m-1.5 size-8 ${onCanvas}`} />
            <Block className={`h-5 w-28 ${onCanvas}`} />
            <Block className={`ml-auto size-8 ${onCanvas}`} />
            <Block className={`mx-1.5 size-8 ${onCanvas}`} />
          </div>
        </div>
        <div className="min-h-0 flex-1" style={{ paddingBottom: mobileSheetHeight.collapsed }}>
          <div className="grid h-full place-items-center [container-type:size]">
            <Phone width="min(310px, 100cqw, 46.131cqh)" />
          </div>
        </div>
        <div className="fixed inset-x-0 bottom-0 overflow-hidden rounded-t-[var(--radius-modal)] border-t border-tt-line bg-tt-surface shadow-[0_-16px_48px_rgb(0_0_0_/_0.18)]" style={{ height: mobileSheetHeight.collapsed }}>
          <div className="grid h-11 place-items-center"><span className="h-1.5 w-11 rounded-full bg-tt-line-strong" /></div>
          <div className="flex gap-0.5 px-3">
            {sections.map((section) => (
              <div key={section} className="grid h-[52px] flex-1 content-center justify-items-center gap-1.5">
                <Block className={`size-5 ${onSurface}`} />
                <Block className={`h-2.5 w-8 ${onSurface}`} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** 편집기 밖(라우트 로딩·전환 레이어)에서 쓰는 전체 화면. 바깥 여백과 스크롤바 자리(`tt-edit-scroll`)는 `ProjectImporterClient`의 `<main>`과 같다. */
export function EditorSkeletonPage({ announce = false }: { /** 이 화면이 유일한 로딩 표시일 때 보조기술에 알린다. 장식 복제본에는 쓰지 않는다. */ announce?: boolean }) {
  return (
    <div className="tt-edit-scroll min-h-[var(--tt-dvh)] w-full overflow-x-hidden overflow-y-auto bg-tt-canvas py-3 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] md:py-4 lg:h-[var(--tt-dvh)] lg:overflow-hidden lg:pl-0">
      {announce ? <p role="status" className="sr-only">편집기를 불러오는 중입니다.</p> : null}
      <EditorSkeleton />
    </div>
  );
}

function Block({ className }: { className: string }) {
  return <span className={`tt-editor-skeleton-block block shrink-0 rounded-xl ${className}`} />;
}

function Phone({ width }: { width: CSSProperties["width"] }) {
  return <div data-editor-skeleton-phone="" className="aspect-[1080/2340] rounded-[13%/6%] border border-tt-line bg-tt-surface" style={{ width }} />;
}
