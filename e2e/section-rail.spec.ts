import { expect, test } from "./fixtures/test";
import { waitForEditorReady } from "./fixtures/editor";

test("기존 레일 설정을 무시하고 고정 폭과 섹션 이름을 유지한다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem("tt-section-rail", JSON.stringify({ width: 180, collapsed: true })));
  await page.goto("/edit");
  await waitForEditorReady(page);
  const rail = page.getByRole("navigation", { name: "화면 선택" }).first();
  await expect(rail).toBeVisible();
  await expect(rail.locator("..")).toHaveCSS("width", "116px");
  await expect(page.getByRole("separator", { name: "섹션 레일 너비" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /사이드 패널/ })).toHaveCount(0);
  await expect(rail.getByRole("button").first()).toBeVisible();
  await rail.getByRole("button").first().focus();
  await expect(rail.getByRole("button").first()).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(rail.getByRole("button").nth(1)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(rail.getByRole("button").nth(1)).toHaveAttribute("aria-current", "page");
});
