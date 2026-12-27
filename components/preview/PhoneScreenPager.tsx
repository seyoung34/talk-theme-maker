import type { ReactNode } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";

/**
 * 화면을 넘기는 좌우 버튼.
 *
 * 배경도 테두리도 두지 않는다. 화살표 자체가 바탕색과 충분히 대비되므로 판을 깔지 않아도 읽히고,
 * 프리뷰 옆에서 시선을 덜 가져간다. 보이는 것은 아이콘뿐이지만 클릭 영역은 32px(sm 이상 36px)이다.
 *
 * 판이 없으면 hover에 반응할 면도 없으므로 화살표를 제 방향으로 밀어 낸다. 색만 진해지는 것보다
 * "이쪽으로 넘어간다"가 분명하고, 누를 때는 살짝 줄여 hover가 없는 터치에서도 반응이 보이게 한다.
 */
const screenStepButtonClassName =
  "group grid size-11 shrink-0 place-items-center rounded-full text-[var(--color-on-surface-variant)] transition-colors hover:text-[var(--color-on-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-on-surface)] sm:size-9";

// 움직임을 싫어하는 사용자에게는 색 변화만 남긴다.
const screenStepIconClassName = "size-5 transition-transform duration-150 ease-out motion-safe:group-active:scale-90";

/** 폰 목업 좌우에 이전·다음 화살표를 둔다. 순환 순서는 부르는 쪽이 정한다. */
export function PhoneScreenPager({ onPrevious, onNext, className = "", children }: {
  onPrevious: () => void;
  onNext: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`flex items-center gap-2 sm:gap-3 ${className}`}>
      <button type="button" aria-label="이전 화면" className={screenStepButtonClassName} onClick={onPrevious}>
        <ArrowLeft className={`${screenStepIconClassName} motion-safe:group-hover:-translate-x-1`} strokeWidth={2.2} aria-hidden="true" />
      </button>
      {children}
      <button type="button" aria-label="다음 화면" className={screenStepButtonClassName} onClick={onNext}>
        <ArrowRight className={`${screenStepIconClassName} motion-safe:group-hover:translate-x-1`} strokeWidth={2.2} aria-hidden="true" />
      </button>
    </div>
  );
}
