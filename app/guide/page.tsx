import type { Metadata } from "next";
import { createPublicPageMetadata } from "@/lib/seo/site";
import GuideClient from "@/components/guide/GuideClient";
import SiteHeader from "@/components/layout/SiteHeader";
import { isGuidePlatform } from "@/lib/guide/content";

export const metadata: Metadata = createPublicPageMetadata({
  title: "카카오톡 테마 만드는 방법",
  description: "한 번 꾸민 테마를 Android와 iPhone에서 받고 적용하는 방법을 알아보세요.",
  path: "/guide",
});

type GuidePageProps = {
  searchParams: Promise<{ platform?: string }>;
};

export default async function GuidePage({ searchParams }: GuidePageProps) {
  const params = await searchParams;
  const initialPlatform = isGuidePlatform(params.platform) ? params.platform : "android";

  return (
    <main className="min-h-screen bg-[var(--tt-canvas)] text-[var(--color-on-background)]">
      <SiteHeader currentPath="/guide" />
      <div className="mx-auto w-full max-w-7xl px-5 py-8 md:px-8 md:py-11">
        <GuideClient initialPlatform={initialPlatform} />
      </div>
    </main>
  );
}
