import { expect, test } from "./fixtures/test";
import type { Page } from "@playwright/test";
import { autosaveSettleTimeoutMs, expectAutosaveSaved, uploadSlotImage, waitForEditorReady } from "./fixtures/editor";
import { templateCard } from "./fixtures/gallery";

type Probe = { starts: string[]; firstEditorText: string | null };
declare global { interface Window { __handoffProbe?: Probe } }

const templateName = "인계 테스트";

test.beforeEach(async ({ page }) => {
  // 시작 payload와, 편집기가 DOM에 처음 붙은 순간의 내용을 기록한다. 클라이언트 이동이라 window가 유지된다.
  await page.addInitScript(() => {
    const probe: Probe = { starts: [], firstEditorText: null };
    window.__handoffProbe = probe;
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (value.includes("handoffId")) probe.starts.push(value);
      setItem.call(this, key, value);
    };
    new MutationObserver(() => {
      const entry = document.querySelector("[data-editor-entry]");
      if (entry && entry.textContent && probe.firstEditorText === null) probe.firstEditorText = entry.textContent;
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto("/edit");
  await waitForEditorReady(page);
  await page.evaluate(async (name) => {
    const canvas = document.createElement("canvas");
    canvas.width = 90; canvas.height = 160;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#2255aa"; context.fillRect(0, 0, 90, 160);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((value) => resolve(value!), "image/png"));
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const request = indexedDB.open("kakaotalk-theme-maker"); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("user-templates", "readwrite");
      tx.objectStore("user-templates").put({
        id: "handoff-test", name, templateId: "basic", platform: "android", createdAt: 1, updatedAt: 1, colors: {},
        uploads: { "android-main-background": [{ id: "bg", file: new File([blob], "bg.png", { type: "image/png" }), source: "user" }] },
        candidateSelections: { "android-main-background": "bg" },
        bubbleEdits: { geometry: {}, markers: {}, insets: {}, stretch: {}, flipX: {} },
      });
      tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, templateName);
  await page.goto("/template");
  await page.getByRole("tab", { name: "내 템플릿", exact: true }).click();
  await templateCard(page, templateName).click();
});

async function deleteTemplate(page: Page) {
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const request = indexedDB.open("kakaotalk-theme-maker"); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    await new Promise<void>((resolve) => { const tx = db.transaction("user-templates", "readwrite"); tx.objectStore("user-templates").delete("handoff-test"); tx.oncomplete = () => resolve(); });
    db.close();
  });
}

const blobUrls = () => Array.from(new Set(document.documentElement.innerHTML.match(/blob:[^"')&\s]+/g) ?? []));

test("내 템플릿은 최종 초안으로 처음 열리고 갤러리의 미리보기 URL을 이어 쓴다", async ({ page }) => {
  const dialog = page.getByRole("dialog");
  await expect.poll(() => dialog.innerHTML()).toContain("blob:");
  const modalUrl = (await dialog.innerHTML()).match(/blob:[^"')&\s]+/)![0];
  await dialog.getByRole("button", { name: "Android 편집 계속하기" }).click();
  await expect(page).toHaveURL(/\/edit$/);
  await waitForEditorReady(page);

  const probe = await page.evaluate(() => window.__handoffProbe!);
  expect(probe.starts).toHaveLength(1);
  expect(probe.firstEditorText).toContain(templateName);
  await expect.poll(() => page.evaluate(blobUrls)).toContain(modalUrl);
  // 인계 항목이 자기 참조를 놓은 뒤(5초)에도 편집기가 쓰는 동안은 살아 있어야 한다.
  await page.waitForTimeout(6_000);
  expect(await page.evaluate((url) => fetch(url).then((response) => response.ok, () => false), modalUrl)).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem("kakaotalk-theme-maker:editor-session:user:v1"))).not.toContain("handoffId");
});

test("그사이 삭제된 내 템플릿은 기본 테마 대신 복구 화면을 보인다", async ({ page }) => {
  await expect(page.getByRole("dialog")).toBeVisible();
  await deleteTemplate(page);
  await page.getByRole("dialog").getByRole("button", { name: "Android 편집 계속하기" }).click();
  await expect(page.getByRole("heading", { name: "저장한 템플릿을 찾을 수 없습니다." })).toBeVisible();
  await expect(page.getByRole("button", { name: "다시 시도" })).toBeVisible();
  if (process.env.HANDOFF_SCREENSHOT_DIR) {
    await page.screenshot({ path: `${process.env.HANDOFF_SCREENSHOT_DIR}/error-desktop.png` });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: `${process.env.HANDOFF_SCREENSHOT_DIR}/error-mobile.png` });
    await page.setViewportSize({ width: 1280, height: 720 });
  }
  expect(await page.evaluate(() => window.__handoffProbe!.firstEditorText)).toBeNull();
  await page.getByRole("button", { name: "기본 템플릿으로 시작" }).click();
  await waitForEditorReady(page);
});

test("새로 시작이 실패해 기본 템플릿으로 열어도 첫 편집 전에는 최근 작업이 남는다", async ({ page }) => {
  await page.goto("/edit");
  await waitForEditorReady(page);
  await uploadSlotImage(page, { name: "recent.png", rgb: [40, 170, 120] });
  await expectAutosaveSaved(page);
  const readAutosave = () => page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const request = indexedDB.open("kakaotalk-theme-maker"); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    const found: number[] = [];
    for (const name of Array.from(db.objectStoreNames)) {
      const records = await new Promise<{ id?: string; updatedAt: number }[]>((resolve) => { const request = db.transaction(name).objectStore(name).getAll(); request.onsuccess = () => resolve(request.result); });
      found.push(...records.filter((record) => record.id === "editor-autosave:user").map((record) => record.updatedAt));
    }
    db.close();
    return found;
  });
  const before = await readAutosave();
  expect(before).toHaveLength(1);

  await page.goto("/template");
  await page.getByRole("tab", { name: "내 템플릿", exact: true }).click();
  await templateCard(page, templateName).click();
  await deleteTemplate(page);
  await page.getByRole("button", { name: "Android 편집 계속하기" }).click();
  await page.getByRole("button", { name: "새로 시작" }).click();
  await page.getByRole("button", { name: "기본 템플릿으로 시작" }).click();
  await waitForEditorReady(page);
  // 자동 저장 debounce(2.5초)가 지나도 편집하지 않았으면 같은 레코드가 그대로 있어야 한다.
  await page.waitForTimeout(4_000);
  expect(await readAutosave()).toEqual(before);

  await uploadSlotImage(page, { name: "first-edit.png", rgb: [180, 70, 90] });
  await expect.poll(readAutosave, { timeout: autosaveSettleTimeoutMs }).not.toEqual(before);
  expect(await readAutosave()).toHaveLength(1);
});
