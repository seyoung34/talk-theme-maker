"use client";

import { useRouter } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { dismissTopLayer } from "@/lib/runtime/appBack";

const tabRoots = ["/template", "/account"];
const titles: Record<string, string> = {
  "/template": "템플릿",
  "/account": "마이",
  "/account/inquiries": "문의 내역",
  "/credits": "크레딧",
  "/guide": "이용 방법",
  "/notice": "공지사항",
  "/support": "고객지원·사업자 정보",
  "/terms": "이용약관",
  "/privacy": "개인정보 처리방침",
  "/refund": "환불 안내",
  "/copyright": "권리침해 신고",
  "/login": "",
};

/** 앱에서 `SiteHeader` 자리에 그린다. 탭 첫 화면은 제목만, 그 안쪽 화면은 뒤로가기와 제목을 보여 준다. */
export function AppTopBar({ currentPath = "", title }: { currentPath?: string; title?: string }) {
  const router = useRouter();
  const isTabRoot = tabRoots.includes(currentPath);
  const label = title ?? titles[currentPath] ?? "TalkTheme";
  const goBack = () => {
    // 문의 작성처럼 화면 안에서 열린 단계가 있으면 그것부터 닫는다. 휴대폰 뒤로가기와 같은 순서다.
    if (dismissTopLayer()) return;
    if (window.history.length > 1) router.back();
    else router.replace("/template");
  };

  return (
    <header data-app-top-bar="" className="sticky top-0 z-40 flex h-14 items-center border-b border-tt-line bg-tt-canvas px-1.5 text-tt-ink">
      {isTabRoot ? null : (
        <button type="button" aria-label="뒤로가기" onClick={goBack} className="grid size-11 shrink-0 place-items-center rounded-full focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-tt-focus-ring">
          <ChevronLeft size={24} aria-hidden="true" />
        </button>
      )}
      {/* 각 화면에 이미 h1이 있어 여기서는 제목 요소를 쓰지 않는다. */}
      <p className={`min-w-0 truncate font-bold tracking-[-0.02em] ${isTabRoot ? "px-3.5 text-xl" : "px-1 text-[17px]"}`}>{label}</p>
    </header>
  );
}
