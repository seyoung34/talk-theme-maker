import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { getArticle } from "@/lib/guide/articles";
import { securityHelp } from "@/lib/guide/install";
import GuideArticle from "./GuideArticle";

it("내보내기에서 연결한 갤럭시 보안 경고 섹션에 Google 공식 안내를 표시한다", () => {
  const url = new URL(securityHelp, "https://talktheme.shop");
  const article = getArticle(url.pathname.split("/").at(-1)!);
  const { container } = render(<GuideArticle article={article!} />);
  expect(container.querySelector(`${url.hash} a`)).toHaveAttribute(
    "href", "https://support.google.com/googleplay/answer/2812853?hl=ko",
  );
});
