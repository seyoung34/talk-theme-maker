"use client";

import Link from "next/link";
import { OfficialHelpLink } from "./OfficialHelpLink";

import { trackAnalyticsEvent } from "@/lib/analytics/ga4";
import { templateStartUrl } from "@/components/project/templateStartUrl";
import { useState } from "react";
import { detectInAppBrowser } from "@/lib/browser/inAppBrowser";
import type { getArticle } from "@/lib/guide/articles";

export default function GuideArticle({ article }: { article: NonNullable<ReturnType<typeof getArticle>> }) {
  const [notice, setNotice] = useState(false);
  const href = templateStartUrl({ template: "basic", platform: article.platform, focus: "photo" });
  return <article className="mx-auto max-w-4xl px-5 py-10 sm:px-10 sm:py-16">
    <Link href="/guide" className="text-sm font-bold">← 전체 가이드</Link>
    <h1 className="mt-6 text-balance text-3xl font-black tracking-tight sm:text-5xl">{article.title}</h1>
    <p className="mt-5 max-w-2xl leading-7 text-[var(--color-on-surface-variant)]">{article.description}</p>
    <nav className="my-7 flex flex-wrap gap-3 text-sm font-bold">
      {article.issues.map(issue => <a key={issue.id} className="rounded-full border border-tt-line px-4 py-2" href={"#" + issue.id}>{issue.title} ↓</a>)}
    </nav>
    {article.steps.map(({ title, caption, actions, media, officialHelp }, i) => (
      <section key={title} className="grid items-center gap-6 border-t border-tt-line py-9 sm:grid-cols-[1fr_220px] sm:gap-14">
        <div>
          <h2 className="text-2xl font-black">{i+1}. {title}</h2>
          <p className="mt-3">{caption}{officialHelp && <> <OfficialHelpLink /></>}</p>
          <ol className="mt-5 list-decimal space-y-3 pl-5 leading-7">{actions?.map(action => <li key={action}>{action}</li>)}</ol>
        </div>
        {media?.type === "video" && <video className="mx-auto w-52 rounded-3xl shadow-lg" style={{ aspectRatio: media.aspect }} aria-label={title} controls playsInline preload="none" poster={media.poster} src={media.src} />}
      </section>
    ))}
    {article.issues.map(issue => <section key={issue.id} id={issue.id} className="scroll-mt-24 border-t border-tt-line py-7">
      <h2 className="text-xl font-black">{issue.title}</h2>
      <p className="mt-3 leading-7">{issue.check} {issue.body}{issue.officialHelp && <> <OfficialHelpLink /></>}</p>
    </section>)}
    <p className="mb-8 text-sm">안내 검토일 {article.reviewed} · 기기와 카카오톡 버전에 따라 메뉴 이름이 다를 수 있어요.</p>
    {notice && <p role="status" className="mb-4">편집한 내용은 브라우저에 저장돼요. 앱 메뉴에서 Safari나 Chrome으로 열어 주세요.</p>}
    <a href={href} onClick={event => {
      if (!notice) trackAnalyticsEvent("growth_cta_clicked", { page_type: "guide", page_key: article.slug, cta: "photo", platform: article.platform });
      if (!notice && detectInAppBrowser(navigator.userAgent)) {
        event.preventDefault();
        setNotice(true);
      }
    }} className="inline-block rounded-full bg-yellow-300 px-6 py-4 font-bold text-black">{notice ? "여기서 계속하기" : "내 사진으로 카톡 테마 만들기"}</a>
  </article>;
}
