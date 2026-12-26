import { openGalleryWithUserTemplate, templateCard } from "./fixtures/gallery";
import { expect, test } from "./fixtures/test";

// Playwright는 스크롤바를 숨긴다. Windows처럼 폭을 차지하는 스크롤바는 이 옵션을 빼야 재현되고, 브라우저 단위 옵션이라 파일을 나눈다.
test.use({ launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] }, viewport: { width: 1440, height: 900 } });

const templateName = "스크롤바 테스트";

test("폭을 차지하는 스크롤바가 있어도 폰은 처음부터 편집기 자리로 떠난다", async ({ page }) => {
  await openGalleryWithUserTemplate(page, templateName);
  await templateCard(page, templateName).click();
  const start = page.getByRole("dialog").getByRole("button", { name: /^(Android 편집 계속하기|선택한 템플릿으로 시작)$/ });
  await expect(start).toBeEnabled();
  await expect.poll(() => page.getByRole("dialog").locator("[data-preview-frame] img").evaluateAll((images) => images.every((image) => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0))).toBe(true);
  // 모달의 스크롤 잠금을 풀어 갤러리의 세로 스크롤바를 되살린다. `scroll`로 강제하면 100vw에서도 스크롤바가 빠져 실제와 달라진다.
  await page.addStyleTag({ content: "html { overflow-y: auto !important; }" });
  const planned = await start.evaluate((button: HTMLElement) => {
    const gutter = window.innerWidth - document.documentElement.clientWidth;
    button.click();
    const { left, top, width } = document.querySelector<HTMLElement>("[data-phone-transition-box]")!.style;
    return { gutter, box: [left, top, width].map(parseFloat) };
  });
  expect(planned.gutter, "폭을 차지하는 스크롤바").toBeGreaterThan(5);
  await expect(page).toHaveURL(/\/edit$/);
  await expect(page.locator("html")).not.toHaveAttribute("data-phone-transition", /.*/);
  const landed = await page.locator("[data-editor-entry] [data-preview-frame]:visible").first().evaluate((frame) => { const { x, y, width } = frame.getBoundingClientRect(); return [x, y, width]; });
  for (const [index, value] of landed.entries()) expect(Math.abs(value - planned.box[index]), `${["x", "y", "width"][index]} 오차`).toBeLessThanOrEqual(1);
});

test("숨겨 둔 준비 화면은 갤러리의 당겨서 새로고침을 막지 않는다", async ({ page }) => {
  const overscroll = () => page.evaluate(() => [document.documentElement, document.body].map((element) => getComputedStyle(element).overscrollBehaviorY));
  await page.goto("/template");
  await expect(page.locator("[data-editor-skeleton]")).toBeAttached();
  expect(await overscroll()).toEqual(["auto", "auto"]);
  await page.goto("/edit");
  await expect(page.getByRole("button", { name: "편집 종료" })).toBeVisible();
  expect(await overscroll()).toEqual(["none", "none"]);
});
