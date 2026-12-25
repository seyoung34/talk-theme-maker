"use client";
import Link from "next/link";
import type { ComponentProps } from "react";
import { useAppChannel } from "./AppChannelProvider";
export function BillingLink(props: ComponentProps<typeof Link>) {
  const { allowExternalBilling } = useAppChannel();
  return allowExternalBilling ? <Link {...props} /> : <span className="text-xs font-semibold">크레딧 충전은 준비 중이에요</span>;
}
