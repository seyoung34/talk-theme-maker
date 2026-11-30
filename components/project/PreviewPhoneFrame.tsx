import type { ReactNode } from "react";
import type { ThemePlatform } from "@/lib/theme/types";

/**
 * factory의 기기 목업과 같은 껍데기. 안쪽 미리보기는 그대로 프로젝트 상태에서 풀어낸 값이다(프레임은 값에 관여하지 않는다).
 * 부모는 `[container-type:size]`여야 `cqh`로 높이에 맞춘 폭이 나온다. 플랫폼에 따라 달라지는 것은 안쪽 화면이고, 껍데기는 factory와 같다.
 */
export function PreviewPhoneFrame({ platform, children }: { platform: ThemePlatform; children: ReactNode }) {
  return (
    <div
      data-preview-frame={platform}
      className="relative aspect-[1080/2340] w-[min(46.154cqh,100%)] max-h-full max-w-full rounded-[42px] border-2 border-[#818a95] bg-[linear-gradient(145deg,#d7dbe0_0%,#737c87_10%,#20252b_21%,#353c45_78%,#b5bbc2_100%)] p-[6px] shadow-[0_20px_42px_#17233430,0_3px_8px_#10182038,inset_0_1px_1px_#ffffffa6,inset_0_0_0_2px_#090b0d]"
    >
      <div className="h-full w-full overflow-hidden rounded-[33px] border border-[#080a0c] bg-[#f4f5f7] [&>*]:h-full [&>*]:w-full">
        {children}
      </div>
    </div>
  );
}
