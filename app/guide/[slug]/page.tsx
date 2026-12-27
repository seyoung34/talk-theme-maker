import { notFound } from "next/navigation";
import { articles, getArticle } from "@/lib/guide/articles";
import { absoluteUrl, createPublicPageMetadata } from "@/lib/seo/site";
import GuideArticle from "@/components/guide/GuideArticle";
import SiteHeader from "@/components/layout/SiteHeader";

export const dynamic = "force-static";
export const dynamicParams = false;
export function generateStaticParams() {
  return articles.map(({ slug }) => ({ slug }));
}

type Props = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const { title, description } = getArticle(slug) ?? notFound();
  return createPublicPageMetadata({ title, description, path: "/guide/" + slug });
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const article = getArticle(slug) ?? notFound();
  const url = absoluteUrl("/guide/" + slug);
  const schema = [
    { "@context": "https://schema.org", "@type": "Article", headline: article.title, description: article.description, url },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "가이드", item: absoluteUrl("/guide") },
      { "@type": "ListItem", position: 2, name: article.title, item: url },
    ] },
  ];
  return <main className="min-h-screen bg-[var(--tt-canvas)] text-[var(--color-on-background)]">
    <SiteHeader currentPath="/guide" />
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, "\\u003c") }} />
    <GuideArticle article={article} />
  </main>;
}
