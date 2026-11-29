import type { ReactNode } from "react";

/** A device shell around the live preview; its contents still resolve from the project. */
export function PreviewPhoneFrame({ children }: { children: ReactNode }) {
  return (
    <div className="relative aspect-[1080/2340] w-[min(46.154cqh,100%)] max-h-full max-w-full rounded-[42px] border-2 border-[#818a95] bg-[linear-gradient(145deg,#d7dbe0_0%,#737c87_10%,#20252b_21%,#353c45_78%,#b5bbc2_100%)] p-[6px] shadow-[0_20px_42px_#17233430,0_3px_8px_#10182038,inset_0_1px_1px_#ffffffa6,inset_0_0_0_2px_#090b0d]">
      <div className="h-full w-full overflow-hidden rounded-[33px] border border-[#080a0c] bg-[#f4f5f7]">
        {children}
      </div>
    </div>
  );
}
