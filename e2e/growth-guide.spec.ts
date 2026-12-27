import { test, expect } from "./fixtures/test";
import { waitForEditorReady } from "./fixtures/editor";

for (const [slug, platform, heading] of [["iphone-ktheme", "ios", "아이폰"], ["galaxy-apk", "android", "갤럭시"]]) {
  test("install guide " + slug, async ({ page }) => {
    const path = "/guide/" + slug;
    expect((await page.goto(path))?.status()).toBe(200);
    await expect(page.locator("h1")).toContainText(heading);
    await expect(page.getByRole("link", { name: "내 사진으로 카톡 테마 만들기" })).toHaveAttribute("href", "/edit?template=basic&platform=" + platform + "&focus=photo");
    await expect(page.locator("article video").first()).toBeVisible();
  });
}

test("unlisted guide is a 404", async ({ request }) => {
  expect((await request.get("/guide/missing")).status()).toBe(404);
});

test("starting over after a missing bundle drops the failed URL on reload", async ({ page }) => {
  await page.goto("/edit?template=11111111-1111-1111-1111-111111111111&platform=ios&intent=download&focus=photo");
  await page.getByRole("button", { name: "기본 템플릿으로 시작" }).click();
  await expect(page).toHaveURL(/\/edit$/);
  await page.reload();
  await waitForEditorReady(page);
  await expect(page.getByRole("button", { name: "다운로드 창 닫기" })).toHaveCount(0);
});

test("download intent opens once without submitting", async ({ page }) => {
  let submissions = 0;
  await page.route("**/api/export/android", route => {
    submissions++;
    return route.abort();
  });
  await page.goto("/edit?template=basic&platform=android&intent=download");
  await expect(page.getByRole("button", { name: "다운로드 창 닫기" })).toBeVisible();
  await expect(page).toHaveURL(/\/edit$/);
  await page.reload();
  await waitForEditorReady(page);
  await expect(page.getByRole("button", { name: "다운로드 창 닫기" })).toHaveCount(0);
  expect(submissions).toBe(0);
});
