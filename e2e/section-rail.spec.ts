import { expect, test } from "./fixtures/test";
import { waitForEditorReady } from "./fixtures/editor";

test("데스크톱 섹션 레일을 접고 키보드로 폭을 조절한다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/edit");
  await waitForEditorReady(page);
  const separator = page.getByRole("separator", { name: "섹션 레일 너비" });
  await separator.focus();
  await page.keyboard.press("ArrowRight");
  await expect(separator).toHaveAttribute("aria-valuenow", "180");
  await page.getByRole("button", { name: "섹션 레일 접기" }).click();
  await expect(separator).toHaveCount(0);
  await page.reload();
  await waitForEditorReady(page);
  await page.getByRole("button", { name: "섹션 레일 펼치기" }).click();
  await expect(separator).toHaveAttribute("aria-valuenow", "180");
  await separator.press("Home");
  await expect(separator).toHaveAttribute("aria-valuenow", "170");
});
