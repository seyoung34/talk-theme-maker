import { expect, test } from "./fixtures/test";
test("gallery preserves tab links and browser history", async ({ page }) => {
  await page.goto("/template?tab=personal");
  await expect(page.getByRole("tab", { name: "내 템플릿" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "테마 템플릿", exact: true }).click();
  await expect(page).toHaveURL(/tab=theme/);
  await page.goBack();
  await expect(page.getByRole("tab", { name: "내 템플릿" })).toHaveAttribute("aria-selected", "true");
});
test("AI tab deep link selects the public AI tab", async ({ page }) => {
  await page.goto("/template?tab=ai");
  await expect(page.getByRole("tab", { name: "AI 테마 생성 템플릿" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel", { name: "AI 테마 생성 템플릿" })).toBeVisible();
});
