import type { ReactNode } from "react";
import type { ThemePlatform } from "@/lib/theme/types";

/**
 * factory의 기기 목업과 같은 껍데기. 안쪽 미리보기는 그대로 프로젝트 상태에서 풀어낸 값이다(프레임은 값에 관여하지 않는다).
 * 부모는 `[container-type:size]`여야 `cqh`로 높이에 맞춘 폭이 나온다. 플랫폼에 따라 달라지는 것은 안쪽 화면이고, 껍데기는 factory와 같다.
 */
export function PreviewPhoneFrame({ platform, children }: { platform: ThemePlatform; children: ReactNode }) {
  return (
    <div data-preview-frame={platform} className="relative aspect-[1080/2340] w-[min(46.154cqh,100%)] max-h-[min(100%,calc(100dvh-100px))] [[data-mobile-scaled-preview]_&]:max-h-full max-w-full transition-[width] duration-[var(--tt-time-settle)] [transition-timing-function:var(--tt-ease-settle)] motion-reduce:transition-none">
      {/* 테두리·베젤·그림자뿐인 순수 장식이라 보조기술에서 숨긴다. 안쪽 미리보기(아래 형제)는 숨기지 않는다. */}
      <div
        aria-hidden="true"
        className="preview-phone-shell pointer-events-none absolute inset-0"
      />
      <div className="absolute inset-[8px] overflow-hidden rounded-[33px] border border-[#080a0c] bg-[#f4f5f7] shadow-[0_0_0_1px_#ffffff3d] [&>*]:h-full [&>*]:w-full">
        {children}
      </div>
    </div>
  );
}
