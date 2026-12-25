import type { Metadata, Viewport } from "next";
import { createPrivatePageMetadata } from "@/lib/seo/site";
import { Suspense } from "react";
import { EditorSkeletonPage } from "@/components/project/EditorSkeleton";
import TemplateEditorClient from "@/components/template/TemplateEditorClient";

export const metadata: Metadata = createPrivatePageMetadata(
  "테마 편집",
  "고른 템플릿의 이미지와 색상을 바꿔 나만의 카카오톡 테마를 만듭니다.",
);

// `env(safe-area-inset-*)`는 cover일 때만 값을 가진다. 노치 아래까지 그리는 영향은 여백을 처리한 편집기에만 둔다.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function EditPage() {
  return <Suspense fallback={<EditorSkeletonPage />}><TemplateEditorClient /></Suspense>;
}
