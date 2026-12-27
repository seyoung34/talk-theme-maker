import { expect, test } from "./fixtures/test";

for (const platform of ["android", "ios"] as const) {
  for (const width of [1440, 1280]) {
    test(`${platform} ${width}: last bubble stops above the input bar`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript((value) => {
        localStorage.setItem("kakaotalk-theme-maker:template-start:v1", JSON.stringify({ templateId: "basic", platform: value, editMode: "user" }));
      }, platform);
      await page.goto("/edit");
      await page.getByRole("button", { name: "채팅방", exact: true }).first().click();
      const scroll = page.locator(".chatroom-scroll");
      await expect(scroll.locator(`button[aria-label^="${platform}-bubble-"]`).last()).toBeAttached();
      // 샘플 대화만으로 큰 프레임에서도 넘쳐야 한다.
      await expect.poll(() => scroll.evaluate((element) => element.scrollHeight - element.clientHeight)).toBeGreaterThan(100);
      // Height and hotspots update after the canvas redraw. Retry both bounds
      // together, so an early large gap cannot satisfy only the lower bound.
      await expect(async () => {
        const gap = await scroll.evaluate((element) => {
          element.scrollTop = element.scrollHeight;
          return document.querySelector(".chatroom-inputbar")!.getBoundingClientRect().top - element.querySelector("button:last-child")!.getBoundingClientRect().bottom;
        });
        expect(gap).toBeGreaterThanOrEqual(8);
        expect(gap).toBeLessThanOrEqual(12);
      }).toPass({ timeout: 15_000 });
    });
  }
}
