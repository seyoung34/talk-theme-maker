import type { Metadata } from "next";
import { headers } from "next/headers";
import GuidePreviewClient from "@/components/guide/GuidePreviewClient";
import SiteHeader from "@/components/layout/SiteHeader";
import { isGuidePlatform } from "@/lib/guide/content";
import { createPrivatePageMetadata } from "@/lib/seo/site";

// 내부 확인용 리디자인 시안. 어디에서도 링크하지 않고 sitemap에도 넣지 않는다.
export const metadata: Metadata = {
  ...createPrivatePageMetadata("가이드 리디자인 시안", "내부 확인용 가이드 화면이에요."),
  robots: { index: false, follow: false },
};

type GuidePreviewPageProps = {
  searchParams: Promise<{ platform?: string }>;
};

export default async function GuidePreviewPage({ searchParams }: GuidePreviewPageProps) {
  const { platform } = await searchParams;
  const initialPlatform = isGuidePlatform(platform)
    ? platform
    : /iPhone|iPad|iPod/i.test((await headers()).get("user-agent") ?? "") ? "ios" : "android";

  return (
    <main className="min-h-screen bg-tt-surface text-tt-ink [--tt-header-glass:color-mix(in_srgb,var(--tt-surface)_92%,transparent)]">
      <SiteHeader currentPath="/guide-preview" />
      <GuidePreviewClient initialPlatform={initialPlatform} />
    </main>
  );
}
