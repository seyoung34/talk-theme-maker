import { expect, test } from "./fixtures/test";
import { waitForEditorReady } from "./fixtures/editor";
import { templateCard } from "./fixtures/gallery";

const flagsOn = process.env.NEXT_PUBLIC_PLATFORM_TOGGLE_ENABLED?.trim() === "1" && process.env.NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED?.trim() === "1";

for (const admin of [false, true]) {
  for (const roleRecord of [false, true]) {
    test(`gallery start: admin=${admin}, role=${roleRecord}`, async ({ page }) => {
      if (admin) await page.route("**/api/session", route => route.fulfill({ json: { user: { email: "admin@example.test" }, isAdmin: true } }));
      await page.goto("/edit");
      await waitForEditorReady(page);
      await page.evaluate(async ({ roleRecord }) => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => { const request = indexedDB.open("kakaotalk-theme-maker"); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction("user-templates", "readwrite");
          tx.objectStore("user-templates").put({ id: "s4-test", name: "S4 test", templateId: "basic", platform: "android", createdAt: 1, updatedAt: 1, colors: {}, uploads: {}, candidateSelections: {}, bubbleEdits: { geometry: {}, markers: {}, insets: {}, stretch: {}, flipX: {} }, ...(roleRecord ? { schema: 2, roleDraft: { schema: 2, colors: {}, selections: {}, uploads: {}, remoteUploadRefs: {}, bubble: { geometry: {}, flipX: {}, designs: {}, decorationSources: {} } } } : {}) });
          tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error);
        });
        db.close();
        localStorage.removeItem("kakaotalk-theme-maker:last-platform:v1");
      }, { roleRecord });
      await page.goto("/template");
      await page.getByRole("tab", { name: "내 템플릿", exact: true }).click();
      await templateCard(page, "S4 test").click();
      const dialog = page.getByRole("dialog");
      if (flagsOn && admin) {
        await expect(dialog.getByRole("button", { name: "선택한 템플릿으로 시작" })).toBeVisible();
        await expect(dialog.getByText("iOS 사용 불가")).toHaveCount(0);
        if (roleRecord && process.env.S4_SCREENSHOT_DIR) {
          await page.screenshot({ path: `${process.env.S4_SCREENSHOT_DIR}/gallery-desktop.png` });
          await page.setViewportSize({ width: 390, height: 844 });
          await page.screenshot({ path: `${process.env.S4_SCREENSHOT_DIR}/gallery-mobile.png` });
        }
        await dialog.getByRole("button", { name: "선택한 템플릿으로 시작" }).click();
      } else {
        await expect(dialog.getByRole("button", { name: "Android 편집 계속하기" })).toBeVisible();
        await expect(dialog.getByRole("button", { name: "선택한 템플릿으로 시작" })).toHaveCount(0);
        await dialog.getByRole("button", { name: "Android 편집 계속하기" }).click();
      }
      await expect(page).toHaveURL(/\/edit$/);
      if (flagsOn && admin && roleRecord && process.env.S4_SCREENSHOT_DIR) {
        await expect(page.getByRole("button", { name: "편집 종료" })).toBeVisible();
      } else {
        await waitForEditorReady(page);
      }
      const expected = flagsOn && admin && roleRecord ? "ios" : "android";
      await expect.poll(() => page.evaluate(() => window.__editorDebug?.getPlatform())).toBe(expected);
      if (flagsOn && admin && roleRecord && process.env.S4_SCREENSHOT_DIR) {
        await expect(page.getByText("S4 test 템플릿을 불러왔습니다.")).toBeHidden();
        await page.screenshot({ path: `${process.env.S4_SCREENSHOT_DIR}/editor-mobile.png` });
        await page.setViewportSize({ width: 1280, height: 720 });
        await page.screenshot({ path: `${process.env.S4_SCREENSHOT_DIR}/editor-desktop.png` });
      }
    });
  }
}
