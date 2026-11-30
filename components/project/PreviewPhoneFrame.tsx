import type { ReactNode } from "react";
import type { ThemePlatform } from "@/lib/theme/types";

/**
 * factory의 기기 목업과 같은 껍데기. 안쪽 미리보기는 그대로 프로젝트 상태에서 풀어낸 값이다(프레임은 값에 관여하지 않는다).
 * 부모는 `[container-type:size]`여야 `cqh`로 높이에 맞춘 폭이 나온다. 부모가 `overflow-hidden`이라 그림자가 잘려 네모난 얼룩이 생기지 않도록, 높이에 약 12px씩 여백을 남기고 그림자도 작게 쓴다(폭은 미리보기 글자가 줄바꿈되지 않도록 꽉 채운다)(factory 원본은 overflow가 열려 있어 더 크다). 플랫폼에 따라 달라지는 것은 안쪽 화면이고, 껍데기는 factory와 같다.
 */
export function PreviewPhoneFrame({ platform, children }: { platform: ThemePlatform; children: ReactNode }) {
  return (
    <div data-preview-frame={platform} className="relative aspect-[1080/2340] w-[min(calc(46.154cqh-11px),100%)] max-h-full max-w-full">
      {/* 테두리·베젤·그림자뿐인 순수 장식이라 보조기술에서 숨긴다. 안쪽 미리보기(아래 형제)는 숨기지 않는다. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[42px] border-2 border-[#818a95] bg-[linear-gradient(145deg,#d7dbe0_0%,#737c87_10%,#20252b_21%,#353c45_78%,#b5bbc2_100%)] shadow-[0_8px_12px_#17233424,0_2px_4px_#10182030,inset_0_1px_1px_#ffffffa6,inset_0_0_0_2px_#090b0d]"
      />
      <div className="absolute inset-[8px] overflow-hidden rounded-[33px] border border-[#080a0c] bg-[#f4f5f7] [&>*]:h-full [&>*]:w-full">
        {children}
      </div>
    </div>
  );
}
