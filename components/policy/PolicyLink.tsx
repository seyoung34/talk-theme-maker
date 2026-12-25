"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useAppChannel } from "@/components/runtime/AppChannelProvider";
import type { PolicyDocument } from "@/lib/policies/documents";

const PolicySheetBody = dynamic(() => import("./PolicySheetBody"), { loading: () => <p role="status" className="py-10 text-center text-sm text-tt-ink-muted">불러오는 중</p> });
const titles: Record<PolicyDocument["slug"], string> = { terms: "이용약관", privacy: "개인정보 처리방침", refund: "환불 안내", support: "고객지원·사업자 정보", copyright: "권리침해 신고" };

/**
 * 입력하던 화면을 떠나지 않고 정책을 여는 링크.
 *
 * 웹은 새 탭으로 연다. 앱 WebView에는 새 탭이 없어 같은 화면이 바뀌고 입력하던 내용이 사라지므로 시트로 보여 준다.
 */
export function PolicyLink({ slug, className, children }: { slug: PolicyDocument["slug"]; className?: string; children: ReactNode }) {
  const { isAndroidPlayApp } = useAppChannel();
  const [open, setOpen] = useState(false);
  if (!isAndroidPlayApp) return <Link href={`/${slug}`} target="_blank" rel="noopener noreferrer" className={className}>{children}</Link>;
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild><button type="button" className={className}>{children}</button></Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="radix-dialog-overlay fixed inset-0 z-[130] bg-[var(--tt-scrim)]" />
        <Dialog.Content aria-describedby={undefined} className="fixed inset-x-0 bottom-0 z-[131] grid h-[calc(var(--tt-dvh)*0.92)] grid-rows-[auto_minmax(0,1fr)] overflow-hidden rounded-t-[18px] bg-tt-canvas text-left text-tt-ink shadow-tt-dialog outline-none">
          <div className="flex items-center justify-between border-b border-tt-line py-1.5 pl-5 pr-2">
            <Dialog.Title className="text-lg font-bold">{titles[slug]}</Dialog.Title>
            <Dialog.Close asChild><button type="button" aria-label="닫기" className="grid size-11 place-items-center rounded-full text-tt-ink-muted"><X size={20} aria-hidden="true" /></button></Dialog.Close>
          </div>
          <div className="overflow-y-auto overscroll-contain px-4 py-4"><PolicySheetBody slug={slug} /></div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
