import type { Page } from "@playwright/test";
import { openGalleryWithUserTemplate, templateCard } from "./fixtures/gallery";
import { expect, test } from "./fixtures/test";

type Box = { x: number; y: number; width: number; height: number };
type ReadyDetail = Box & { section: string; platform: string; failedImages: number };
declare global { interface Window { __firstSections?: string[] } }

const viewports = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } };
const screens = [
  { label: "친구", steps: 0, section: "main" },
  { label: "채팅목록", steps: 1, section: "tabs" },
  { label: "채팅방", steps: 2, section: "chatroom" },
  { label: "프로필", steps: 3, section: "main" },
];

/** 보이는 폰의 바깥 상자와, 바깥 폭을 1로 봤을 때의 안쪽 화면 위치. */
async function readPhone(page: Page) {
  const frame = page.locator("[data-preview-frame]:visible");
  await expect(frame).toHaveCount(1);
  return frame.evaluate((element) => {
    const outer = element.getBoundingClientRect();
    const inner = element.querySelector("[data-preview-screen]")!.getBoundingClientRect();
    return {
      outer: { x: outer.x, y: outer.y, width: outer.width, height: outer.height },
      inner: { x: (inner.x - outer.x) / outer.width, y: (inner.y - outer.y) / outer.width, width: inner.width / outer.width, height: inner.height / outer.width },
    };
  });
}

for (const [viewportName, viewport] of Object.entries(viewports)) {
  for (const screen of screens) {
    test(`${viewportName}: ${screen.label} 화면을 보다 시작하면 그 화면이 첫 장면이다`, async ({ page }) => {
      // 편집기 폰이 DOM에 붙은 뒤 보였던 화면을 모두 기록한다. 다른 화면이 한 번이라도 먼저 보이면 잡힌다.
      await page.addInitScript(() => {
        const seen: string[] = [];
        window.__firstSections = seen;
        const look = () => {
          for (const frame of document.querySelectorAll("[data-editor-entry] [data-preview-frame]")) {
            if (getComputedStyle(frame).visibility === "hidden") continue;
            const tab = frame.querySelector(".chatroom-preview") ? "chatroom" : frame.textContent?.includes("업데이트 프로필") ? "main" : "tabs";
            if (seen.at(-1) !== tab) seen.push(tab);
          }
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      });
      await openGalleryWithUserTemplate(page, "첫 장면 테스트");
      await page.setViewportSize(viewport);
      await templateCard(page, "첫 장면 테스트").click();
      const dialog = page.getByRole("dialog");
      for (let step = 0; step < screen.steps; step += 1) await dialog.getByRole("button", { name: "다음 화면" }).click();
      await expect(dialog.getByText(screen.label, { exact: true }).first()).toBeVisible();
      const from = await readPhone(page);
      const shots = process.env.FIRST_FRAME_SCREENSHOT_DIR;
      if (shots) await page.screenshot({ path: `${shots}/${viewportName}-${screen.steps}-modal.png` });

      await dialog.getByRole("button", { name: "Android 편집 계속하기" }).click();
      await expect(page).toHaveURL(/\/edit$/);
      const readReady = () => page.evaluate(() => performance.getEntriesByName("tt-edit-preview-ready").map((entry) => (entry as PerformanceMark).detail as ReadyDetail));
      await expect.poll(async () => (await readReady()).length).toBe(1);
      const [ready] = await readReady();
      expect(ready).toMatchObject({ section: screen.section, failedImages: 0 });
      if (shots) await page.screenshot({ path: `${shots}/${viewportName}-${screen.steps}-editor.png` });
      expect(await page.evaluate(() => window.__firstSections)).toEqual([screen.section]);

      const to = await readPhone(page);
      // 신호가 온 뒤에는 폰이 더 움직이지 않는다.
      for (const key of ["x", "y", "width", "height"] as const) expect(Math.abs(ready[key] - to.outer[key])).toBeLessThanOrEqual(1);
      // 같은 크기로 겹쳤을 때 안쪽 화면의 위치·크기 차이가 1px 이하다.
      for (const key of ["x", "y", "width", "height"] as const) {
        expect(Math.abs(from.inner[key] - to.inner[key]) * from.outer.width, `inner ${key}`).toBeLessThanOrEqual(1);
      }
      expect(Math.abs(from.outer.height / from.outer.width - to.outer.height / to.outer.width)).toBeLessThan(0.01);
      if (screen.section === "chatroom") {
        const painted = await page.locator("[data-editor-entry] .chatroom-preview canvas").evaluate((canvas: HTMLCanvasElement) => canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data.some((value) => value > 0));
        expect(painted).toBe(true);
      }
    });
  }
}
