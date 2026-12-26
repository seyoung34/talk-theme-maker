"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { MouseEvent } from "react";
import { FolderHeart, LayoutGrid, Sparkles, UserRound } from "lucide-react";
import { parseGalleryTab, type GalleryTab } from "@/components/template/GalleryTabs";
import { trackAiInteraction } from "@/lib/analytics/aiFunnel";
import { useAppChannel } from "./AppChannelProvider";
import { useAppBack } from "./useAppBack";
import { useKeyboardGeometry } from "./useKeyboardOpen";

const tabs: { id: GalleryTab | "account"; href: string; label: string; icon: typeof LayoutGrid }[] = [
  { id: "theme", href: "/template?tab=basic", label: "테마 템플릿", icon: LayoutGrid },
  { id: "ai", href: "/template?tab=ai", label: "AI 테마 생성", icon: Sparkles },
  { id: "personal", href: "/template?tab=personal", label: "내 템플릿", icon: FolderHeart },
  { id: "account", href: "/account", label: "마이", icon: UserRound },
];

/** 앱 하단 탭. 탭의 첫 화면에만 보이고 편집기·로그인·문의 작성 같은 안쪽 화면에서는 없다. */
export function AppTabBar() {
  const { isAndroidPlayApp } = useAppChannel();
  const pathname = usePathname();
  if (!isAndroidPlayApp || (pathname !== "/template" && pathname !== "/account")) return null;
  return <TabBar pathname={pathname} />;
}

function TabBar({ pathname }: { pathname: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const keyboard = useKeyboardGeometry();
  const active = pathname === "/account" ? "account" : parseGalleryTab(searchParams.get("tab"));

  // 다른 탭의 첫 화면에서 뒤로가면 앱이 바로 내려가지 않고 템플릿 탭을 거친다.
  useAppBack(active !== "theme", () => {
    if (pathname === "/template") window.history.replaceState(null, "", "/template?tab=basic");
    else router.replace("/template?tab=basic");
  });

  const select = (event: MouseEvent, tab: (typeof tabs)[number]) => {
    if (tab.id === active) {
      event.preventDefault();
      window.scrollTo({ top: 0 });
      return;
    }
    if (pathname !== "/template" || tab.id === "account") return;
    // 갤러리 안의 탭은 이미 불러온 화면이다. 서버를 거치지 않고 주소만 바꿔 바로 전환한다.
    event.preventDefault();
    trackAiInteraction("template_tab_changed", { tab: tab.id, from_tab: active as GalleryTab, method: event.detail === 0 ? "keyboard" : "click" });
    window.history.replaceState(null, "", tab.href);
    window.scrollTo({ top: 0 });
  };

  if (keyboard && active !== "ai") return null;
  return (
    <nav data-app-tab-bar="" style={keyboard ? { bottom: -keyboard.layoutShrink, visibility: "hidden" } : undefined} aria-label="앱 메뉴" className="fixed inset-x-0 bottom-0 z-40 grid h-14 grid-cols-4 border-t border-tt-line bg-tt-canvas">
      {tabs.map((tab) => {
        const selected = tab.id === active;
        const Icon = tab.icon;
        return (
          <Link key={tab.id} href={tab.href} replace aria-current={selected ? "page" : undefined} onClick={(event) => select(event, tab)} className={`flex min-w-0 flex-col items-center justify-center gap-0.5 text-xs focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-tt-focus-ring ${selected ? "font-bold text-tt-ink" : "font-medium text-tt-ink-muted"}`}>
            <Icon size={22} strokeWidth={selected ? 2.4 : 1.8} aria-hidden="true" />
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
