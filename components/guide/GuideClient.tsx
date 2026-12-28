"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { AppGuideView } from "@/components/guide/AppGuideView";
import { EasyStepMediaFrame } from "@/components/guide/EasyStepMedia";
import { OfficialHelpLink } from "@/components/guide/OfficialHelpLink";
import { useAppChannel } from "@/components/runtime/AppChannelProvider";
import { editingSteps, guideContent, isGuidePlatform, type EasyStep, type GuidePlatform, type GuideShot } from "@/lib/guide/content";
import { PlatformIcon } from "@/components/common/PlatformIcon";
import { trackAnalyticsEvent } from "@/lib/analytics/ga4";

const platforms = ["android", "ios"] as const;
const deviceName: Record<GuidePlatform, string> = { android: "갤럭시", ios: "아이폰" };

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]";
const sectionTitle = "text-[28px] font-bold leading-9 lg:text-[32px] lg:leading-tight";
const textLink = `underline decoration-tt-line-strong underline-offset-4 hover:decoration-current ${focusRing}`;

type SelectPlatform = (platform: GuidePlatform) => void;

type GuideClientProps = {
  initialPlatform: GuidePlatform;
};

export default function GuideClient({ initialPlatform }: GuideClientProps) {
  const { isAndroidPlayApp } = useAppChannel();
  return isAndroidPlayApp ? <div className="min-h-screen bg-[var(--tt-canvas)] px-5 py-8"><AppGuideView /></div> : <WebGuideClient initialPlatform={initialPlatform} />;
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
    // 딥링크가 초기 기기를 바꾸는 동안에는 실제로 보여 줄 기기만 기록한다.
    if (window.location.hash === "#ios-troubleshooting" && platform !== "ios") return;
    if (window.location.hash === "#android-troubleshooting" && platform !== "android") return;
    trackAnalyticsEvent("install_guide_viewed", { platform });
  }, [platform]);

  const selectPlatform = (value: GuidePlatform) => {
    if (value === platform) return;
    setPlatform(value);
    const url = new URL(window.location.href);
    url.searchParams.set("platform", value);
    url.hash = "";
    window.history.replaceState(window.history.state, "", url);
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-5 pb-20 [word-break:keep-all] md:px-8 lg:grid lg:grid-cols-[232px_minmax(0,1fr)] lg:gap-x-20 lg:pb-28">
      <header className="pt-9 lg:col-start-2 lg:pt-20">
        <h1 className="text-[30px] font-bold leading-[1.25] lg:text-[44px]">카카오톡 테마 만드는 방법</h1>
        <p className="mt-2.5 text-[15px] leading-6 text-tt-ink-soft lg:mt-4 lg:text-lg lg:leading-7">사진 한 장이면 돼요. 로그인하면 하루 1회 무료예요.</p>
        <StartLinks source="hero" platform={platform} />
      </header>

      <GuideIndex platform={platform} onSelect={selectPlatform} />

      <div className="min-w-0 lg:col-start-2">
        <section aria-labelledby="edit-title" className="pt-16 lg:pt-24">
          <h2 id="edit-title" className={sectionTitle}>테마 꾸미기</h2>
          <StepList steps={editingSteps} platform={platform} />
          <a href="/template" className={`mt-6 inline-flex min-h-11 items-center font-medium ${textLink}`}
            onClick={() => trackGuideAction("step_6", "template", platform)}>내 테마 만들기</a>
        </section>

        <section aria-labelledby="apply-title" className="pt-16 lg:pt-24">
          <h2 id="apply-title" className={sectionTitle}>내 폰에 적용하기</h2>
          <DeviceSwitch platform={platform} onSelect={selectPlatform} className="mt-5" />
          {/* 두 기기 본문을 모두 서버에서 그리고 고르지 않은 쪽만 숨긴다. */}
          {platforms.map((value) => (
            <div key={value} hidden={platform !== value}>
              <StepList platform={value} steps={guideContent[value].fileSteps} offset={editingSteps.length} active={platform === value} />
              <Troubleshooting platform={value} />
            </div>
          ))}
        </section>

        <div className="mt-14 lg:mt-20">
          <StartLinks source="footer" platform={platform} />
        </div>
      </div>
    </div>
  );
}

type GuideActionSource = "hero" | "step_1" | "step_6" | "footer";

function trackGuideAction(source: GuideActionSource, destination: "template" | "edit", platform: GuidePlatform) {
  trackAnalyticsEvent("growth_cta_clicked", {
    page_type: "guide", page_key: "guide", cta: `${source}_${destination}`, platform,
  });
}

function StartLinks({ source, platform }: { source: "hero" | "footer"; platform: GuidePlatform }) {
  return (
    <div className="mt-6 flex items-center gap-6 text-base font-semibold">
      <a href="/template" onClick={() => trackGuideAction(source, "template", platform)} className={`inline-flex min-h-12 flex-1 items-center justify-center rounded-[8px] bg-tt-ink px-7 text-tt-on-ink sm:flex-none ${focusRing}`}>테마 만들기</a>
      <a href="/edit" onClick={() => trackGuideAction(source, "edit", platform)} className={`inline-flex min-h-12 items-center ${textLink}`}>편집기 열기</a>
    </div>
  );
}

function DeviceSwitch({ platform, onSelect, className = "" }: { platform: GuidePlatform; onSelect: SelectPlatform; className?: string }) {
  return (
    <div role="group" aria-label="적용할 기기" className={`relative flex gap-6 border-b border-tt-line ${className}`}>
      <span aria-hidden="true" className={`absolute -bottom-px h-0.5 w-20 bg-tt-ink motion-safe:transition-transform motion-safe:duration-150 ${platform === "ios" ? "translate-x-26" : ""}`} />
      {platforms.map((value) => (
        <button key={value} type="button" aria-pressed={platform === value} onClick={() => onSelect(value)}
          className={`inline-flex min-h-12 w-20 items-center justify-center gap-1.5 text-base text-tt-ink-muted hover:text-tt-ink aria-pressed:font-semibold! aria-pressed:text-tt-ink ${focusRing}`}>
          <PlatformIcon platform={value} />{deviceName[value]}
        </button>
      ))}
    </div>
  );
}

/** 좁은 화면에서는 첫 화면의 한눈 요약, 넓은 화면에서는 따라오는 목차로 쓴다. */
function GuideIndex({ platform, onSelect }: { platform: GuidePlatform; onSelect: SelectPlatform }) {
  const { fileSteps, sections } = guideContent[platform];
  const groups = [
    { label: "꾸미기", items: editingSteps.map((step, index) => ({ id: `step-${index + 1}`, mark: index + 1, title: step.title })) },
    {
      label: `${deviceName[platform]}에 적용`,
      items: fileSteps.map((step, index) => ({ id: `step-${editingSteps.length + index + 1}`, mark: editingSteps.length + index + 1, title: step.title })),
    },
  ];
  const activeId = useActiveSection([...groups.flatMap((group) => group.items), ...sections].map((item) => item.id).join(","));

  return (
    <nav aria-label="가이드 목차" className="mt-7 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:mt-0 lg:pt-20">
      <div className="lg:sticky lg:top-24">
        <DeviceSwitch platform={platform} onSelect={onSelect} />
        {groups.map((group) => (
          <div key={group.label} className="mt-4 lg:mt-6">
            <p className="text-[13px] font-semibold leading-6">{group.label}</p>
            <ul>
              {group.items.map((item) => (
                <li key={item.id}>
                  <a href={`#${item.id}`} aria-current={activeId === item.id ? "location" : undefined}
                    className={`grid min-h-11 grid-cols-[24px_1fr] items-center text-[15px] text-tt-ink-soft hover:text-tt-ink lg:min-h-9 lg:text-sm lg:aria-[current]:font-semibold lg:aria-[current]:text-tt-ink ${focusRing}`}>
                    <span className="tabular-nums text-tt-ink-muted">{item.mark}</span>{item.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {sections.map((section) => (
          <a key={section.id} href={`#${section.id}`} aria-current={activeId === section.id ? "location" : undefined}
            className={`mt-2 flex min-h-11 items-center text-[13px] font-semibold lg:mt-4 lg:min-h-9 ${focusRing}`}>{section.title}</a>
        ))}
      </div>
    </nav>
  );
}

/** 화면 위쪽 20%를 지난 마지막 구역. 문서 끝에서는 마지막 구역이다. 넓은 화면 목차에서 지금 위치를 표시하는 데만 쓴다. */
function useActiveSection(ids: string) {
  const [activeId, setActiveId] = useState<string | null>(null);
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const order = ids.split(",");
    const passed = new Set<string>();
    const update = () => {
      // 큰 화면에서는 문서 끝까지 내려도 마지막 구역이 위쪽 20%에 닿지 않는다.
      const atEnd = window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      setActiveId((atEnd ? order.at(-1) : order.findLast((id) => passed.has(id))) ?? null);
    };
    // 판정 영역을 위로 길게 늘려, 이미 지나간 구역도 모두 들어와 있게 한다. 맨 위로 건너뛰면 저절로 비워진다.
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) passed.add(entry.target.id);
        else passed.delete(entry.target.id);
      }
      update();
    }, { rootMargin: "100000px 0px -80% 0px" });
    for (const id of order) {
      const element = document.getElementById(id);
      if (element) observer.observe(element);
    }
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [ids]);
  return activeId;
}

function StepList({ platform, steps, offset = 0, active = true }: { platform: GuidePlatform; steps: EasyStep[]; offset?: number; active?: boolean }) {
  return (
    <ol start={offset + 1} className="mt-8 grid gap-16 lg:mt-10 lg:gap-24">
      {steps.map((step, index) => <Step platform={platform} key={step.title} step={step} number={offset + index + 1} active={active} />)}
    </ol>
  );
}

function Step({ platform, step, number, active }: { platform: GuidePlatform; step: EasyStep; number: number; active: boolean }) {
  const isEditing = number <= editingSteps.length;
  // 휴대폰 화면만 있는 단계는 넓은 화면에서 글과 나란히 둔다. 세로 자료가 폭을 비워 두지 않는다.
  const portraitOnly = Boolean(step.media && !step.mobileMedia);
  return (
    <li id={active ? `step-${number}` : undefined} className="scroll-mt-20 lg:scroll-mt-28">
      <div className={portraitOnly ? "lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:grid-rows-[auto_1fr] lg:gap-x-16" : undefined}>
        <div>
          <span aria-hidden="true" className="block text-[32px] font-light leading-none tabular-nums text-tt-ink-muted lg:text-[40px]">{number}</span>
          <h3 className="mt-3 text-xl font-semibold leading-7 lg:mt-4 lg:text-2xl lg:leading-8">{step.title}</h3>
          <p className="mt-2 max-w-[640px] text-base leading-[1.65] text-tt-ink-soft">
            {number === 1 && <><a href="/template" onClick={() => trackGuideAction("step_1", "template", platform)} className={textLink}>테마 만들기</a>를 열어 </>}
            {step.caption}{step.officialHelp && <> <OfficialHelpLink /></>}
          </p>
        </div>
        {step.media && <Media step={step} label={`${step.title} 화면`} className={portraitOnly ? "lg:col-start-2 lg:row-span-2 lg:row-start-1" : "lg:mt-8"} />}
        {step.shots && <Shots shots={step.shots} />}
        {!isEditing && step.actions && <div className="mt-6"><Actions items={step.actions} /></div>}
      </div>
      {(isEditing && step.actions) || step.details ? (
        <div className="mt-6 divide-y divide-tt-line border-y border-tt-line lg:mt-8">
          {isEditing && step.actions && <Disclosure title="순서대로 따라 하기"><Actions items={step.actions} /></Disclosure>}
          {step.details?.map((detail) => (
            <Disclosure key={detail.title} title={detail.title}>
              <p className="max-w-[640px]">{detail.body}</p>
              {detail.media && <Media step={detail} label={`${detail.title} 화면`} className="lg:mt-6" />}
            </Disclosure>
          ))}
        </div>
      ) : null}
    </li>
  );
}

function Media({ step, label, className = "" }: { step: Pick<EasyStep, "media" | "mobileMedia">; label: string; className?: string }) {
  return (
    <div className={`max-lg:mx-auto max-lg:mt-6 max-lg:max-w-[288px] [&>div]:rounded-[12px] [&>div]:border [&>div]:border-tt-line ${className}`}>
      <EasyStepMediaFrame step={step} label={label} />
    </div>
  );
}

/** 휴대폰은 한 줄에 한 장, 넓은 화면은 두 장씩. 더 좁히면 화면 속 버튼 글자를 읽을 수 없다. */
function Shots({ shots }: { shots: GuideShot[] }) {
  return (
    <>
      <p className="mt-6 text-sm leading-6 text-tt-ink-muted">기기에 따라 화면 모양이 다르거나 일부 창은 뜨지 않을 수 있어요.</p>
      <ol aria-label="설치 화면 순서" className="mt-4 grid max-w-[360px] gap-y-10 max-lg:mx-auto sm:max-w-none sm:grid-cols-2 sm:gap-x-6 lg:gap-x-8">
        {shots.map(({ src, caption, highlight }, index) => (
          <li key={src} className="grid grid-rows-[1fr_auto] gap-3">
            <p className="grid grid-cols-[24px_minmax(0,1fr)] content-start text-[15px] leading-6 text-tt-ink">
              <span aria-hidden="true" className="tabular-nums text-tt-ink-muted">{index + 1}</span>{caption}
            </p>
            <div className="relative overflow-hidden rounded-[12px] border border-tt-line bg-black">
              <img src={src} alt={`설치 ${index + 1}번째 화면`} width={720} height={760} loading="lazy" className="block h-auto w-full" />
              <span aria-hidden="true" className="pointer-events-none absolute rounded-[8px] border-2 border-white shadow-[0_0_0_2px_rgba(0,0,0,0.6)]"
                style={{ left: `${highlight.x * 100}%`, top: `${highlight.y * 100}%`, width: `${highlight.w * 100}%`, height: `${highlight.h * 100}%` }} />
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}

function Actions({ items }: { items: string[] }) {
  return (
    <ol className="grid max-w-[640px] gap-3">
      {items.map((item, index) => (
        <li key={item} className="grid grid-cols-[24px_minmax(0,1fr)] text-base leading-[1.65] text-tt-ink-soft">
          <span aria-hidden="true" className="tabular-nums text-tt-ink-muted">{index + 1}</span>{item}
        </li>
      ))}
    </ol>
  );
}

function Disclosure({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="group">
      <summary className={`flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 text-base font-medium [&::-webkit-details-marker]:hidden ${focusRing}`}>
        {title}
        <Plus size={18} strokeWidth={1.5} aria-hidden="true" className="shrink-0 text-tt-ink-muted group-open:rotate-45" />
      </summary>
      <div className="pb-6 text-base leading-[1.65] text-tt-ink-soft">{children}</div>
    </details>
  );
}

function Troubleshooting({ platform }: { platform: GuidePlatform }) {
  return guideContent[platform].sections.map((section) => (
    <section key={section.id} id={section.id} aria-labelledby={`${section.id}-title`} className="scroll-mt-20 mt-16 lg:mt-24 lg:scroll-mt-28">
      <h2 id={`${section.id}-title`} className={sectionTitle}>{section.title}</h2>
      <p className="mt-2 text-base leading-[1.65] text-tt-ink-soft">{section.summary}</p>
      <div className="mt-6 divide-y divide-tt-line border-y border-tt-line">
        {section.steps?.map((step) => (
          <Disclosure key={step.title} title={step.title}>
            <p>{step.body}{step.officialHelp && <> <OfficialHelpLink /></>}</p>
            {step.note && <p className="mt-2">{step.note}</p>}
          </Disclosure>
        ))}
      </div>
    </section>
  ));
}
