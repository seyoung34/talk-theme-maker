"use client";
import { BillingLink } from "@/components/runtime/BillingLink";

import * as Popover from "@radix-ui/react-popover";
import { CircleHelp } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { trackAiInteraction } from "@/lib/analytics/aiFunnel";
import { fetchAiEngineConfig, type AiEngineConfig } from "@/lib/theme/engineResult/client";

type Billing = AiEngineConfig["billing"];

export function AiBillingPopover({ billing, revision = false, fetchOnOpen = false, context = "edit" }: { billing?: Billing; revision?: boolean; fetchOnOpen?: boolean; context?: "template" | "edit" }) {
  const [loaded, setLoaded] = useState<Billing>();
  const [loading, setLoading] = useState(false);
  const current = fetchOnOpen ? loaded : billing;
  return <Popover.Root onOpenChange={(open) => {
    const report = (credits?: number) => trackAiInteraction("ai_billing_popover_opened", { context, revision, ...(credits === undefined ? {} : { credits_remaining: credits }) });
    if (open && !fetchOnOpen) report(current?.credits);
    if (open && fetchOnOpen) {
      setLoading(true);
      void fetchAiEngineConfig().then((config) => { setLoaded(config.billing); report(config.billing?.credits); }).catch(() => { setLoaded(null); report(); }).finally(() => setLoading(false));
    }
  }}>
    <Popover.Trigger asChild><button type="button" aria-label="크레딧 및 사용 안내" className="grid size-11 shrink-0 place-items-center rounded-full text-tt-ink-soft hover:bg-tt-surface-quiet focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring"><CircleHelp size={17} aria-hidden="true" /></button></Popover.Trigger>
    <Popover.Portal><Popover.Content side="top" align="end" sideOffset={8} collisionPadding={16} aria-label="크레딧 및 사용 안내" className="z-[120] w-[min(280px,calc(100vw-32px))] rounded-2xl border border-tt-line bg-tt-surface p-4 text-sm text-tt-ink shadow-tt-dialog outline-none">
      <p className="font-bold">크레딧 및 사용 안내</p>
      {context === "template" && <p className="mt-2 text-xs leading-5 text-tt-ink-soft">“달빛 아래 잠든 토끼”처럼 주제를 적거나 참고 사진을 첨부하세요. 그림체는 스타일 카드에서 고를 수 있어요.</p>}
      {current ? <div className="mt-3 grid gap-1 text-xs leading-5"><p>보유 {current.credits}크레딧</p><p>{revision ? current.freeRevisionsRemaining === null ? "수정 비용 확인 중" : current.freeRevisionsRemaining > 0 ? `무료 수정 ${current.freeRevisionsRemaining}회 남음` : `수정 예상 ${current.revisionCost}크레딧` : `생성 예상 ${current.generateCost}크레딧`}</p></div> : <p className="mt-3 text-xs">{loading ? "크레딧 확인 중" : "크레딧 정보를 확인할 수 없어요."}</p>}
      <p className="mt-3 text-xs leading-5 text-tt-ink-soft">{revision ? "실패한 수정은 자동 환불, 일부만 바뀐 경우는 차감돼요. " : "생성 실패 시 예약된 크레딧은 자동 환불돼요. "}내보내기는 매일 1회 무료이며, 추가 내보내기는 1크레딧이에요.</p>
      <BillingLink href="/credits?entry=ai_popover" className="mt-3 inline-block text-xs font-semibold underline">크레딧 충전</BillingLink>
    </Popover.Content></Popover.Portal>
  </Popover.Root>;
}
