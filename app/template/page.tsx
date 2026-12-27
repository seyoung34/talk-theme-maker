import type { Metadata } from "next";
import { Suspense } from "react";
import { createPublicPageMetadata } from "@/lib/seo/site";
import TemplateGalleryClient from "@/components/template/TemplateGalleryClient";
import { listTemplates } from "@/lib/admin/aiTemplatesApi";

export const revalidate = 60;

const AI_SSR_TIMEOUT_MS = 1500;

/** Public AI cards in admin sort order, so the first paint already has the final order. Failure or a slow DB returns null and the client shows a skeleton while it fetches. */
async function loadInitialAiTemplates() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      listTemplates(true),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), AI_SSR_TIMEOUT_MS); }),
    ]);
  } catch { return null; } finally { clearTimeout(timer); }
}
export const metadata: Metadata = createPublicPageMetadata({
  title: "아이폰·갤럭시 카톡 테마 템플릿 고르기",
  description: "카카오톡 테마 템플릿을 골라 내 사진과 색상으로 무료로 꾸며 보세요. 한 번 꾸민 테마를 아이폰용이나 갤럭시용 파일로 받을 수 있어요.",
  path: "/template",
});

export default async function TemplatePage({ searchParams }: { searchParams?: Promise<{ tab?: string | string[] }> }) {
  const tab = (await searchParams)?.tab;
  // Only the AI tab (default or ?tab=ai) needs the list; every other tab skips the DB read entirely.
  const needsAiTemplates = tab === undefined || tab === "ai";
  const initialAiTemplates = needsAiTemplates ? await loadInitialAiTemplates() : undefined;
  return <Suspense fallback={null}><TemplateGalleryClient initialAiTemplates={initialAiTemplates} /></Suspense>;
}
