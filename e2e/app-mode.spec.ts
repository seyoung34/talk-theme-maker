import { expect, test } from "./fixtures/test";

const appUserAgent = "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36 TalkThemeAndroid/1.0";

test.describe("Android 앱", () => {
  test.use({ userAgent: appUserAgent, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("첫 화면은 테마 템플릿 탭이고 하단 탭으로 오간다", async ({ page }) => {
    await page.route("**/api/me", (route) => route.fulfill({ json: { user: null, profile: null, credits: 0, exports: [], ledger: [] } }));
    await page.goto("/?from=launcher");
    await expect(page).toHaveURL(/\/template\?from=launcher$/);
    const tabs = page.getByRole("navigation", { name: "앱 메뉴" });
    await expect(tabs.getByRole("link", { name: "테마 템플릿" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("tablist")).toHaveCount(0);
    await expect(page.locator("footer")).toHaveCount(0);

    const composer = page.getByRole("textbox", { name: "테마 컨셉" });
    await expect(composer).toBeHidden();
    await tabs.getByRole("link", { name: "AI 테마 생성" }).click();
    await expect(page).toHaveURL(/tab=ai/);
    await expect(page.locator("#template-panel-ai")).toBeVisible();
    await expect(composer).toBeVisible();
    await tabs.getByRole("link", { name: "테마 템플릿" }).click();
    await expect(composer).toBeHidden();
    await tabs.getByRole("link", { name: "내 템플릿" }).click();
    await expect(page.getByRole("heading", { name: "계정에 저장한 테마" })).toBeVisible();
    await tabs.getByRole("link", { name: "마이" }).click();
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByRole("link", { name: "고객지원·사업자 정보" })).toBeVisible();

    await page.getByRole("link", { name: "이용 방법" }).click();
    await expect(page.getByRole("heading", { name: "파일은 어디서 받나요?" })).toBeVisible();
    await expect(tabs).toHaveCount(0);
    await page.getByRole("button", { name: "뒤로가기" }).click();
    await expect(page).toHaveURL(/\/account$/);
  });

  test("편집기에는 하단 탭과 viewport-fit이 없고 정적 페이지에는 웹 헤더가 보이지 않는다", async ({ page }) => {
    await page.goto("/edit");
    await expect(page.getByRole("navigation", { name: "앱 메뉴" })).toHaveCount(0);
    expect(await page.locator('meta[name="viewport"]').first().getAttribute("content")).not.toContain("viewport-fit");
    await page.goto("/support");
    await expect(page.locator("[data-app-top-bar]")).toBeVisible();
    await expect(page.locator("[data-web-chrome]")).toHaveCount(0);
  });
});

test("웹은 랜딩·헤더·푸터·갤러리 탭을 그대로 쓴다", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator("footer")).toBeVisible();
  await page.goto("/template");
  await expect(page.getByRole("tablist", { name: "템플릿 종류" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "앱 메뉴" })).toHaveCount(0);
  await page.goto("/edit");
  expect(await page.locator('meta[name="viewport"]').first().getAttribute("content")).toContain("viewport-fit=cover");
});
