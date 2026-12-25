"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { LoaderCircle, X } from "lucide-react";
import { useAppChannel } from "@/components/runtime/AppChannelProvider";
import { createClient } from "@/lib/supabase/client";
import { clearAiAssetCache } from "@/lib/theme/engineResult/assetCache";
import { getPersistenceNotice } from "@/lib/theme/project/persistenceNotice";

/** 로그아웃 확인. 웹 헤더의 계정 메뉴와 앱의 마이 화면이 함께 쓴다. */
export default function SignOutDialog({ open, onOpenChange, onSignedOut }: { open: boolean; onOpenChange: (open: boolean) => void; onSignedOut?: () => void }) {
  const { channel } = useAppChannel();
  const router = useRouter();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  const signOut = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    const supabase = createClient();
    const { error } = await supabase.auth.signOut();
    if (error) {
      setIsSigningOut(false);
      setSignOutError("로그아웃하지 못했습니다. 잠시 후 다시 시도해 주세요.");
      return;
    }
    await clearAiAssetCache();
    onSignedOut?.();
    onOpenChange(false);
    router.replace("/login");
    router.refresh();
  };

  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!isSigningOut) { setSignOutError(null); onOpenChange(next); } }}>
      <Dialog.Portal>
        <Dialog.Overlay className="radix-dialog-overlay fixed inset-0 z-[60] bg-[var(--tt-scrim)]" />
        <Dialog.Content className="radix-dialog-content fixed left-1/2 top-1/2 z-[61] w-[calc(100%-40px)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-[var(--tt-radius-panel)] border border-[var(--color-outline-variant)] bg-[var(--tt-surface)] p-5 shadow-tt-dialog outline-none" onOpenAutoFocus={(event) => { if (isSigningOut) event.preventDefault(); }} onEscapeKeyDown={(event) => { if (isSigningOut) event.preventDefault(); }} onPointerDownOutside={(event) => { if (isSigningOut) event.preventDefault(); }}>
          <Dialog.Title className="text-xl font-extrabold">로그아웃할까요?</Dialog.Title>
          <Dialog.Description className="mt-2 text-sm font-semibold leading-6 text-[var(--color-on-surface-variant)]">{getPersistenceNotice(channel).signOut}</Dialog.Description>
          {signOutError ? <p className="mt-3 rounded-xl bg-[var(--color-error-container)] px-3 py-2 text-xs font-bold text-[var(--color-on-error-container)]" role="alert">{signOutError}</p> : null}
          <div className="mt-5 grid grid-cols-2 gap-2">
            <Dialog.Close asChild><button type="button" className="min-h-11 rounded-xl border border-[var(--color-outline-variant)] px-4 py-2.5 text-sm font-extrabold focus-visible:outline-2 focus-visible:outline-[var(--tt-focus-ring)] disabled:opacity-55" disabled={isSigningOut}>취소</button></Dialog.Close>
            <button type="button" className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--color-inverse-surface)] px-4 py-2.5 text-sm font-extrabold text-[var(--color-inverse-on-surface)] focus-visible:outline-2 focus-visible:outline-[var(--tt-focus-ring)] disabled:opacity-55" onClick={() => void signOut()} disabled={isSigningOut}>{isSigningOut ? <><LoaderCircle className="animate-spin" size={17} aria-hidden="true" />처리 중</> : "로그아웃"}</button>
          </div>
          <Dialog.Close asChild><button type="button" className="absolute right-2 top-2 grid size-11 place-items-center rounded-lg text-[var(--color-on-surface-variant)] hover:bg-[var(--color-surface-low)] focus-visible:outline-2 focus-visible:outline-[var(--tt-focus-ring)] disabled:hidden" aria-label="닫기" disabled={isSigningOut}><X size={18} aria-hidden="true" /></button></Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
