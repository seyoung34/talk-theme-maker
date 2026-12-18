import { expect, test } from "./fixtures/test";
import { createMeResponse, mockAccountMe } from "./fixtures/account";

test("내 AI 테마 목록은 모바일에서 삭제 상태와 이어하기 링크를 구분한다", async ({ page }, testInfo) => {
  await page.setViewportSize({ width:390, height:844 });
  await mockAccountMe(page, () => createMeResponse([]));
  const item = { jobId:"history-1",engineJobId:"20261128T203134Z-9423e4",status:"settled",cleanupState:null,concept:"고양이와 파란 배경",titleKo:"고양이 테마",summaryKo:null,thumbnailUrl:null,latestRevision:3,createdAt:"2026-12-19T00:00:00Z",updatedAt:"2026-12-19T00:00:00Z" };
  await page.route("**/api/ai/jobs", route => route.fulfill({ json:{ items:[item,{ ...item,jobId:"history-2",titleKo:"삭제한 테마",cleanupState:"deleted" }],nextCursor:null } }));
  await page.goto("/account");
  const section = page.getByRole("region",{ name:"내 AI 테마" });
  await expect(section.getByText(item.concept).first()).toBeVisible();
  await expect(section.getByRole("link",{ name:"이어서 편집" })).toHaveAttribute("href",`/edit?aiJob=${item.engineJobId}`);
  await expect(section.getByRole("link")).toHaveCount(1);
  await expect(section.getByText(/삭제됨/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await section.screenshot({ path:testInfo.outputPath("ai-history-mobile.png") });
});
