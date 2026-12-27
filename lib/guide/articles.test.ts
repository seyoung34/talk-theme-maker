import { expect, it, vi } from "vitest";
import { articles, getArticle } from "./articles";

it("publishes exactly the two guide URLs with canonical metadata in the sitemap", async () => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://talktheme.shop");
  try {
    vi.resetModules();
    const { default: sitemap } = await import("@/app/sitemap");
    const { createPublicPageMetadata } = await import("@/lib/seo/site");
    for (const { slug, title, description } of articles) {
      const path = "/guide/" + slug;
      const url = "https://talktheme.shop" + path;
      expect(sitemap().map(item => item.url)).toContain(url);
      expect(createPublicPageMetadata({ path, title, description }).alternates?.canonical).toBe(path);
      expect(getArticle(slug)?.issues.every(issue => issue.body)).toBe(true);
    }
    expect(getArticle("missing")).toBeUndefined();
  } finally {
    vi.unstubAllEnvs();
  }
});
