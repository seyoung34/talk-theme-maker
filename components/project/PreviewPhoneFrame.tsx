import type { CSSProperties, ReactNode, Ref } from "react";
import type { ThemePlatform } from "@/lib/theme/types";

/** 편집기 폰의 크기. 부모 상자에 맞춘다. */
const editorSizeClassName = "w-[min(46.154cqh,100%)] max-h-[min(100%,calc(100dvh-100px))] [[data-mobile-scaled-preview]_&]:max-h-full max-w-full transition-[width] duration-[var(--tt-time-settle)] [transition-timing-function:var(--tt-ease-settle)] motion-reduce:transition-none";
// 위 폭과 같은 값을 310으로 나눈다. 안쪽 요소의 %는 기준이 달라 컨테이너 단위로 적는다.
const editorStyle = { "--phone-unit": "calc(min(46.154cqh, 100cqw) / 310)" } as CSSProperties;

/**
 * 갤러리 모달과 편집기가 함께 쓰는 폰. 바깥 상자(`data-preview-frame`)와 안쪽 화면(`data-preview-screen`)의 기하가 여기 한 곳에 있다.
 * 껍데기 치수는 폭 310px 폰을 기준으로 한 `--phone-unit`(기본 1px)의 배수다. 크기가 다른 두 폰이 같은 비율로 겹치도록, 그리는 쪽이 폭에 맞춰 이 값을 준다.
 *
 * factory의 기기 목업과 같은 껍데기. 안쪽 미리보기는 그대로 프로젝트 상태에서 풀어낸 값이다(프레임은 값에 관여하지 않는다).
 * 부모는 `[container-type:size]`여야 `cqh`로 높이에 맞춘 폭이 나온다. 플랫폼에 따라 달라지는 것은 안쪽 화면이고, 껍데기는 factory와 같다.
 */
export function PreviewPhoneFrame({ platform, children, frameRef, sizeClassName = editorSizeClassName, style = editorStyle }: {
  platform: ThemePlatform;
  children: ReactNode;
  /** 위치·크기를 재는 앵커. 안쪽 화면은 이 안의 `[data-preview-screen]`이다. */
  frameRef?: Ref<HTMLDivElement>;
  sizeClassName?: string;
  style?: CSSProperties;
}) {
  return (
    <div ref={frameRef} data-preview-frame={platform} className={`relative aspect-[1080/2340] ${sizeClassName}`} style={style}>
      {/* 테두리·베젤·그림자뿐인 순수 장식이라 보조기술에서 숨긴다. 안쪽 미리보기(아래 형제)는 숨기지 않는다. */}
      <div
        aria-hidden="true"
        className="preview-phone-shell pointer-events-none absolute inset-0"
      />
      <div data-preview-screen="" className="absolute inset-[calc(8*var(--phone-unit,1px))] overflow-hidden rounded-[calc(33*var(--phone-unit,1px))] border border-[#080a0c] bg-[#f4f5f7] shadow-[0_0_0_1px_#ffffff3d] [&>*]:h-full [&>*]:w-full">
        {children}
      </div>
    </div>
  );
}
