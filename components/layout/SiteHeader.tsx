"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import * as Popover from "@radix-ui/react-popover";
import { CircleUserRound, LayoutDashboard, LoaderCircle, LogIn, LogOut, UserRound, X } from "lucide-react";
import { clearInternalTraffic, markInternalTraffic } from "@/lib/analytics/ga4";
import type { SessionResponse } from "@/lib/billing/apiTypes";
import { readJsonResponse } from "@/lib/shared/api/http";
import { createClient } from "@/lib/supabase/client";

type SiteHeaderProps = { currentPath?: string };

/**
 * 텍스트 메뉴의 활성 표시.
 *
 * 채운 알약은 브랜드 색 면적이 커서 헤더에서 버튼처럼 읽힌다. 밑줄은 현재 위치만
 * 가리키고 나머지 배치를 흔들지 않는다. 밑줄은 border가 아니라 항상 자리를 차지하는
 * 가상 요소로 그려서, 활성/비활성 사이에 글자가 위아래로 밀리지 않게 한다.
 */
function navLinkClassName(active: boolean) {
  return [
    "relative inline-flex min-h-11 min-w-11 items-center justify-center rounded px-1.5 py-2 text-[10.5px] font-black transition",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)] sm:px-4 sm:text-sm",
    "after:absolute after:inset-x-1.5 after:bottom-1 after:h-[2.5px] after:rounded-full after:transition sm:after:inset-x-4",
    active ? "text-[var(--tt-ink)] after:bg-[var(--tt-ink)]" : "text-[var(--tt-link)] after:bg-transparent hover:text-[var(--tt-ink)] hover:after:bg-[var(--tt-line)]",
  ].join(" ");
}

export default function SiteHeader({ currentPath }: SiteHeaderProps) {
  const router = useRouter();
  const [session, setSession] = useState<SessionResponse | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/session", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("session request failed");
        return readJsonResponse<SessionResponse>(response);
      })
      .then((payload) => {
        if (!active) return;
        setSession(payload);
        // 내부 사용자의 권위 있는 기준은 admin_profiles다. 관리자 확인 기기는 이후 방문부터
        // 내부 트래픽으로 표시하되, 일반 사용자로 바뀌었거나 로그아웃한 기기는 표시를 지운다.
        // `/admin` 경로 자체는 세션 왕복보다 먼저 보내는 첫 page_view도 별도로 내부 표시한다.
        if (payload.isAdmin) markInternalTraffic();
        else clearInternalTraffic();
      })
      .catch(() => {
        if (active) {
          clearInternalTraffic();
          setSession({ user: null, isAdmin: false });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const openSignOutConfirm = () => {
    setIsOpen(false);
    setSignOutError(null);
    setShowSignOutConfirm(true);
  };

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
    clearInternalTraffic();
    setSession({ user: null, isAdmin: false });
    setShowSignOutConfirm(false);
    router.replace("/login");
    router.refresh();
  };

  const isAccountArea = currentPath === "/account" || currentPath === "/credits" || currentPath?.startsWith("/admin");
  // 목록과 상세를 모두 현재 위치로 표시한다.
  const isNoticeArea = Boolean(currentPath?.startsWith("/notice"));

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[var(--tt-line)]/80 bg-[var(--tt-header-glass)] backdrop-blur">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-1 px-3 py-2 sm:gap-3 sm:px-5 sm:py-3.5 md:px-8">
          {/* 좁은 화면에서도 상호명은 줄이지 않는다. 대신 자간을 좁혀 폭을 확보한다 */}
          <Link href="/" className="flex min-h-11 min-w-0 shrink items-center rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]">
            <p className="truncate text-[12px] font-extrabold uppercase tracking-[0.04em] text-[var(--tt-link)] sm:tracking-[0.18em]">Talk Theme</p>
          </Link>

          <nav className="flex shrink-0 items-center gap-0.5 sm:gap-2" aria-label="주요 메뉴">
            <Link href="/template" aria-current={currentPath === "/template" ? "page" : undefined} className={navLinkClassName(currentPath === "/template")}>
              테마 만들기
            </Link>

            <Link href="/guide" aria-label="가이드 문서" aria-current={currentPath === "/guide" ? "page" : undefined} className={navLinkClassName(currentPath === "/guide")}>
              <span className="sm:hidden">가이드</span><span className="hidden sm:inline">가이드 문서</span>
            </Link>

            {/*
              공지는 헤더에 둔다. 점검·정책 변경은 로그인 여부와 무관하게 모두가 봐야 하고,
              푸터는 /edit·/admin 에서 숨겨져 정작 편집 중에는 닿지 않는다.
              문의는 개인 기록이라 마이페이지와 푸터에 둔다.
            */}
            <Link href="/notice" aria-current={isNoticeArea ? "page" : undefined} className={navLinkClassName(isNoticeArea)}>
              공지사항
            </Link>

            <Popover.Root open={isOpen} onOpenChange={setIsOpen}>
              <Popover.Trigger asChild>
                <button type="button" className={`flex size-11 items-center justify-center rounded-full border transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)] ${isOpen || isAccountArea ? "border-[var(--tt-ink)] bg-[var(--tt-ink)] text-[var(--tt-on-ink)]" : "border-[var(--tt-line)] bg-[var(--tt-surface)] text-[var(--tt-link)] hover:border-[var(--tt-line-strong)]"}`} aria-label={session?.user ? "계정 메뉴 열기" : "로그인 메뉴 열기"} aria-expanded={isOpen}>
                  <CircleUserRound className="size-5 sm:size-[22px]" strokeWidth={2} aria-hidden="true" />
                </button>
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Content align="end" sideOffset={10} collisionPadding={16} className="radix-popover-content z-50 w-[min(260px,calc(100vw-32px))] overflow-hidden rounded-[20px] border border-[var(--tt-line)] bg-[var(--tt-surface)] shadow-tt-dialog outline-none sm:w-[min(300px,calc(100vw-40px))]" aria-label="계정 메뉴">
                  {session === null ? (
                    <div className="flex items-center gap-2 px-4 py-5 text-sm font-semibold text-[var(--tt-ink-muted)]" role="status"><LoaderCircle className="animate-spin text-[var(--tt-link)]" size={17} aria-hidden="true" />계정 확인 중</div>
                  ) : session.user ? (
                    <>
                      <div className="flex items-center gap-3 border-b border-[var(--tt-line)] bg-[var(--tt-surface-faint)] px-4 py-3.5">
                        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--tt-ink)] text-[var(--tt-on-ink)] shadow-[0_6px_14px_rgba(0,0,0,0.12)]">
                          <UserRound size={18} aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-extrabold text-[var(--tt-ink)]">{session.user.displayName || session.user.email || "사용자"}</p>
                          <p className="truncate text-xs font-semibold text-[var(--tt-ink-muted)]">{session.user.displayName && session.user.email ? session.user.email : "로그인한 계정"}</p>
                        </div>
                      </div>
                      <div className="p-2">
                        <PopoverLink href="/account" label="마이페이지" icon={<UserRound size={18} aria-hidden="true" />} active={currentPath === "/account"} onClick={() => setIsOpen(false)} />
                        {session.isAdmin ? <PopoverLink href="/admin" label="관리자 페이지" icon={<LayoutDashboard size={18} aria-hidden="true" />} active={Boolean(currentPath?.startsWith("/admin"))} onClick={() => setIsOpen(false)} /> : null}
                        <div className="my-1 border-t border-[var(--tt-line)]" />
                        <button type="button" className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-extrabold text-[var(--color-error)] transition hover:bg-[var(--color-error-container)] focus-visible:outline-2 focus-visible:outline-[var(--color-error)]" onClick={openSignOutConfirm}>
                          <LogOut size={18} aria-hidden="true" />로그아웃
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="p-3">
                      <div className="px-1 pb-3 pt-1"><p className="text-sm font-extrabold text-[var(--tt-ink)]">로그인이 필요해요</p><p className="mt-1 text-xs font-semibold leading-5 text-[var(--tt-ink-muted)]">크레딧과 Export 이력을 계정에서 관리하세요.</p></div>
                      <Link href={currentPath && currentPath !== "/login" ? `/login?returnTo=${encodeURIComponent(currentPath)}` : "/login"} aria-current={currentPath === "/login" ? "page" : undefined} className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--tt-ink)] px-3 text-sm font-extrabold text-[var(--tt-on-ink)] shadow-[0_10px_22px_rgba(0,0,0,0.12)] transition hover:bg-[var(--tt-ink-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]" onClick={(event) => { setIsOpen(false); if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || window.location.pathname === "/login") return; event.preventDefault(); const target = `${window.location.pathname}${window.location.search}${window.location.hash}`; router.push(`/login?returnTo=${encodeURIComponent(target)}`); }}>
                        <LogIn size={18} aria-hidden="true" />로그인 / 회원가입
                      </Link>
                    </div>
                  )}
                  <Popover.Arrow className="fill-[var(--tt-surface)]" width={14} height={7} />
                </Popover.Content>
              </Popover.Portal>
            </Popover.Root>
          </nav>
        </div>
      </header>

      <Dialog.Root open={showSignOutConfirm} onOpenChange={(open) => { if (!isSigningOut) setShowSignOutConfirm(open); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="radix-dialog-overlay fixed inset-0 z-[60] bg-[var(--tt-scrim)]" />
          <Dialog.Content className="radix-dialog-content fixed left-1/2 top-1/2 z-[61] w-[calc(100%-40px)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-[20px] border border-[var(--color-outline-variant)] bg-[var(--tt-surface)] p-5 shadow-tt-dialog outline-none" onOpenAutoFocus={(event) => { if (isSigningOut) event.preventDefault(); }} onEscapeKeyDown={(event) => { if (isSigningOut) event.preventDefault(); }} onPointerDownOutside={(event) => { if (isSigningOut) event.preventDefault(); }}>
            <span className="mb-4 grid size-10 place-items-center rounded-xl bg-[var(--color-surface-low)]"><LogOut size={20} aria-hidden="true" /></span>
            <Dialog.Title className="text-xl font-extrabold">로그아웃할까요?</Dialog.Title>
            <Dialog.Description className="mt-2 text-sm font-semibold leading-6 text-[var(--color-on-surface-variant)]">이 기기에서 로그아웃합니다. 크레딧과 Export 이력은 계정에 보관됩니다.</Dialog.Description>
            {signOutError ? <p className="mt-3 rounded-xl bg-[var(--color-error-container)] px-3 py-2 text-xs font-bold text-[var(--color-on-error-container)]" role="alert">{signOutError}</p> : null}
            <div className="mt-5 grid grid-cols-2 gap-2">
              <Dialog.Close asChild><button type="button" className="min-h-11 rounded-xl border border-[var(--color-outline-variant)] px-4 py-2.5 text-sm font-extrabold focus-visible:outline-2 focus-visible:outline-[var(--tt-focus-ring)] disabled:opacity-55" disabled={isSigningOut}>취소</button></Dialog.Close>
              <button type="button" className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--color-inverse-surface)] px-4 py-2.5 text-sm font-extrabold text-[var(--color-inverse-on-surface)] focus-visible:outline-2 focus-visible:outline-[var(--tt-focus-ring)] disabled:opacity-55" onClick={() => void signOut()} disabled={isSigningOut}>{isSigningOut ? <><LoaderCircle className="animate-spin" size={17} aria-hidden="true" />처리 중</> : "로그아웃"}</button>
            </div>
            <Dialog.Close asChild><button type="button" className="absolute right-3 top-3 grid size-9 place-items-center rounded-lg text-[var(--color-on-surface-variant)] hover:bg-[var(--color-surface-low)] focus-visible:outline-2 focus-visible:outline-[var(--tt-focus-ring)] disabled:hidden" aria-label="닫기" disabled={isSigningOut}><X size={18} aria-hidden="true" /></button></Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

function PopoverLink({ href, label, icon, active, onClick }: { href: string; label: string; icon: React.ReactNode; active: boolean; onClick: () => void }) {
  return <Link href={href} aria-current={active ? "page" : undefined} className={`flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-extrabold transition focus-visible:outline-2 focus-visible:outline-[var(--tt-focus-ring)] ${active ? "bg-[var(--tt-surface-quiet)] text-[var(--tt-ink)]" : "text-[var(--tt-ink-soft)] hover:bg-[var(--tt-surface-faint)] hover:text-[var(--tt-ink)]"}`} onClick={onClick}>{icon}{label}</Link>;
}
