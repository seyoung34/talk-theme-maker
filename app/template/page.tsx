import type { Metadata } from "next";
import { Suspense } from "react";
import { createPublicPageMetadata } from "@/lib/seo/site";
import TemplateGalleryClient from "@/components/template/TemplateGalleryClient";
import { listTemplates } from "@/lib/admin/aiTemplatesApi";

export const revalidate = 60;

/** Public AI cards in admin sort order, so the first paint already has the final order. Any failure falls back to the client fetch. */
async function loadInitialAiTemplates() {
  try { return await listTemplates(true); } catch { return null; }
}

export const metadata: Metadata = createPublicPageMetadata({
  title: "테마 템플릿 고르기",
  description: "연인·캐릭터·반려동물 등 원하는 분위기의 카카오톡 테마 템플릿을 고르고 Android 또는 iOS로 바로 편집을 시작하세요.",
  path: "/template",
});

export default async function TemplatePage() {
  const [initialAiTemplates] = await Promise.all([loadInitialAiTemplates()]);
  return <Suspense fallback={null}><TemplateGalleryClient initialAiTemplates={initialAiTemplates} /></Suspense>;
}
