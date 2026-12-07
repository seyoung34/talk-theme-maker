"use client";

import Link from "next/link";
import { useState, type MouseEvent } from "react";
import SiteHeader from "@/components/layout/SiteHeader";
import { trackAnalyticsEvent } from "@/lib/analytics/ga4";

const styles = [
  { name: "삐뚤빼뚤 손그림 강아지", image: "/images/ai-templates/handdrawn.webp", color: "#f6e9d8", bubble: "#f3d4a5" },
  { name: "포근한 색종이 고양이", image: "/images/ai-templates/paper.webp", color: "#e8eee1", bubble: "#d3e5c3" },
  { name: "픽셀 아트", image: "/images/ai-templates/pixel.webp", color: "#dfe7f2", bubble: "#c6d9f1" },
];

const faqs = [
  ["iOS와 Android 모두 지원하나요?", "네. iOS는 .ktheme, Android는 .apk 파일로 내보낼 수 있어요."],
  ["무료 내보내기는 언제 초기화되나요?", "로그인하면 매일 1회 무료로 내보낼 수 있으며, 한국 시간 자정에 초기화돼요."],
  ["AI로 만든 뒤 직접 수정할 수 있나요?", "네. 생성된 배경과 말풍선, 색상 등을 에디터에서 직접 수정할 수 있어요."],
  ["크레딧은 언제 사용하나요?", "AI 생성과 무료 횟수를 초과한 수정, 일일 무료 횟수를 초과한 내보내기에 사용해요. 추가 내보내기는 1크레딧이에요."],
];

function navigate(event: MouseEvent<HTMLAnchorElement>, destination: string) {
  const current = new URL(window.location.href);
  const query = new URLSearchParams();
  for (const key of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"]) {
    const value = current.searchParams.get(key);
    if (value) query.set(key, value);
  }
  if (query.size) {
    event.preventDefault();
    window.location.assign(`${destination}?${query}`);
  }
}

const wrap = "mx-auto max-w-7xl px-5 md:px-8";
const heading = "text-3xl font-bold leading-tight tracking-tight md:text-5xl";
const muted = "leading-7 text-[var(--color-on-surface-variant)]";
const button = "inline-flex min-h-11 items-center justify-center rounded-full px-6 py-3 text-sm font-bold transition focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--tt-ink)]";

export default function LandingClient() {
  const [selected, setSelected] = useState(0);
  const [platform, setPlatform] = useState<"iOS" | "Android">("iOS");
  const active = styles[selected];
  return (
    <main className="min-h-screen overflow-x-hidden break-keep bg-[var(--tt-canvas)] text-[var(--tt-ink)]">
      <SiteHeader />
      <section className={`${wrap} grid items-center gap-10 py-16 md:py-24 lg:min-h-[680px] lg:grid-cols-2 lg:gap-20`}>
        <div>
          <p className="mb-5 text-sm font-semibold tracking-[.12em] text-[var(--tt-ink-muted)]">YOUR THEME STUDIO</p>
          <h1 className="max-w-2xl text-[38px] font-bold leading-[1.18] tracking-[-.04em] md:text-[64px]">상상하던 카톡 테마, 말 한마디로 완성하세요.</h1>
          <p className={`mt-6 max-w-xl text-base md:text-lg ${muted}`}>AI로 초안을 만들고, 에디터에서 1px까지 다듬어 iOS와 Android에 바로 설치하세요.</p>
          <div className="mt-8 flex flex-wrap gap-2" aria-label="테마 스타일 선택">
            {styles.map((style, index) => <button key={style.name} type="button" aria-pressed={selected === index} onClick={() => setSelected(index)} className={`min-h-11 rounded-full border px-4 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 ${selected === index ? "border-[var(--tt-ink)] bg-[var(--tt-ink)] text-[var(--tt-on-ink)]" : "border-[var(--tt-line)] bg-[var(--tt-surface)]"}`}>{style.name}</button>)}
          </div>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/template" onClick={(event) => { navigate(event, "/template"); trackAnalyticsEvent("landing_primary_cta_clicked", { viewport_group: window.innerWidth >= 1024 ? "desktop" : "mobile", destination: "template" }); }} className={`${button} bg-[var(--tt-ink)] text-[var(--tt-on-ink)]`}>AI로 테마 만들기 →</Link>
            <Link href="/edit" onClick={(event) => navigate(event, "/edit")} className={`${button} border border-[var(--tt-line)] bg-[var(--tt-surface)]`}>직접 에디터 열기</Link>
          </div>
          <p className="mt-4 text-sm text-[var(--tt-ink-muted)]">가입 시 AI 1회 무료 생성 · 매일 무료 내보내기 1회</p>
        </div>
        <div className="flex min-h-[440px] items-center justify-center rounded-[32px] bg-[var(--tt-surface-quiet)] py-8 md:min-h-[600px]">
          <div data-testid="hero-mockup" aria-label={`${active.name} 테마 미리보기`} className="w-[245px] overflow-hidden rounded-[34px] border-[7px] border-[var(--tt-ink)] shadow-xl" style={{ backgroundColor: active.color }}>
            <div className="flex justify-between px-5 py-3 text-xs font-bold"><span>9:41</span><span>● ● ●</span></div>
            <div className="px-5 py-3 text-sm font-bold">〈　채팅</div>
            <div className="h-44 bg-cover bg-center" style={{ backgroundImage: `url(${active.image})` }} />
            <div className="flex h-36 flex-col gap-3 p-4 text-xs"><span className="self-start rounded-xl bg-[var(--tt-surface)] px-3 py-2">오늘도 좋은 하루!</span><span className="self-end rounded-xl px-3 py-2" style={{ backgroundColor: active.bubble }}>우리만의 테마야</span></div>
            <div className="flex justify-around bg-[var(--tt-surface)] p-4 text-xs">●　☏　▣　···</div>
          </div>
        </div>
      </section>

      <section className="border-t border-[var(--tt-line)] bg-[var(--tt-surface)]"><div className={`${wrap} py-20 md:py-28`}>
        <p className="mb-4 text-sm font-semibold text-[var(--tt-ink-muted)]">01 / AI THEME</p>
        <h2 className={heading}>배경부터 말풍선, 잠금화면까지 한 번에</h2>
        <p className={`mt-5 max-w-2xl ${muted}`}>프롬프트 한 줄과 참고 사진 최대 4장으로 배경, 말풍선, 탭 아이콘, 잠금화면과 배색을 함께 만들어요.</p>
        <div aria-label="AI 테마 생성 과정 예시" className="mt-10 grid gap-3 rounded-[24px] bg-[var(--tt-surface-quiet)] p-4 md:grid-cols-[1fr_auto_1.4fr] md:items-center md:p-7">
          <div className="rounded-2xl bg-[var(--tt-surface)] p-5"><p className="text-xs font-bold text-[var(--tt-ink-muted)]">PROMPT + PHOTO</p><p className="mt-3 font-bold">포근한 손그림 강아지 테마</p><p className="mt-4 text-sm text-[var(--tt-ink-muted)]">참고 사진 최대 4장</p></div>
          <span aria-hidden="true" className="text-center text-xl text-[var(--tt-ink-muted)]">→</span>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{["배경", "말풍선", "탭 아이콘", "잠금화면", "자동 배색"].map((label, index) => <div key={label} className="overflow-hidden rounded-xl bg-[var(--tt-surface)]"><div className="h-16 bg-cover bg-center" style={{ backgroundImage: `url(${styles[index % styles.length].image})` }} /><p className="px-3 py-2 text-xs font-bold">{label}</p></div>)}</div>
        </div>
        <div className="mt-10 grid gap-4 md:grid-cols-3">{[["사진 참고 지원", "반려동물, 그림, 좋아하는 색감을 참고해요."], ["기다리지 않는 작업", "완성된 요소부터 채워지고 다른 부분을 동시에 편집할 수 있어요."], ["부분 수정 2회 무료", "마음에 들지 않는 부분만 골라 다시 다듬어요."]].map(([title, body]) => <article key={title} className="border-t border-[var(--tt-line)] pt-6"><h3 className="text-lg font-bold">{title}</h3><p className={`mt-3 text-sm ${muted}`}>{body}</p></article>)}</div>
      </div></section>

      <section className={`${wrap} grid gap-10 py-20 md:py-28 lg:grid-cols-2 lg:items-center`}>
        <div><p className="mb-4 text-sm font-semibold text-[var(--tt-ink-muted)]">02 / ONE EDITOR</p><h2 className={heading}>한 번 만들면<br />iOS도 Android도</h2><p className={`mt-5 ${muted}`}>플랫폼을 전환하고 배경에 맞는 색을 추천받으세요. 친구 목록, 채팅방, 더보기, 잠금화면, 패스코드까지 다섯 화면을 실시간으로 확인할 수 있어요.</p></div>
        <div className="rounded-[28px] border border-[var(--tt-line)] bg-[var(--tt-surface)] p-8">
          <div className="flex gap-2" aria-label="플랫폼 선택">{(["iOS", "Android"] as const).map((item) => <button key={item} type="button" aria-pressed={platform === item} onClick={() => setPlatform(item)} className={`min-h-11 rounded-full px-6 font-bold ${platform === item ? "bg-[var(--tt-ink)] text-[var(--tt-on-ink)]" : "border border-[var(--tt-line)]"}`}>{item}</button>)}</div>
          <div className="mt-8 rounded-2xl bg-[var(--tt-surface-quiet)] p-8"><p className="text-sm text-[var(--tt-ink-muted)]">EXPORT FORMAT</p><p className="mt-3 text-3xl font-bold">{platform === "iOS" ? ".ktheme" : ".apk · 9패치"}</p><p className={`mt-4 text-sm ${muted}`}>같은 프로젝트에서 플랫폼에 맞는 테마 파일로 내보내요.</p></div>
        </div>
      </section>
      <section className="bg-[var(--tt-ink)] text-[var(--tt-on-ink)]"><div className={`${wrap} grid items-center gap-10 py-20 md:py-28 lg:grid-cols-2`}><div><p className="mb-4 text-sm font-semibold opacity-60">03 / MOBILE STUDIO</p><h2 className={heading}>PC 없이 폰에서도<br />1px까지</h2><div className="mt-6 space-y-4 text-base leading-7 opacity-80"><p>손에 익은 모바일 화면에서 스냅 시트를 열고 필요한 도구를 꺼내세요.</p><p>말풍선을 ±1px씩 조정하고, 완성한 테마를 내보내 바로 설치할 수 있어요.</p></div></div><div aria-label="모바일 편집 화면 예시" className="mx-auto w-full max-w-sm rounded-[28px] border border-[var(--tt-line)] bg-[var(--tt-surface)] p-4 text-[var(--tt-ink)] shadow-xl"><div className="rounded-2xl bg-[var(--tt-surface-quiet)] p-5"><p className="text-xs font-bold text-[var(--tt-ink-muted)]">미리보기</p><div className="mt-5 h-20 rounded-xl bg-cover bg-center" style={{ backgroundImage: "url(/images/ai-templates/handdrawn.webp)" }} /></div><div className="mt-3 rounded-2xl border border-[var(--tt-line)] p-5"><div className="mx-auto mb-4 h-1 w-10 rounded-full bg-[var(--tt-line)]" /><p className="font-bold">말풍선 크기</p><div className="mt-4 flex items-center justify-between text-sm"><span>여백 조정</span><span className="rounded-full bg-[var(--tt-surface-quiet)] px-4 py-3 font-bold">−　 1px　 +</span></div></div></div></div></section>
      <section className={`${wrap} py-20 md:py-28`}><p className="mb-4 text-sm font-semibold text-[var(--tt-ink-muted)]">04 / PRICING</p><h2 className={heading}>직접 만들고 내보내기는 매일 무료</h2><div className="mt-10 grid gap-4 md:grid-cols-2">
        {[["Free", "로그인 시", ["에디터와 템플릿 편집 무제한", "매일 무료 내보내기 1회 · 한국 시간 자정 초기화", "가입 시 무료 크레딧 1개 · AI 1회 체험"]], ["Credit Pack", "필요할 때만", ["AI 생성과 유료 수정", "무료 횟수 초과 내보내기 1크레딧", "구독 없이 필요한 만큼 단건 구매"]]].map(([title, subtitle, items]) => <article key={title as string} className="rounded-[24px] border border-[var(--tt-line)] bg-[var(--tt-surface)] p-8"><p className="text-sm text-[var(--tt-ink-muted)]">{subtitle}</p><h3 className="mt-2 text-2xl font-bold">{title}</h3><ul className="mt-6 space-y-3 text-sm leading-6">{(items as string[]).map(item => <li key={item}>✓　{item}</li>)}</ul></article>)}
      </div><div className="mt-6 flex flex-wrap gap-3">
        <Link href="/login" onClick={(event) => { navigate(event, "/login"); trackAnalyticsEvent("landing_signup_cta_clicked", { destination: "login" }); }} className={`${button} bg-[var(--tt-ink)] text-[var(--tt-on-ink)]`}>무료로 가입하기</Link>
        <Link href="/credits" onClick={(event) => navigate(event, "/credits")} className={`${button} border border-[var(--tt-line)] bg-[var(--tt-surface)]`}>크레딧 보기</Link>
      </div></section>
      <section className="border-t border-[var(--tt-line)] bg-[var(--tt-surface)]"><div className={`${wrap} max-w-4xl py-20 md:py-28`}><h2 className={heading}>자주 묻는 질문</h2><div className="mt-10">{faqs.map(([question, answer]) => <details key={question} className="group border-b border-[var(--tt-line)]"><summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-4 font-bold focus-visible:outline-2"><span>{question}</span><span aria-hidden="true" className="text-xl group-open:rotate-45">+</span></summary><p className={`pb-6 text-sm ${muted}`}>{answer}</p></details>)}</div><div className="pt-20 text-center"><h2 className={heading}>오늘 바로 내 카톡을 바꿔보세요</h2><Link href="/template" onClick={(event) => navigate(event, "/template")} className={`${button} mt-8 bg-[var(--tt-ink)] text-[var(--tt-on-ink)]`}>무료로 시작하기 →</Link></div></div></section>
    </main>
  );
}
