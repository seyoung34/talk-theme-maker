"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { AppGuideView } from "@/components/guide/AppGuideView";
import { EasyStepMediaFrame } from "@/components/guide/EasyStepMedia";
import { OfficialHelpLink } from "@/components/guide/OfficialHelpLink";
import { useAppChannel } from "@/components/runtime/AppChannelProvider";
import { editingSteps, guideContent, type EasyStep, type GuidePlatform } from "@/lib/guide/content";

/**
 * `/guide` 리디자인 시안. 내용은 `lib/guide/content.ts`를 그대로 쓰고 배치만 다르다.
 *
 * 계층은 글자 크기·굵기와 여백으로 세운다. 카드·알약·배지를 다시 넣지 않는다.
 * 1px 선은 고르거나 펼칠 수 있는 곳에만 쓴다. 단계 사이에도 그으면 아코디언 선과 구분되지 않는다.
 * 내부 확인용이라 분석 이벤트는 보내지 않는다. 실제 가이드 지표에 섞이기 때문이다.
 */

const platforms = ["android", "ios"] as const;
const deviceName: Record<GuidePlatform, string> = { android: "갤럭시", ios: "아이폰" };
const articleLink: Record<GuidePlatform, { href: string; label: string }> = {
  android: { href: "/guide/galaxy-apk", label: "갤럭시 APK 설치와 적용 방법" },
  ios: { href: "/guide/iphone-ktheme", label: "아이폰 .ktheme 적용 방법" },
};

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]";
const sectionTitle = "text-[28px] font-bold leading-9 lg:text-[32px] lg:leading-tight";
const textLink = `underline decoration-tt-line-strong underline-offset-4 hover:decoration-current ${focusRing}`;

type SelectPlatform = (platform: GuidePlatform) => void;

export default function GuidePreviewClient({ initialPlatform }: { initialPlatform: GuidePlatform }) {
  const { isAndroidPlayApp } = useAppChannel();
  const [platform, setPlatform] = useState(initialPlatform);

  if (isAndroidPlayApp) return <div className="px-5 py-8"><AppGuideView /></div>;

  const selectPlatform: SelectPlatform = (value) => {
    setPlatform(value);
    // 새로고침해도 고른 기기가 남게 주소만 바꾼다. 화면 이동이 아니라 방문 기록은 늘리지 않는다.
    const url = new URL(window.location.href);
    url.searchParams.set("platform", value);
    window.history.replaceState(window.history.state, "", url);
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-5 pb-20 [word-break:keep-all] md:px-8 lg:grid lg:grid-cols-[232px_minmax(0,1fr)] lg:gap-x-20 lg:pb-28">
      <header className="pt-9 lg:col-start-2 lg:pt-20">
        <h1 className="text-[30px] font-bold leading-[1.25] lg:text-[44px]">카카오톡 테마 만드는 방법</h1>
        <p className="mt-2.5 text-[15px] leading-6 text-tt-ink-soft lg:mt-4 lg:text-lg lg:leading-7">사진 한 장이면 돼요. 로그인하면 하루 1회 무료예요.</p>
        <StartLinks />
      </header>

      <GuideIndex platform={platform} onSelect={selectPlatform} />

      <div className="min-w-0 lg:col-start-2">
        <section aria-labelledby="edit-title" className="pt-16 lg:pt-24">
          <h2 id="edit-title" className={sectionTitle}>테마 꾸미기</h2>
          <StepList steps={editingSteps} />
        </section>

        <section aria-labelledby="apply-title" className="pt-16 lg:pt-24">
          <h2 id="apply-title" className={sectionTitle}>내 폰에 적용하기</h2>
          <DeviceSwitch platform={platform} onSelect={selectPlatform} className="mt-5" />
          {/* 두 기기 본문을 모두 서버에서 그리고 고르지 않은 쪽만 숨긴다. */}
          {platforms.map((value) => (
            <div key={value} hidden={platform !== value}>
              <StepList steps={guideContent[value].fileSteps} offset={editingSteps.length} active={platform === value} />
              <Troubleshooting platform={value} />
            </div>
          ))}
        </section>

        <div className="mt-14 lg:mt-20">
          <StartLinks />
        </div>
      </div>
    </div>
  );
}

function StartLinks() {
  return (
    <div className="mt-6 flex items-center gap-6 text-base font-semibold">
      <a href="/template" className={`inline-flex min-h-12 flex-1 items-center justify-center rounded-[8px] bg-tt-ink px-7 text-tt-on-ink sm:flex-none ${focusRing}`}>테마 만들기</a>
      <a href="/edit" className={`inline-flex min-h-12 items-center ${textLink}`}>편집기 열기</a>
    </div>
  );
}

function DeviceSwitch({ platform, onSelect, className = "" }: { platform: GuidePlatform; onSelect: SelectPlatform; className?: string }) {
  return (
    <div role="group" aria-label="적용할 기기" className={`flex gap-6 border-b border-tt-line ${className}`}>
      {platforms.map((value) => (
        <button key={value} type="button" aria-pressed={platform === value} onClick={() => onSelect(value)}
          className={`-mb-px min-h-12 border-b-2 border-transparent text-base text-tt-ink-muted hover:text-tt-ink aria-pressed:border-tt-ink aria-pressed:font-semibold! aria-pressed:text-tt-ink ${focusRing}`}>
          {deviceName[value]}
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

/** 화면 위쪽 20%를 지난 마지막 구역. 넓은 화면 목차에서 지금 위치를 표시하는 데만 쓴다. */
function useActiveSection(ids: string) {
  const [activeId, setActiveId] = useState<string | null>(null);
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const order = ids.split(",");
    const passed = new Set<string>();
    // 판정 영역을 위로 길게 늘려, 이미 지나간 구역도 모두 들어와 있게 한다. 맨 위로 건너뛰면 저절로 비워진다.
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) passed.add(entry.target.id);
        else passed.delete(entry.target.id);
      }
      setActiveId(order.findLast((id) => passed.has(id)) ?? null);
    }, { rootMargin: "100000px 0px -80% 0px" });
    for (const id of order) {
      const element = document.getElementById(id);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [ids]);
  return activeId;
}

function StepList({ steps, offset = 0, active = true }: { steps: EasyStep[]; offset?: number; active?: boolean }) {
  return (
    <ol start={offset + 1} className="mt-8 grid gap-16 lg:mt-10 lg:gap-24">
      {steps.map((step, index) => <Step key={step.title} step={step} number={offset + index + 1} active={active} />)}
    </ol>
  );
}

function Step({ step, number, active }: { step: EasyStep; number: number; active: boolean }) {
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
            {number === 1 && <><a href="/template" className={textLink}>테마 만들기</a>를 열면 </>}
            {step.caption}{step.officialHelp && <> <OfficialHelpLink /></>}
          </p>
        </div>
        {step.media && <Media step={step} label={`${step.title} 화면`} className={portraitOnly ? "lg:col-start-2 lg:row-span-2 lg:row-start-1" : "lg:mt-8"} />}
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
  const article = articleLink[platform];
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
      <Link href={article.href} className={`mt-3 inline-flex min-h-11 items-center text-base font-medium ${textLink}`}>{article.label}</Link>
    </section>
  ));
}
