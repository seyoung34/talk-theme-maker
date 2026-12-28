import { readFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures/test";
import { autosaveSettleTimeoutMs, expectAutosaveSaved, uploadSlotImage, waitForEditorReady } from "./fixtures/editor";
import { openGalleryWithUserTemplate, startButton, templateCard } from "./fixtures/gallery";
import { createSolidPng } from "./fixtures/image";

/**
 * 서버 AI 이력으로 편집을 시작하는 흐름. 계정 API는 `page.route`로 대신한다.
 *
 * 직전에 연 템플릿의 세션 사본이 있을 때 `?aiJob`이 그 템플릿을 열고 덮어쓰던 문제의 회귀 테스트다.
 */
const flagOn = process.env.NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED?.trim() === "1";
const aiTitle = "봄날 고양이";
const previousName = "직전 내 템플릿";
const resumeHeading = "어떤 작업을 열까요?";

const manifest = JSON.parse(readFileSync(path.join(process.cwd(), "lib/theme/engineResult/fixtures/fake-provider-result.json"), "utf8")) as { jobId: string; assets: { path: string; bytes: number; width: number; height: number }[] };
const mascot = readFileSync(path.join(process.cwd(), "lib/theme/engineResult/compose/fixtures/fake-mascot.png"));
const pngBySize = new Map<string, Buffer>();
const files = new Map(manifest.assets.map((asset) => {
  if (asset.path.startsWith("processed/")) return [asset.path, mascot];
  const key = `${asset.width}x${asset.height}`;
  if (!pngBySize.has(key)) pngBySize.set(key, createSolidPng(asset.width, asset.height, [240, 120, 60]));
  return [asset.path, pngBySize.get(key)!];
}));
const { jobId } = manifest;
for (const asset of manifest.assets) asset.bytes = files.get(asset.path)!.length;

/** `failing`이 참인 동안 상세 조회가 실패한다. `hold`를 주면 상세 응답을 그 약속까지 붙잡는다. */
async function mockAiJobs(page: Page, state: { failing?: boolean; hold?: Promise<void> } = {}) {
  const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });
  const item = (id: string, status: string, titleKo: string) => ({ jobId: `history-${id}`, engineJobId: id, status, cleanupState: null, concept: "고양이", titleKo, summaryKo: null, thumbnailUrl: null, latestRevision: 1, createdAt: "2026-12-20T00:00:00Z", updatedAt: "2026-12-20T00:00:00Z" });
  await page.route(/\/api\/ai\/jobs(\?.*)?$/, (route) => route.fulfill(json({ items: [item(jobId, "settled", aiTitle), item("engine-running", "running", "만드는 중"), item("engine-refunded", "refunded", "실패한 작업")], nextCursor: null })));
  await page.route(`**/api/ai/jobs/${jobId}/detail`, async (route) => {
    await state.hold;
    await route.fulfill(state.failing ? json({ error: "unavailable" }, 500) : json({ engineJobId: jobId, concept: "고양이", titleKo: aiTitle, thread: [], cleanupState: null }));
  });
  await page.route(`**/api/ai/jobs/${jobId}/manifest**`, (route) => route.fulfill(json(manifest)));
  await page.route(`**/api/ai/jobs/${jobId}/files/**`, (route) => {
    const name = decodeURIComponent(new URL(route.request().url()).pathname.split("/files/")[1]);
    return route.fulfill({ status: 200, contentType: "image/png", body: files.get(name)! });
  });
}

/** 내 템플릿을 한 번 열어 세션 사본을 남긴다. */
async function openUserTemplateFirst(page: Page) {
  await openGalleryWithUserTemplate(page, previousName);
  await templateCard(page, previousName).click();
  await startButton(page).click();
  await waitForEditorReady(page);
  await expect(page.getByRole("button", { name: previousName, exact: true }).filter({ visible: true })).toBeVisible();
}

const readStore = (page: Page, store: string, key: string) => page.evaluate(async ([name, id]) => {
  const db = await new Promise<IDBDatabase>((resolve, reject) => { const request = indexedDB.open("kakaotalk-theme-maker"); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  const record = await new Promise<{ name?: string; updatedAt: number; source?: { templateName?: string } } | undefined>((resolve) => { const request = db.transaction(name).objectStore(name).get(id); request.onsuccess = () => resolve(request.result); });
  db.close();
  return record ? { name: record.name, updatedAt: record.updatedAt, templateName: record.source?.templateName } : null;
}, [store, key]);
const readRecentWork = (page: Page) => readStore(page, "editor-autosave-drafts", "editor-autosave:user");
const projectName = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).filter({ visible: true });

async function makeRecentWork(page: Page) {
  await page.goto("/edit");
  await waitForEditorReady(page);
  await uploadSlotImage(page, { name: "recent.png", rgb: [40, 170, 120] });
  await expectAutosaveSaved(page);
}

test.describe("AI 이력에서 시작", () => {
  test.skip(!flagOn, "AI 결과 적용은 읽기 플래그를 켠 빌드(NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED=1)에서만 동작한다.");

  test("AI 생성 확인을 닫거나 최근 작업을 선택하면 생성 요청을 보내지 않는다", async ({ page }) => {
    test.skip(process.env.NEXT_PUBLIC_AI_SETTINGS_ENABLED !== "1", "AI 생성이 켜진 빌드에서 실행한다.");
    await makeRecentWork(page);
    let submissions = 0;
    await page.route("**/api/session", (route) => route.fulfill({ json: { user: { id: "test" }, isAdmin: false } }));
    await page.route("**/api/ai/jobs", (route) => {
      if (route.request().method() === "POST") submissions++;
      return route.fulfill({ json: { items: [] } });
    });
    await page.goto("/template?tab=ai");
    await page.getByRole("textbox", { name: "테마 컨셉" }).fill("봄날 고양이");
    const submit = page.getByRole("button", { name: "AI로 테마 만들기" });
    await submit.click();
    const dialog = page.getByRole("dialog", { name: resumeHeading });
    await expect(dialog.getByRole("button", { name: "AI 테마 생성하기" })).toBeVisible();
    await expect(dialog).toContainText("봄날 고양이");
    await dialog.getByRole("button", { name: "닫기" }).click();
    await submit.click();
    await dialog.getByRole("button", { name: "최근 작업 이어서 편집" }).click();
    await waitForEditorReady(page);
    expect(submissions).toBe(0);
  });

  test("직전 템플릿을 보이지 않고 로딩을 유지하다 AI 테마를 새 작업으로 연다", async ({ page }) => {
    await openUserTemplateFirst(page);
    let release = () => {};
    await mockAiJobs(page, { hold: new Promise<void>((resolve) => { release = resolve; }) });
    await page.goto(`/edit?aiJob=${jobId}`);
    await expect(page.getByText("AI 테마를 불러오는 중이에요.").first()).toBeAttached();
    await page.waitForTimeout(1_000);
    await expect(page.getByRole("button", { name: previousName })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "편집 종료" })).toHaveCount(0);
    release();
    await waitForEditorReady(page);
    await expect(projectName(page, aiTitle)).toBeVisible();
    await expect(page).toHaveURL(/\/edit$/);

    // 저장하면 직전 템플릿이 아니라 새 템플릿이 된다.
    await page.getByRole("button", { name: "내 템플릿으로 저장" }).click();
    await page.getByRole("button", { name: "저장", exact: true }).click();
    await expect(page.getByRole("heading", { name: "내 템플릿 저장" })).toHaveCount(0);
    expect(await readStore(page, "user-templates", "handoff-test")).toMatchObject({ name: previousName, updatedAt: 1 });
  });

  test("불러오지 못하면 다른 테마 대신 오류 화면을 보이고, 다시 시도하면 열린다", async ({ page }) => {
    await openUserTemplateFirst(page);
    const state = { failing: true };
    await mockAiJobs(page, state);
    await page.goto(`/edit?aiJob=${jobId}`);
    await expect(page.getByRole("heading", { name: "AI 테마를 불러오지 못했어요" })).toBeVisible();
    await expect(page.getByRole("link", { name: "내 템플릿으로" })).toHaveAttribute("href", "/template?tab=personal");
    await expect(page.getByText(previousName)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "기본 템플릿으로 시작" })).toHaveCount(0);
    if (process.env.AI_RESUME_SCREENSHOT_DIR) {
      await page.screenshot({ path: `${process.env.AI_RESUME_SCREENSHOT_DIR}/error-desktop.png` });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({ path: `${process.env.AI_RESUME_SCREENSHOT_DIR}/error-mobile.png` });
      await page.setViewportSize({ width: 1280, height: 720 });
    }
    state.failing = false;
    await page.getByRole("button", { name: "다시 시도" }).click();
    await waitForEditorReady(page);
    await expect(projectName(page, aiTitle)).toBeVisible();
  });

  test("주소로 바로 열면 최근 작업을 물어보고, 새 테마를 골라도 첫 편집 전에는 지우지 않는다", async ({ page }) => {
    await makeRecentWork(page);
    const before = await readRecentWork(page);
    await mockAiJobs(page);
    await page.goto(`/edit?aiJob=${jobId}`);
    await expect(page.getByRole("heading", { name: resumeHeading })).toBeVisible();
    await page.getByRole("button", { name: "요청한 AI 테마 열기" }).click();
    await waitForEditorReady(page);
    await expect(projectName(page, aiTitle)).toBeVisible();
    // 자동 저장 debounce(2.5초)가 지나도 편집하지 않았으면 그대로여야 한다.
    await page.waitForTimeout(4_000);
    expect(await readRecentWork(page)).toEqual(before);
    await uploadSlotImage(page, { name: "first-edit.png", rgb: [180, 70, 90] });
    await expect.poll(async () => (await readRecentWork(page))?.templateName, { timeout: autosaveSettleTimeoutMs }).toBe(aiTitle);
  });

  test("주소로 바로 열어 이어서 편집을 고르면 AI 테마를 열지 않고, 새로고침해도 다시 묻지 않는다", async ({ page }) => {
    await makeRecentWork(page);
    await mockAiJobs(page);
    await page.goto(`/edit?aiJob=${jobId}`);
    await page.getByRole("button", { name: "최근 작업 이어서 편집" }).click();
    await waitForEditorReady(page);
    await expect(page.getByText("내 업로드").first()).toBeVisible();
    await expect(projectName(page, aiTitle)).toHaveCount(0);
    await expect(page).toHaveURL(/\/edit$/);
    await page.reload();
    await waitForEditorReady(page);
    await expect(page.getByRole("heading", { name: resumeHeading })).toHaveCount(0);
  });

  test("교체 안내는 선택 전에 보이고 AI 결과를 불러오는 동안에는 로딩 안내만 보인다", async ({ page }) => {
    await makeRecentWork(page);
    let release = () => {};
    await mockAiJobs(page, { hold: new Promise<void>((resolve) => { release = resolve; }) });
    await page.goto(`/edit?aiJob=${jobId}`);
    const replaceNotice = page.getByText("자동 저장하면 최근 작업이 교체돼요.", { exact: false });
    await expect(replaceNotice).toBeVisible();
    await page.getByRole("button", { name: "요청한 AI 테마 열기" }).click();
    await expect(page.getByText("AI 테마를 불러오는 중이에요.").first()).toBeVisible();
    await expect(replaceNotice).toHaveCount(0);
    release();
    await expect(projectName(page, aiTitle)).toBeVisible();
    await expect(replaceNotice).toHaveCount(0);
    await expect(page.locator(".tt-editor-loading-status")).toHaveCount(0);
  });

  for (const viewport of [{ name: "desktop", width: 1280, height: 720 }, { name: "mobile", width: 390, height: 844 }]) {
    test(`갤러리 카드는 완료된 작업만 합성 썸네일로 보이고 모달에서 이어서 편집한다 (${viewport.name})`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await mockAiJobs(page);
      await page.goto("/template?tab=personal");
      const card = templateCard(page, aiTitle);
      await expect(card.locator('[data-card-thumbnail="ready"]:visible')).toHaveCount(1);
      await expect(templateCard(page, "만드는 중")).toHaveCount(0);
      await expect(templateCard(page, "실패한 작업")).toHaveCount(0);
      const shot = async (name: string) => { if (process.env.AI_RESUME_SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.AI_RESUME_SCREENSHOT_DIR}/${name}-${viewport.name}.png` }); };
      await shot("gallery");
      await card.click();
      const dialog = page.getByRole("dialog", { name: `${aiTitle} 미리보기` });
      await expect(dialog).toBeVisible();
      await expect(page).toHaveURL(/\/template/);
      await expect(dialog.locator(".skeleton-shimmer")).toHaveCount(0);
      await page.waitForTimeout(500);
      await shot("modal");
      await dialog.getByRole("button", { name: "이어서 편집" }).click();
      await expect(page).toHaveURL(/\/edit$/);
      await expect(page.getByRole("button", { name: "편집 종료" })).toBeVisible();
      await expect.poll(() => page.evaluate(() => performance.getEntriesByType("mark").map((entry) => entry.name).filter((name) => name.startsWith("tt-phone-transition-")).join())).toMatch(/^tt-phone-transition-flying,.*tt-phone-transition-revealed,tt-phone-transition-disposed$/);
      await shot("editor");
    });
  }
});
