"use client";
import { useAppChannel } from "@/components/runtime/AppChannelProvider";

import Link from "next/link";
import { useState, type MouseEvent } from "react";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import SiteHeader from "@/components/layout/SiteHeader";
import { trackAnalyticsEvent } from "@/lib/analytics/ga4";

const themeExamples = [
  { src: "/landing/character_mockup.webp", label: "캐릭터 테마" },
  { src: "/landing/couple_mockup.webp", label: "연인 테마" },
  { src: "/landing/pet_mockup.webp", label: "반려동물 테마" },
];

const steps = [
  { title: "선택", body: "템플릿을 고르거나 AI로 만들어요." },
  { title: "편집", body: "사진과 색상, 말풍선을 바꿔요." },
  { title: "미리보기", body: "친구 목록과 채팅방을 확인해요." },
  { title: "다운로드", body: "Android APK나 iOS ktheme 파일로 받아요." },
];

const primaryButton =
  "tt-press inline-flex min-h-12 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-[var(--tt-ink)] px-7 text-base font-bold text-[var(--tt-on-ink)] transition-colors hover:bg-[var(--tt-ink-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]";
const sectionTitle = "text-balance text-[24px] font-bold leading-tight tracking-[-0.02em] sm:text-[36px]";

export default function LandingClient() {
  const { isAndroidPlayApp } = useAppChannel();
  return isAndroidPlayApp ? <><SiteHeader /><main className="mx-auto grid max-w-xl gap-6 p-8"><h1>나만의 테마 만들기</h1><p>템플릿을 고르고 테마를 편집한 뒤 내 계정에 저장해요.</p><Link href="/template">테마 만들기</Link></main></> : <WebLandingClient />;
}
function WebLandingClient() {
  // 한국어를 어절 단위로 끊어 좁은 화면에서도 낱글자 단위로 잘리지 않게 한다.
  return (
    <main className="relative min-h-screen overflow-x-hidden break-keep bg-[var(--tt-canvas)] text-[var(--color-on-background)]">
      <SiteHeader />

      <section className="mx-auto grid w-full max-w-6xl items-center gap-8 px-5 py-8 md:px-8 md:py-12 lg:min-h-[calc(100svh-73px)] lg:grid-cols-2 lg:gap-12">
        <div className="text-center lg:text-left">
          <h1 className="text-[34px] font-bold leading-[1.2] tracking-[-0.03em] text-[var(--color-on-background)] sm:text-[52px] lg:text-[60px]">
            {/* 화면 폭에 따라 끊기는 위치가 달라지지 않도록 두 줄로 고정한다. */}
            <span className="block">내 사진으로 만드는</span>
            {" "}
            <span className="block">카톡 테마</span>
          </h1>
          <p className="mt-3 text-[15px] leading-7 text-[var(--color-on-surface-variant)] sm:mt-5 sm:text-[17px]">
            사진을 넣거나 AI로 시작하세요.
          </p>
          <div className="mt-6 hidden lg:block">
            <HeroActions viewportGroup="desktop" />
          </div>
          <div className="mt-5 lg:hidden">
            <HeroActions viewportGroup="mobile" />
          </div>
        </div>
        <ThemeImage
          theme={themeExamples[0]}
          testId="hero-mockup"
          priority
          // 표시 폭은 모바일 min(52vw, 220px), md 이상 320px이다.
          sizes="(min-width: 768px) 320px, 52vw"
          className="mx-auto w-[min(52vw,220px)] md:w-[320px]"
        />
      </section>

      <ShowcaseSection />
      <FlowSection />
      <SignupOfferSection />
    </main>
  );
}

function ThemeImage({ theme, sizes, className, priority = false, testId }: {
  theme: (typeof themeExamples)[number];
  sizes: string;
  className: string;
  priority?: boolean;
  testId?: string;
}) {
  return (
    <img
      data-testid={testId}
      src={theme.src}
      srcSet={`${theme.src.replace(".webp", "@464.webp")} 464w, ${theme.src} 712w`}
      sizes={sizes}
      alt={`${theme.label} 적용 예시`}
      width={712}
      height={1412}
      // 첫 화면 이미지는 LCP 후보라 우선순위를 올리고, 나머지는 필요할 때 받는다.
      fetchPriority={priority ? "high" : undefined}
      loading={priority ? undefined : "lazy"}
      decoding="async"
      className={`h-auto ${className}`}
    />
  );
}

function ShowcaseSection() {
  // 좁은 화면에서는 이전·다음 버튼으로 한 장씩 넘긴다. 자동으로 움직이지 않는다.
  const [slide, setSlide] = useState(0);
  const lastSlide = themeExamples.length - 1;
  const stepButton = "grid size-11 place-items-center rounded-full border border-[var(--tt-line)] bg-[var(--tt-surface)] text-[var(--tt-link)] transition-colors hover:bg-[var(--tt-surface-quiet)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]";

  return (
    <section className="mx-auto max-w-6xl py-10 md:py-16" aria-labelledby="landing-examples-title">
      <h2 id="landing-examples-title" className={`px-5 text-center md:px-8 ${sectionTitle}`}>테마 예시</h2>
      <div className="mt-6 overflow-hidden px-5 sm:mt-10 sm:px-8">
        {/* transform은 CSS 변수로 넘겨 sm 이상에서 Tailwind 클래스로 되돌린다(인라인 style은 미디어쿼리가 안 먹는다). */}
        <div
          className="flex translate-x-[var(--slide)] transition-transform duration-[var(--tt-duration-panel)] ease-[var(--tt-ease-layout)] motion-reduce:transition-none sm:grid sm:translate-x-0 sm:grid-cols-3 sm:gap-8 sm:transition-none"
          style={{ ["--slide" as string]: `-${slide * 100}%` }}
        >
          {themeExamples.map((theme) => (
            <figure key={theme.label} className="flex w-full shrink-0 flex-col items-center sm:w-auto sm:shrink">
              <ThemeImage theme={theme} sizes="(min-width: 640px) 260px, 60vw" className="w-[min(60vw,260px)] sm:w-full sm:max-w-[260px]" />
              <figcaption className="mt-4 text-[15px] font-semibold text-[var(--color-on-surface)]">{theme.label}</figcaption>
            </figure>
          ))}
        </div>
      </div>

      <div className="mt-3 flex items-center justify-center gap-4 sm:hidden">
        <button type="button" aria-label="이전 테마 보기" onClick={() => setSlide((current) => (current === 0 ? lastSlide : current - 1))} className={stepButton}>
          <ChevronLeft className="size-5" aria-hidden="true" />
        </button>
        <span className="tt-numeric min-w-10 text-center text-sm font-semibold text-[var(--tt-ink-soft)]" aria-live="polite">
          {slide + 1} / {themeExamples.length}
        </span>
        <button type="button" aria-label="다음 테마 보기" onClick={() => setSlide((current) => (current === lastSlide ? 0 : current + 1))} className={stepButton}>
          <ChevronRight className="size-5" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}

function FlowSection() {
  return (
    <section className="mx-auto max-w-6xl px-5 py-10 md:px-8 md:py-16" aria-labelledby="landing-flow-title">
      <h2 id="landing-flow-title" className={`text-center ${sectionTitle}`}>만드는 순서</h2>
      <ol className="mt-6 grid border-t border-[var(--tt-line)] sm:mt-10 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((step, index) => (
          <li key={step.title} className="flex gap-3 border-b border-[var(--tt-line)] py-4 sm:pr-6 lg:border-b-0">
            <span aria-hidden="true" className="tt-numeric w-5 shrink-0 text-base font-semibold leading-6 text-[var(--tt-ink-muted)]">{index + 1}</span>
            <div className="min-w-0">
              <h3 className="text-base font-bold leading-6">{step.title}</h3>
              <p className="mt-0.5 text-sm leading-6 text-[var(--color-on-surface-variant)]">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function HeroActions({ viewportGroup }: { viewportGroup: "mobile" | "desktop" }) {
  return (
    <div className="flex flex-col items-center gap-1 lg:flex-row lg:gap-5">
      <Link
        href="/template"
        onClick={(event) => {
          preserveUtmNavigation(event);
          trackAnalyticsEvent("landing_primary_cta_clicked", { viewport_group: viewportGroup, destination: "template" });
        }}
        className={`${primaryButton} w-full max-w-xs lg:w-auto`}
      >
        무료로 시작하기
        <ArrowRight className="size-4" aria-hidden="true" />
      </Link>
      <Link
        href="/guide"
        onClick={(event) => preserveUtmNavigation(event, "/guide")}
        className="inline-flex min-h-11 items-center px-2 text-[15px] font-semibold text-[var(--tt-link)] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]"
      >
        만드는 법 보기
      </Link>
    </div>
  );
}

/**
 * `/r/*`가 첫 랜딩에서 붙인 UTM을 다음 화면까지 이어 간다.
 * 현재 주소를 새로 만들기 때문에 외부 브라우저 안내에서도 같은 유입 정보를 유지할 수 있다.
 */
function preserveUtmNavigation(event: MouseEvent<HTMLAnchorElement>, destination = "/template") {
  if (typeof window === "undefined") return;
  const current = new URL(window.location.href);
  const query = new URLSearchParams();
  for (const key of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"]) {
    const value = current.searchParams.get(key);
    if (value) query.set(key, value);
  }
  const value = query.toString();
  if (!value) return;
  event.preventDefault();
  const target = new URL(destination, window.location.origin);
  query.forEach((entry, key) => target.searchParams.set(key, entry));
  window.location.assign(`${target.pathname}${target.search}${target.hash}`);
}

/** 가입 혜택은 이 섹션 한 곳에서만 안내한다. */
function SignupOfferSection() {
  return (
    <section className="mx-auto flex max-w-3xl flex-col items-center px-5 pb-16 pt-10 text-center md:px-8 md:pb-24 md:pt-16" aria-labelledby="landing-offer-title">
      <h2 id="landing-offer-title" className={sectionTitle}>
        가입하면 크레딧 1개,
        <br />
        테마 파일은 매일 1회 무료
      </h2>
      <p className="mt-3 max-w-xl text-[15px] leading-7 text-[var(--color-on-surface-variant)]">
        무료 횟수는 한국 시간 자정에 초기화돼요. 추가 내보내기와 AI 생성에는 크레딧을 사용해요.
      </p>
      <Link
        href="/login?returnTo=%2F"
        onClick={(event) => {
          preserveUtmNavigation(event, "/login?returnTo=%2F");
          trackAnalyticsEvent("landing_signup_cta_clicked", { destination: "login" });
        }}
        className={`${primaryButton} mt-6 w-full max-w-sm px-4 text-[15px] sm:w-auto sm:px-7 sm:text-base`}
      >
        무료로 가입하고 크레딧 1개 받기
      </Link>
      <div className="mt-2 flex flex-wrap justify-center gap-x-6">
        <Link href="/credits" onClick={(event) => preserveUtmNavigation(event, "/credits")} className="inline-flex min-h-[44px] items-center text-sm font-semibold text-[var(--tt-link)] underline underline-offset-4">가격 보기</Link>
        <Link href="/edit" onClick={(event) => preserveUtmNavigation(event, "/edit")} className="inline-flex min-h-[44px] items-center text-sm font-semibold text-[var(--tt-link)] underline underline-offset-4">직접 에디터 열기</Link>
      </div>
      <div className="mt-8 w-full max-w-xl border-t border-[var(--tt-line)] text-left">
        <details className="border-b border-[var(--tt-line)] pb-4 pt-1">
          <summary className="flex min-h-[44px] cursor-pointer items-center font-semibold">AI로 만든 테마도 직접 수정할 수 있나요?</summary>
          <p className="mt-3 text-sm leading-6">네. 프롬프트와 참고 사진으로 생성하는 동안에도 편집할 수 있고, 사진·색상·말풍선 등은 에디터에서 직접 무료로 수정할 수 있어요.</p>
        </details>
        <details className="border-b border-[var(--tt-line)] pb-4 pt-1">
          <summary className="flex min-h-[44px] cursor-pointer items-center font-semibold">AI로 어디까지 바꿀 수 있나요?</summary>
          <p className="mt-3 text-sm leading-6">캐릭터·상대·배경·탭 아이콘·프로필·잠금화면 6가지를 AI로 생성할 수 있고, 다크 테마도 지원해요.</p>
        </details>
        <details className="border-b border-[var(--tt-line)] pb-4 pt-1">
          <summary className="flex min-h-[44px] cursor-pointer items-center font-semibold">무료 내보내기는 언제 초기화되나요?</summary>
          <p className="mt-3 text-sm leading-6">로그인 시 매일 1회 무료이며 한국 시간 자정에 초기화돼요.</p>
        </details>
      </div>
    </section>
  );
}
