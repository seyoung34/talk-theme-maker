import { expect, test } from "./fixtures/test";
import { waitForEditorReady } from "./fixtures/editor";

/**
 * 비로그인 사용자가 랜딩에서 편집기까지 도달하는 경로. 감사 보고서 시나리오 1·2다.
 * 각 페이지의 `<h1>`을 기준으로 삼아 문서 구조 회귀(A11Y-003 계열)도 함께 잡는다.
 */
test.describe("공개 페이지", () => {
  test("랜딩에서 템플릿 갤러리로 이동한다", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    await page.getByRole("link", { name: /무료로 시작하기/ }).first().click();

    await expect(page).toHaveURL(/\/template$/);
    await expect(page.getByRole("heading", { level: 1, name: "템플릿 갤러리" })).toBeVisible();
  });

  test("데스크톱 랜딩 CTA가 첫 화면의 메인 텍스트 아래에 보인다", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");

    const title = page.getByRole("heading", { level: 1 });
    const cta = page.getByRole("link", { name: /무료로 시작하기/ }).first();
    await expect(title).toBeVisible();
    await expect(cta).toBeVisible();
    // 가입 혜택과 지원 환경은 히어로에서 빼 하단 섹션으로 옮겼다. 첫 화면은 제목·목업·CTA만 검증한다.
    await expect(page.getByTestId("hero-mockup")).toBeVisible();

    const [titleBox, ctaBox] = await Promise.all([title.boundingBox(), cta.boundingBox()]);
    expect(titleBox).not.toBeNull();
    expect(ctaBox).not.toBeNull();
    expect(ctaBox!.y).toBeGreaterThanOrEqual(titleBox!.y + titleBox!.height);
    expect(ctaBox!.y + ctaBox!.height).toBeLessThanOrEqual(900);
  });

  test("랜딩 Hero 바로 아래에 실제 결과 예시를 보여 준다", async ({ page }) => {
    await page.goto("/");

    const title = page.getByRole("heading", { level: 1 });
    const result = page.getByRole("heading", { level: 2, name: "매일 여는 카톡이 달라져요" });
    await expect(title).toBeVisible();
    await expect(result).toBeVisible();

    const [titleBox, resultBox] = await Promise.all([title.boundingBox(), result.boundingBox()]);
    expect(titleBox).not.toBeNull();
    expect(resultBox).not.toBeNull();
    expect(resultBox!.y).toBeGreaterThan(titleBox!.y + titleBox!.height);
  });

  test("가입 혜택은 히어로가 아니라 하단 전용 섹션에서 안내한다", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");

    const signupCta = page.getByRole("link", { name: /무료로 가입하고 크레딧 1개 받기/ });
    await signupCta.scrollIntoViewIfNeeded();
    await expect(signupCta).toBeVisible();
    await expect(signupCta).toHaveAttribute("href", "/login?returnTo=%2F");

    const hero = page.getByRole("heading", { level: 1 });
    const [heroBox, signupBox] = await Promise.all([hero.boundingBox(), signupCta.boundingBox()]);
    expect(heroBox).not.toBeNull();
    expect(signupBox).not.toBeNull();
    // 문서 순서상 히어로보다 아래에 있어야 한다(스크롤 후 좌표 대신 DOM 위치로 확인).
    const heroIsBefore = await page.evaluate(() => {
      const h1 = document.querySelector("h1");
      const link = [...document.querySelectorAll("a")].find((a) =>
        a.textContent?.includes("무료로 가입하고 크레딧 1개 받기"),
      );
      if (!h1 || !link) return false;
      return Boolean(h1.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    expect(heroIsBefore).toBe(true);
  });

  test("가입 링크는 유입 정보와 로그인 후 복귀 경로를 함께 유지한다", async ({ page }) => {
    await page.goto("/?utm_source=e2e");
    await page.getByRole("link", { name: /무료로 가입하고 크레딧 1개 받기/ }).click();
    await expect(page).toHaveURL(/\/login\?/);
    const url = new URL(page.url());
    expect(url.searchParams.get("returnTo")).toBe("/");
    expect(url.searchParams.get("utm_source")).toBe("e2e");
  });

  test("가이드와 정책 페이지가 열린다", async ({ page }) => {
    await page.goto("/guide");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    await page.goto("/terms");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    await page.goto("/privacy");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("없는 주소는 404 화면과 복귀 경로를 준다", async ({ page }) => {
    const response = await page.goto("/this-route-does-not-exist");

    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1, name: "찾으시는 페이지가 없어요" })).toBeVisible();
    await expect(page.getByRole("link", { name: "내 테마 만들기" })).toBeVisible();
  });
});

test.describe("템플릿 선택", () => {
  test("템플릿을 골라 Android 편집기로 들어간다", async ({ page }) => {
    await page.goto("/template?tab=basic");

    // E2E 서버는 Supabase를 비활성화하므로 공개 시스템 템플릿을 못 불러온다.
    // 코드 base 템플릿을 갤러리 상품처럼 대신 노출하지 않고, 실패를 빈 목록으로 말하지도 않는다.
    // 숨은 탭(AI 테마 생성)의 카드도 DOM에 있으므로 보이는 "테마 템플릿" 탭 안에서만 찾는다.
    const panel = page.getByRole("tabpanel", { name: "테마 템플릿", exact: true });
    const firstCard = panel.locator("article").first();
    const emptyState = panel.getByText(/공개된 템플릿이 없어요|목록을 불러오지 못했어요/);
    await expect(firstCard.or(emptyState)).toBeVisible();
    if (await emptyState.isVisible()) return;

    await expect(firstCard).toBeVisible();
    const templateName = (await firstCard.locator("h3, strong, span").first().textContent())?.trim();
    expect(templateName).toBeTruthy();

    await firstCard.click();
    await page.getByRole("button", { name: /^(Android로 시작|선택한 템플릿으로 시작)$/ }).click();

    await expect(page).toHaveURL(/\/edit$/);
    await waitForEditorReady(page);
    await expect(page.getByRole("heading", { level: 1, name: templateName! })).toBeVisible();
    await expect(page.getByText("Android", { exact: true }).first()).toBeVisible();
  });
});
