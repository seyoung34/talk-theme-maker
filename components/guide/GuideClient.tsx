"use client";

import Link from "next/link";
import { useAppChannel } from "@/components/runtime/AppChannelProvider";
import { OfficialHelpLink } from "./OfficialHelpLink";
import { AppGuideView } from "@/components/guide/AppGuideView";

import { useEffect, useRef, useState } from "react";
import * as Tabs from "@radix-ui/react-tabs";
import { AlertTriangle, Apple, Check, ChevronRight, Smartphone } from "lucide-react";
import { editingSteps, guideContent, isGuidePlatform, type EasyStep, type GuidePlatform, type GuideSection } from "@/lib/guide/content";
import { EasyStepMediaFrame } from "@/components/guide/EasyStepMedia";
import { trackAnalyticsEvent } from "@/lib/analytics/ga4";

type GuideClientProps = {
  initialPlatform: GuidePlatform;
};

export default function GuideClient({ initialPlatform }: GuideClientProps) {
  const { isAndroidPlayApp } = useAppChannel();
  return isAndroidPlayApp ? <AppGuideView /> : <WebGuideClient initialPlatform={initialPlatform} />;
}
function WebGuideClient({ initialPlatform }: GuideClientProps) {
  const [platform, setPlatform] = useState<GuidePlatform>(initialPlatform);

  useEffect(() => {
    function syncLocation() {
      const hash = window.location.hash;
      const target = hash === "#ios-troubleshooting" ? "ios" : hash === "#android-troubleshooting" ? "android" : null;
      const url = new URL(window.location.href);
      const query = url.searchParams.get("platform") ?? undefined;
      if (target && target !== query) {
        url.searchParams.set("platform", target);
        window.history.replaceState(window.history.state, "", url);
      }
      setPlatform(target ?? (isGuidePlatform(query) ? query : initialPlatform));
      if (target) requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView());
    }
    syncLocation();
    window.addEventListener("hashchange", syncLocation);
    window.addEventListener("popstate", syncLocation);
    return () => {
      window.removeEventListener("hashchange", syncLocation);
      window.removeEventListener("popstate", syncLocation);
    };
  }, [initialPlatform]);
  useEffect(() => {
    trackAnalyticsEvent("install_guide_viewed", { platform });
  }, [platform]);

  const selectPlatform = (value: string) => {
    if (!isGuidePlatform(value) || value === platform) return;
    setPlatform(value);
    // 바로 목차를 눌러도 새 기기 쿼리 뒤에 해시가 붙도록 주소를 동기적으로 갱신해요.
    window.history.pushState(null, "", `/guide?platform=${value}`);
  };

  return (
    <>
      <header className="grid gap-3 border-b border-tt-line pb-6">
        <h1 className="tt-h1 text-tt-ink">카카오톡 테마 만들기 가이드</h1>
        <p className="text-sm leading-6 text-tt-ink-soft [word-break:keep-all]">
          사진 한 장으로 테마를 꾸며요. 아이폰은 .ktheme, 갤럭시는 APK로 받아요.
          <br />로그인하면 하루 1회 무료로 내보낼 수 있어요.
        </p>
        <GuideActions platform={platform} source="hero" />
        <div role="group" aria-label="적용 기기 선택" className="mt-2 flex items-center gap-1 text-sm">
          <span className="mr-2 text-tt-ink-soft">적용 기기</span>
          {(["android", "ios"] as const).map((value) => (
            <button key={value} type="button" aria-pressed={platform === value}
              onClick={() => selectPlatform(value)}
              className="min-h-11 rounded-full border border-tt-line px-4 font-semibold aria-pressed:bg-tt-ink aria-pressed:text-tt-on-ink">
              {value === "ios" ? "아이폰" : "갤럭시"}
            </button>
          ))}
          <a href="#step-7" className="ml-2 underline underline-offset-4">적용 방법</a>
        </div>
      </header>
      <div className="xl:grid xl:grid-cols-[210px_minmax(0,1fr)] xl:gap-10">
        <GuideToc platform={platform} />
        <div className="min-w-0">
          <h2 className="mt-6 text-xl font-bold">테마 꾸미기</h2>
          <EasyGuide platform={platform} steps={editingSteps} />
          <GuideActions platform={platform} source="step_6" />
          <Tabs.Root value={platform} onValueChange={selectPlatform} className="mt-10">
            <h2 className="mb-3 text-xl font-bold">기기별 파일 만들기와 적용</h2>
            <Tabs.List className="grid max-w-sm grid-cols-2 rounded-full border border-tt-line bg-tt-surface-quiet p-1" aria-label="가이드 플랫폼 선택">
              <PlatformTab value="android" label="Android" icon={<Smartphone size={17} aria-hidden="true" />} />
              <PlatformTab value="ios" label="iOS" icon={<Apple size={17} aria-hidden="true" />} />
            </Tabs.List>
            {(["android", "ios"] as const).map((value) => (
              <Tabs.Content key={value} value={value} forceMount hidden={platform !== value} className="data-[state=inactive]:hidden">
                <EasyGuide active={platform === value} steps={guideContent[value].fileSteps} offset={editingSteps.length} platform={value} />
                <PlatformManual platform={value} active={platform === value} />
              </Tabs.Content>
            ))}
          </Tabs.Root>
          <GuideActions platform={platform} source="footer" />
        </div>
      </div>
    </>
  );
}

type GuideActionSource = "hero" | "step_1" | "step_6" | "footer";

function trackGuideAction(source: GuideActionSource, destination: "template" | "edit", platform: GuidePlatform) {
  trackAnalyticsEvent("growth_cta_clicked", {
    page_type: "guide", page_key: "guide", cta: `${source}_${destination}`, platform,
  });
}

function GuideActions({ source, platform }: { source: GuideActionSource; platform: GuidePlatform }) {
  return (
    <div className={`flex flex-wrap gap-2 text-sm font-semibold ${source === "hero" ? "" : "mt-5"}`}>
      <a href="/template" className="rounded-full bg-tt-ink px-5 py-3 text-tt-on-ink"
        onClick={() => trackGuideAction(source, "template", platform)}>테마 만들기</a>
      <a href="/edit" className="rounded-full border border-tt-line px-5 py-3 hover:bg-tt-surface-quiet"
        onClick={() => trackGuideAction(source, "edit", platform)}>편집기 열기</a>
    </div>
  );
}

function PlatformTab({ value, label, icon }: { value: GuidePlatform; label: string; icon: React.ReactNode }) {
  return (
    <Tabs.Trigger
      value={value}
      className="flex min-h-12 items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold text-[var(--tt-ink-soft)] transition data-[state=active]:bg-[var(--tt-link)] data-[state=active]:text-tt-on-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--tt-focus-ring)]"
    >
      {icon}{label}
    </Tabs.Trigger>
  );
}

function GuideToc({ platform }: { platform: GuidePlatform }) {
  const guide = guideContent[platform];
  const steps = [...editingSteps, ...guide.fileSteps];
  const listRef = useRef<HTMLOListElement>(null);
  const activeId = useActiveSection([...steps.map((_, index) => `step-${index + 1}`), ...guide.sections.map((section) => section.id)]);

  // 가로로 눕힌 목차에서는 지금 읽는 항목이 화면 밖으로 밀린다. 페이지는 건드리지 않고 목차만 옆으로 민다.
  useEffect(() => {
    const list = listRef.current;
    const link = activeId ? list?.querySelector<HTMLElement>(`a[href="#${activeId}"]`) : null;
    if (!list || !link || list.scrollWidth <= list.clientWidth) return;
    const listRect = list.getBoundingClientRect();
    const linkRect = link.getBoundingClientRect();
    const left = list.scrollLeft + linkRect.left - listRect.left - (listRect.width - linkRect.width) / 2;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    list.scrollTo?.({ left, behavior: reduced ? "auto" : "smooth" });
  }, [activeId]);

  return (
    <nav className="sticky top-[60px] z-20 -mx-5 mb-2 bg-[var(--tt-canvas)] px-5 py-2 md:-mx-8 md:px-8 xl:static xl:mx-0 xl:p-0 xl:mb-0" aria-label={`${guide.label} 가이드 목차`}>
      {/*
        넓은 화면에서는 스크롤을 따라오게 붙이고, 좁은 화면에서는 가로로 눕혀 옆으로 넘긴다.
        좁은 화면에서 세로로 세우면 목차만 한 화면을 채워 정작 내용이 아래로 밀린다.
      */}
      <div className="flex items-center xl:block xl:sticky xl:top-[88px]">
        <a href="#step-7" className="mr-2 shrink-0 border-r border-tt-line py-3 pr-3 text-xs font-bold xl:hidden">
          {platform === "ios" ? "아이폰" : "갤럭시"} 적용
        </a>
        <ol ref={listRef} className="flex gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden xl:grid xl:gap-0.5 xl:overflow-visible xl:pb-0">
          {steps.map((step, index) => (
            <li key={step.title} className="shrink-0 xl:shrink">
              <TocLink href={`#step-${index + 1}`} index={`${index + 1}`} label={step.title} active={activeId === `step-${index + 1}`} />
            </li>
          ))}
          {guide.sections.map((section) => (
            <li key={section.id} className="shrink-0 xl:shrink">
              {/* 문서 항목은 번호 대신 점을 둔다. 스텝처럼 순서대로 따라 하는 것이 아니기 때문이다. */}
              <TocLink href={`#${section.id}`} index="·" label={section.title} active={activeId === section.id} />
            </li>
          ))}
        </ol>
      </div>
    </nav>
  );
}

/** 화면 위쪽을 지난 마지막 구역. 목차에서 지금 위치를 표시하는 데만 쓴다. */
function useActiveSection(ids: string[]) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const key = ids.join(",");
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const passed = key.split(",").filter((id) => {
        const element = document.getElementById(id);
        return element ? element.getBoundingClientRect().top <= 160 : false;
      });
      setActiveId(passed.at(-1) ?? key.split(",")[0] ?? null);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [key]);
  return activeId;
}

function TocLink({ href, index, label, active }: { href: string; index: string; label: string; active: boolean }) {
  return (
    <a
      href={href}
      aria-current={active ? "location" : undefined}
      className={`flex min-h-11 items-center gap-2 whitespace-nowrap rounded-tt-control px-2.5 py-2 text-[13px] transition-colors hover:bg-tt-surface-quiet hover:text-tt-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)] xl:min-h-10 xl:whitespace-normal ${active ? "bg-tt-surface-quiet font-semibold text-tt-ink" : "font-medium text-tt-ink-soft"}`}
    >
      <span className="w-3 shrink-0 text-center tt-numeric tt-caption text-tt-ink-muted">{index}</span>
      {label}
    </a>
  );
}

function EasyGuide({ active = true, steps, offset = 0, platform }: { active?: boolean; steps: EasyStep[]; offset?: number; platform: GuidePlatform }) {
  return (
    <div className="pt-8">
      <ol start={offset + 1} className="grid gap-5">
        {steps.map((step, index) => (
          <EasyStepCard active={active} key={step.title} step={step} index={index + offset} platform={platform} />
        ))}
      </ol>
    </div>
  );
}

function EasyStepCard({ active, step, index, platform }: { active: boolean; step: EasyStep; index: number; platform: GuidePlatform }) {
  // `scroll-mt`가 필요하다. 사이트 헤더가 상단에 붙어 있어 그냥 이동하면 제목이 그 아래로 숨는다.
  return (
    <li id={active ? `step-${index + 1}` : undefined} className={`${index === editingSteps.length ? "scroll-mt-72 xl:scroll-mt-60" : "scroll-mt-36 xl:scroll-mt-24"} overflow-hidden rounded-[18px] border border-[var(--tt-line)] bg-tt-surface`}>
      {/*
        가로 2단이 아니라 세로로 쌓는다. 편집기 화면을 절반 폭 칸에 넣으면 1920으로 찍은 자료가
        698px로 줄어(2.75배 버림) 슬롯 이름 같은 작은 글자를 읽을 수 없다. 세로로 쌓으면 같은
        자료가 카드 폭을 그대로 쓴다.

        곁들여 좁은 화면 문제도 사라진다. 예전 구조는 카드가 768px에서 2단이 되는데 자료는
        1024px까지 세로(9:16)라, 그 사이 구간에서 세로 영상이 좁은 칸에 들어가 카드 높이가
        800px을 넘었다. 단이 하나면 두 기준이 어긋날 자리가 없다.
      */}
      <div className="flex flex-col gap-2 p-5 sm:p-7">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-full bg-[var(--tt-link)] text-sm font-black text-tt-on-ink">{index + 1}</span>
          <h3 className="text-lg font-black tracking-[-0.01em] text-[var(--color-on-background)] sm:text-xl">{step.title}</h3>
        </div>
        {step.hardStep ? (
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-[var(--tt-surface-quiet)] px-3 py-1 tt-caption font-black text-[var(--tt-ink-soft)]"><AlertTriangle size={12} aria-hidden="true" />가장 헷갈리는 곳</span>
        ) : null}
        <p className="text-sm font-semibold leading-6 text-[var(--color-on-surface-variant)]">
          {index === 0 && <><a href="/template" className="underline underline-offset-4"
            onClick={() => trackGuideAction("step_1", "template", platform)}>테마 만들기</a>를 열면 </>}
          {step.caption}{step.officialHelp && <> <OfficialHelpLink /></>}
        </p>
      </div>

      {/* 자료는 화면 높이에 맞춰 줄어들 수 있어 카드보다 좁아진다. 남는 자리를 띠로 채워 가운데 정렬이 의도로 보이게 한다. */}
      {step.media ? (
        <div className="border-y border-[var(--tt-line)] bg-[var(--tt-surface-quiet)] px-5 py-5 sm:px-7 sm:py-6">
          <EasyStepMediaFrame step={step} label={`${index < editingSteps.length ? "공통" : guideContent[platform].label} ${step.title} 화면`} />
        </div>
      ) : null}

      {step.actions?.length ? (
        <ol className="grid max-w-3xl gap-2 p-5 sm:p-7">
          {step.actions.map((action, actionIndex) => (
            <li key={action} className="grid grid-cols-[20px_minmax(0,1fr)] items-start gap-2.5">
              <span className="mt-0.5 grid size-5 place-items-center rounded-full bg-[var(--tt-surface-quiet)] tt-numeric tt-caption font-bold text-[var(--tt-link)]">{actionIndex + 1}</span>
              <span className="text-sm font-medium leading-6 text-[var(--color-on-surface-variant)]">{action}</span>
            </li>
          ))}
        </ol>
      ) : null}

      {/*
        심화 내용은 접어서 그 스텝 안에 둔다.

        펼쳐 두면 8스텝 전체가 무거워져 "그대로 따라 하면 된다"는 인상이 깨지고, 아래 상세 문서로만
        보내면 문맥에서 멀어져 못 찾는다. 막힌 사람은 지금 보고 있는 스텝에서 찾기 때문이다.

        `<details>`를 쓰는 이유는 상태를 직접 들지 않기 위해서다. 브라우저가 여닫기를 맡고,
        스크린리더도 접힌 채로 제목을 읽어 준다.
      */}
      {step.details?.length ? (
        <div className="grid gap-2 px-5 pb-5 sm:px-7 sm:pb-7">
          {step.details.map((detail) => (
            <details key={detail.title} className="group max-w-3xl rounded-2xl border border-[var(--tt-line)] bg-[var(--tt-surface-faint)] px-4 py-3">
              <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-black text-[var(--tt-link)] marker:content-['']">
                <ChevronRight size={15} aria-hidden="true" className="shrink-0 transition group-open:rotate-90" />
                {detail.title}
              </summary>
              <p className="mt-2 pl-[23px] text-sm font-medium leading-6 text-[var(--color-on-surface-variant)]">{detail.body}</p>
              {detail.media ? <div className="mt-3"><EasyStepMediaFrame step={detail} label={`${detail.title} 화면`} /></div> : null}
            </details>
          ))}
        </div>
      ) : null}
    </li>
  );
}

function PlatformManual({ platform, active }: { platform: GuidePlatform; active: boolean }) {
  const guide = guideContent[platform];

  return (
    <div className="pt-7">
      <div id={active ? "guide-document" : undefined} className="scroll-mt-36 border-t border-tt-line pt-7 xl:scroll-mt-24">
        <div className="min-w-0 divide-y divide-[var(--tt-line)]">
          {guide.sections.map((section) => <GuideSectionBlock key={section.id} section={section} />)}
          <nav className="flex flex-wrap gap-5 pt-6 font-bold underline underline-offset-4">
            <Link href="/guide/iphone-ktheme">아이폰 .ktheme 적용 방법</Link>
            <Link href="/guide/galaxy-apk">갤럭시 APK 설치와 적용 방법</Link>
          </nav>
        </div>
      </div>
    </div>
  );
}

function GuideSectionBlock({ section }: { section: GuideSection }) {
  return (
    <section id={section.id} className="scroll-mt-36 xl:scroll-mt-24 py-9 first:pt-2 sm:py-12" aria-labelledby={`${section.id}-title`}>
      <div>
        <div className="min-w-0">
          <h3 id={`${section.id}-title`} className="text-2xl font-black tracking-[-0.02em] text-[var(--color-on-background)] sm:text-[28px]">{section.title}</h3>
          <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-[var(--color-on-surface-variant)]">{section.summary}</p>

          {section.steps ? (
            <ol className="mt-7 grid gap-0 border-y border-[var(--tt-line)]">
              {section.steps.map((step, index) => (
                <li key={step.title} className="grid grid-cols-[32px_minmax(0,1fr)] gap-3 border-b border-[var(--tt-line)] py-4 last:border-b-0 sm:grid-cols-[40px_150px_minmax(0,1fr)] sm:gap-4">
                  <span className="grid size-7 place-items-center rounded-full bg-[var(--tt-link)] tt-numeric tt-caption font-bold text-tt-on-ink">{String(index + 1).padStart(2, "0")}</span>
                  <strong className="pt-1 text-sm font-extrabold text-[var(--color-on-background)]">{step.title}</strong>
                  <div className="col-start-2 text-sm font-medium leading-6 text-[var(--color-on-surface-variant)] sm:col-start-3">
                    <p>{step.body}{step.officialHelp && <> <OfficialHelpLink /></>}</p>
                    {step.note ? <p className="mt-1.5 flex items-start gap-1.5 tt-caption font-bold text-[var(--tt-link)]"><Check className="mt-0.5 shrink-0" size={14} aria-hidden="true" />{step.note}</p> : null}
                  </div>
                </li>
              ))}
            </ol>
          ) : null}

        </div>
      </div>
    </section>
  );
}
