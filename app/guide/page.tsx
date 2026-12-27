import { headers } from "next/headers";
import type { Metadata } from "next";
import { createPublicPageMetadata } from "@/lib/seo/site";
import GuideClient from "@/components/guide/GuideClient";
import SiteHeader from "@/components/layout/SiteHeader";
import { isGuidePlatform } from "@/lib/guide/content";

export const metadata: Metadata = createPublicPageMetadata({
  title: "카카오톡 테마 만들고 적용하는 방법 | 아이폰·갤럭시",
  description: "카톡 테마를 직접 꾸미고 로그인 후 매일 한 번 무료로 받는 방법부터 아이폰과 갤럭시에 적용하는 순서까지 알아보세요.",
  path: "/guide",
});

type GuidePageProps = {
  searchParams: Promise<{ platform?: string }>;
};

export default async function GuidePage({ searchParams }: GuidePageProps) {
  const params = await searchParams;
  const initialPlatform = isGuidePlatform(params.platform)
    ? params.platform
    : /iPhone|iPad|iPod/i.test((await headers()).get("user-agent") ?? "") ? "ios" : "android";

  return (
    <main className="min-h-screen bg-[var(--tt-canvas)] text-[var(--color-on-background)]">
      <SiteHeader currentPath="/guide" />
      <div className="mx-auto w-full max-w-7xl px-5 py-8 md:px-8 md:py-11">
        <GuideClient initialPlatform={initialPlatform} />
      </div>
    </main>
  );
}
