import { expect, it } from "vitest";
import { createPublicPageMetadata } from "./site";

const page = { title: "가이드", description: "테마 만들기", path: "/guide" };

it("공개 페이지는 같은 대형 공유 카드를 사용한다", () => {
  const metadata = createPublicPageMetadata(page);
  const images = [expect.objectContaining({ url: "https://talktheme.shop/og-default.png", width: 1200, height: 630 })];
  expect(metadata.openGraph?.images).toEqual(images);
  expect(metadata.twitter).toMatchObject({ card: "summary_large_image", images });
});

it("페이지별 이미지를 두 공유 채널에 반영한다", () => {
  const image = { url: "https://talktheme.shop/guide.png", width: 1200, height: 630, alt: "가이드" };
  const metadata = createPublicPageMetadata({ ...page, image });
  expect(metadata.openGraph?.images).toEqual([image]);
  expect(metadata.twitter?.images).toEqual([image]);
});
