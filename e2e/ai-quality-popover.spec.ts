import { expect } from "@playwright/test";
import { test } from "./fixtures/test";

for (const width of [320, 390, 1280]) {
  test(`AI quality popover stays within a ${width}px viewport`, async ({ page }, testInfo) => {
    test.skip(process.env.NEXT_PUBLIC_AI_SETTINGS_ENABLED !== "1" || process.env.NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED !== "1", "AI UI requires both feature flags");
    await page.route("**/api/session", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ user: { id: "admin-e2e", email: "admin@example.test" }, isAdmin: true }) }));
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/template");
    const trigger = page.getByRole("button", { name: "생성 품질" });
    await trigger.click();
    const popup = page.getByRole("group", { name: "작업수준" });
    await expect(popup).toBeVisible();
    await expect.poll(async () => {
      const box = await popup.boundingBox();
      return Boolean(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= width);
    }).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("quality-open.png") });
    const submit = await page.getByRole("button", { name: "AI로 테마 만들기" }).boundingBox();
    const quality = await trigger.boundingBox();
    expect(quality!.x + quality!.width).toBeLessThanOrEqual(submit!.x);
    await trigger.press("Tab");
    await expect(page.getByRole("button", { name: /1 · 빠름/ })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await expect(popup).not.toBeVisible();
    await trigger.click();
    await page.getByRole("button", { name: /4 · 최고/ }).click();
    await expect(trigger).toContainText("4 · 최고");
    await trigger.click();
    await page.getByRole("textbox", { name: "테마 컨셉" }).click();
    await expect(popup).not.toBeVisible();
  });
}
