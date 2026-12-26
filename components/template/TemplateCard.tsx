import { useEffect, useRef, type PointerEvent, type ReactNode } from "react";
import { ArrowRight } from "lucide-react";

// 내 템플릿 카드와 템플릿 갤러리 카드가 공유하는 컴포넌트.
// 모바일(< sm)에서는 항상 "썸네일 + 이름 + 모달 여는 버튼"만 노출하고,
// 데스크톱(sm 이상) 상세 레이아웃은 각 호출부가 desktopVisual/desktopContent/desktopFooter로 채운다.
export default function TemplateCard({
  title,
  onOpen,
  onIntent,
  openLabel,
  mobileVisual,
  desktopVisual,
  desktopContent,
  desktopFooter,
  className = "",
  framedVisual = false,
  disabled = false,
}: {
  title: string;
  onOpen: (trigger: HTMLButtonElement) => void;
  /** 열 것 같을 때 한 번 미리 부른다. 스쳐 지나가는 포인터와 스크롤은 세지 않는다. */
  onIntent?: () => void;
  openLabel?: string;
  mobileVisual: ReactNode;
  desktopVisual: ReactNode;
  desktopContent: ReactNode;
  desktopFooter?: ReactNode;
  className?: string;
  /** 미리보기를 카드 끝까지 채우지 않고, 카드 안쪽 여백 안의 액자에 담는다. */
  framedVisual?: boolean;
  disabled?: boolean;
}) {
  const intentTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelIntent = () => {
    if (intentTimerRef.current) clearTimeout(intentTimerRef.current);
    intentTimerRef.current = null;
  };
  useEffect(() => cancelIntent, []);
  const scheduleIntent = (delay: number) => {
    if (!onIntent || disabled) return;
    cancelIntent();
    if (delay === 0) onIntent();
    else intentTimerRef.current = setTimeout(onIntent, delay);
  };
  const intentProps = onIntent ? {
    onPointerEnter: (event: PointerEvent) => { if (event.pointerType === "mouse") scheduleIntent(120); },
    // 터치는 스크롤의 시작일 수 있다. 스크롤이면 곧 pointercancel이 온다.
    onPointerDown: (event: PointerEvent) => scheduleIntent(event.pointerType === "mouse" ? 0 : 80),
    onPointerLeave: cancelIntent,
    onPointerCancel: cancelIntent,
  } : {};
  const frameClass = "overflow-hidden rounded-lg border border-[var(--tt-line)] bg-[var(--tt-surface-quiet)] sm:rounded-[var(--tt-radius-control)]";
  const bleedClass = "overflow-hidden [&_img]:!rounded-none [&>*]:!rounded-none";
  return (
    <article
      className={`group relative grid min-h-0 w-full content-between gap-2 overflow-hidden rounded-[var(--tt-radius-control)] bg-[var(--tt-surface)] p-2 text-left shadow-tt-card transition motion-safe:hover:-translate-y-1 hover:shadow-[var(--tt-shadow-card-hover)] focus-within:ring-2 focus-within:ring-[var(--tt-focus-ring)] focus-within:ring-offset-2 has-[:disabled]:opacity-50 sm:gap-3 sm:rounded-[var(--radius-card)] sm:p-4 ${className}`}
    >
      <button
        type="button"
        aria-label={openLabel ?? `${title} 열기`}
        className="absolute inset-0 z-10 rounded-[inherit] focus-visible:outline-none"
        onClick={(event) => onOpen(event.currentTarget)}
        disabled={disabled}
        {...intentProps}
      />

      {/* 모바일: 썸네일 + 템플릿 이름 + 모달 여는 버튼 */}
      <div className="grid gap-1.5 sm:hidden">
        {/*
          미리보기(회색 바탕 이미지)를 카드 위·양옆 끝까지 채운다. 카드 안에 또 하나의 둥근 틀이 들어 있던
          3중 구조(카드 → 회색 영역 → 화면)를 줄이기 위해서다. 모서리는 카드의 overflow-hidden이 자르므로
          안쪽 둥근 모서리는 없앤다.
        */}
        <div className={framedVisual ? frameClass : `-mx-2 -mt-2 ${bleedClass}`}>{mobileVisual}</div>
        <div className="flex min-w-0 items-center justify-between gap-2">
          <span className="min-w-0 truncate text-[13px] font-bold text-[var(--color-on-surface)]">{title}</span>
          <ArrowRight className="size-4 shrink-0 text-[var(--color-on-surface-variant)] transition-colors group-hover:text-[var(--tt-link)]" aria-hidden="true" />
        </div>
      </div>

      {/* 데스크톱: 각 호출부가 채우는 상세 레이아웃 */}
      <div className="hidden sm:grid sm:gap-3">
        <div className={framedVisual ? frameClass : `-mx-4 -mt-4 ${bleedClass}`}>{desktopVisual}</div>
        {desktopContent}
      </div>

      {desktopFooter ? <div className="hidden sm:block">{desktopFooter}</div> : null}
    </article>
  );
}
