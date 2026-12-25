import type { Page } from "@playwright/test";
import { expectAutosaveSaved, uploadSlotImage, waitForEditorReady } from "./fixtures/editor";
import { openGalleryWithUserTemplate, templateCard } from "./fixtures/gallery";
import { expect, test } from "./fixtures/test";

type Phone = { kind: "held" | "modal" | "editor"; x: number; y: number; width: number; height: number };
type Sample = { state: string | null; phones: Phone[]; entryOpacity: number | null; loading: boolean };
declare global { interface Window { __phoneSamples?: Sample[]; __phoneSampling?: boolean; __editPushes?: number } }

const templateName = "전환 테스트";
const payloadKey = "kakaotalk-theme-maker:template-start:v1";
const viewports = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } };
const roundTrips = Number(process.env.PHONE_TRANSITION_ROUND_TRIPS ?? 5);
const startButton = (page: Page) => page.getByRole("dialog").getByRole("button", { name: /^(Android 편집 계속하기|선택한 템플릿으로 시작)$/ });
const marks = (page: Page) => page.evaluate(() => performance.getEntriesByType("mark").map((entry) => entry.name).filter((name) => name.startsWith("tt-phone-transition-")).map((name) => name.slice("tt-phone-transition-".length)));

async function openModal(page: Page) {
  await templateCard(page, templateName).click();
  await expect(startButton(page)).toBeVisible();
  // 폰 이미지를 다 받기 전에 누르면 일부러 폰을 만들지 않는다.
  await expect.poll(() => page.getByRole("dialog").locator("[data-preview-frame] img").evaluateAll((images) => images.every((image) => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0))).toBe(true);
}

/** 전환이 남긴 것이 없는가. */
async function expectNoResidue(page: Page) {
  await expect.poll(() => page.evaluate(() => ({
    held: document.querySelector(".tt-phone-transition-layer")!.childElementCount,
    hidden: document.querySelectorAll("[data-phone-transition-source]").length,
    flags: document.documentElement.getAttributeNames().filter((name) => name.startsWith("data-phone-transition")),
    status: document.querySelector(".tt-phone-transition-status")!.textContent,
  }))).toEqual({ held: 0, hidden: 0, flags: [], status: "" });
}

/** `/edit` 응답을 붙잡아 느린 이동을 만든다. 돌려준 함수로 풀어 준다. */
async function holdEditorRoute(page: Page) {
  let release = () => {};
  const released = new Promise<void>((resolve) => { release = resolve; });
  await page.route((url) => url.pathname === "/edit", async (route) => {
    await released;
    await route.continue().catch(() => {});
  });
  return release;
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const samples: Sample[] = [];
    window.__phoneSamples = samples;
    // 편집기의 이탈 방지용 이력은 빼고, 라우터가 `/edit`로 보낸 횟수만 센다.
    window.__editPushes = 0;
    const pushState = history.pushState;
    history.pushState = function (data: unknown, unused: string, url?: string | URL | null) {
      if (url && new URL(url, location.href).pathname === "/edit" && !(data as { kakaoThemeEditorExitGuard?: boolean } | null)?.kakaoThemeEditorExitGuard) window.__editPushes! += 1;
      pushState.call(this, data, unused, url);
    };
    const opacityOf = (element: Element) => {
      let opacity = 1;
      for (let node: Element | null = element; node; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity);
      return opacity;
    };
    const look = () => {
      if (window.__phoneSampling) {
        const phones: Phone[] = [];
        for (const element of document.querySelectorAll("[data-preview-frame], [data-phone-transition-phone]")) {
          if (getComputedStyle(element).visibility === "hidden" || opacityOf(element) < 0.01) continue;
          const { x, y, width, height } = element.getBoundingClientRect();
          phones.push({ kind: element.matches("[data-phone-transition-phone]") ? "held" : element.closest("[data-editor-entry]") ? "editor" : "modal", x, y, width, height });
        }
        const entry = document.querySelector("[data-editor-entry]");
        const loading = document.querySelector("[data-editor-loading]");
        samples.push({ state: document.documentElement.getAttribute("data-phone-transition"), phones, entryOpacity: entry ? opacityOf(entry) : null, loading: Boolean(loading && getComputedStyle(loading).visibility !== "hidden") });
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await openGalleryWithUserTemplate(page, templateName);
});

for (const [name, viewport] of Object.entries(viewports)) {
  test(`${name}: 폰이 끊기지 않고 편집기 자리로 옮겨 간다`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openModal(page);
    const shots = process.env.PHONE_TRANSITION_SCREENSHOT_DIR;
    if (shots) await page.screenshot({ path: `${shots}/${name}-modal.png` });
    await page.evaluate(() => { window.__phoneSampling = true; });
    await startButton(page).dblclick();
    await expect(page).toHaveURL(/\/edit$/);
    await expect(page.getByRole("button", { name: "편집 종료" })).toBeVisible();
    await expect.poll(() => marks(page)).toEqual(["holding", "measured", "moving", "revealed", "disposed"]);
    await expectNoResidue(page);
    await page.waitForTimeout(100);
    if (shots) await page.screenshot({ path: `${shots}/${name}-editor.png` });

    const samples = await page.evaluate(() => { window.__phoneSampling = false; return window.__phoneSamples!; });
    expect(samples.filter((sample) => sample.phones.length === 0), "폰이 없는 프레임").toEqual([]);
    expect(samples.filter((sample) => sample.entryOpacity !== null && sample.entryOpacity < 1), "등장 효과가 남은 프레임").toEqual([]);
    // 두 폰이 함께 보이는 것은 같은 자리에 겹친 교차 표시뿐이다.
    for (const { phones } of samples.filter((sample) => sample.phones.length > 1)) {
      expect(phones).toHaveLength(2);
      for (const key of ["x", "y", "width", "height"] as const) expect(Math.abs(phones[0][key] - phones[1][key]), `겹친 폰의 ${key}`).toBeLessThanOrEqual(1.5);
    }
    // 착지 직전의 복제본과 직후의 실제 폰이 같은 자리다.
    const lastHeld = samples.flatMap((sample) => sample.phones).filter((phone) => phone.kind === "held").at(-1)!;
    const landed = samples.at(-1)!.phones[0];
    expect(landed.kind).toBe("editor");
    for (const key of ["x", "y", "width", "height"] as const) expect(Math.abs(lastHeld[key] - landed[key]), `착지 ${key}`).toBeLessThanOrEqual(1);
    // 더블 클릭해도 이력은 하나만 늘어난다.
    expect(await page.evaluate(() => window.__editPushes)).toBe(1);
  });
}

/** `/edit`에서 내 템플릿 레코드를 `delay`ms 뒤에 돌려준다. 트랜잭션이 닫히지 않게 같은 읽기를 되풀이한다. */
async function delayTemplateRecord(page: Page, delay: number) {
  await page.evaluate((ms) => {
    const get = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function (key) {
      const request = get.call(this, key);
      if (this.name !== "user-templates" || location.pathname !== "/edit") return request;
      const readyAt = performance.now() + ms;
      let handler: ((event: unknown) => void) | null = null;
      Object.defineProperty(request, "onsuccess", { get: () => handler, set: (next) => { handler = next; } });
      const wait = () => {
        if (performance.now() < readyAt) get.call(this, key).onsuccess = wait;
        else handler?.call(request, { target: request });
      };
      request.addEventListener("success", wait);
      return request;
    };
  }, delay);
}

for (const [name, viewport] of Object.entries(viewports)) {
  test(`${name}: 준비가 3초를 넘겨도 로딩 화면이 겹치지 않고 폰이 이어서 옮겨 간다`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openModal(page);
    await delayTemplateRecord(page, 3_500);
    await page.evaluate(() => { window.__phoneSampling = true; });
    await startButton(page).click();
    await expect(page.locator("[data-editor-loading]")).toBeAttached();
    await expect(page.getByText("편집기를 준비하고 있어요")).toBeVisible();
    await expect(page.locator("[data-editor-loading]")).toBeHidden();
    // 가려진 화면은 클릭도 포커스도 받지 않는다.
    const leaked = await page.evaluateHandle(() => {
      const events: string[] = [];
      for (const type of ["pointerdown", "click", "focusin"]) document.addEventListener(type, () => events.push(type));
      return events;
    });
    await page.mouse.click(viewport.width / 2, 40);
    await page.keyboard.press("Tab");
    expect(await leaked.jsonValue()).toEqual([]);
    expect(await marks(page)).toEqual(["holding"]);
    await expect.poll(() => marks(page)).toEqual(["holding", "measured", "moving", "revealed", "disposed"]);
    await expectNoResidue(page);
    const samples = await page.evaluate(() => { window.__phoneSampling = false; return window.__phoneSamples!; });
    expect(samples.filter((sample) => sample.loading), "로딩 화면이 보인 프레임").toEqual([]);
    expect(samples.filter((sample) => sample.phones.length === 0), "폰이 없는 프레임").toEqual([]);
  });
}

for (const [steps, label] of ["친구", "채팅목록", "채팅방", "프로필"].entries()) {
  test(`${label} 화면의 복제본은 원본과 배치가 같다`, async ({ page }) => {
    await openModal(page);
    for (let step = 0; step < steps; step += 1) await page.getByRole("button", { name: "다음 화면" }).click();
    await page.waitForTimeout(500);
    // 누른 직후 같은 작업 안에서, 원본이 사라지기 전에 비교한다.
    const { count, worst, blank } = await startButton(page).evaluate((button: HTMLElement) => {
      const source = document.querySelector("[data-preview-frame]")!;
      button.click();
      const clone = document.querySelector("[data-phone-transition-phone]")!;
      const pairs = [source, ...source.querySelectorAll("*")].map((element, index) => [element, [clone, ...clone.querySelectorAll("*")][index]] as const);
      const painted = (canvas: Element) => (canvas as HTMLCanvasElement).getContext("2d")!.getImageData(0, 0, (canvas as HTMLCanvasElement).width, (canvas as HTMLCanvasElement).height).data.some((value) => value > 0);
      return {
        count: pairs.length,
        worst: Math.max(...pairs.map(([a, b]) => { const from = a.getBoundingClientRect(); const to = b.getBoundingClientRect(); return Math.max(Math.abs(from.x - to.x), Math.abs(from.y - to.y), Math.abs(from.width - to.width), Math.abs(from.height - to.height)); })),
        blank: pairs.filter(([a, b]) => a instanceof HTMLCanvasElement && painted(a) && !painted(b)).length,
      };
    });
    expect(count).toBeGreaterThan(5);
    expect(worst).toBeLessThanOrEqual(0.5);
    expect(blank).toBe(0);
    await expect(page).toHaveURL(/\/edit$/);
    await expectNoResidue(page);
  });
}

test("움직임 줄이기에서는 이동 없이 바로 바꾼다", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openModal(page);
  await startButton(page).click();
  await waitForEditorReady(page);
  await expect.poll(() => marks(page)).toEqual(["holding", "measured", "revealed", "disposed"]);
  await expectNoResidue(page);
});

test("느린 이동은 400ms에 알리고 3초에 모달을 되돌려 다시 시작할 수 있다", async ({ page }) => {
  const release = await holdEditorRoute(page);
  await openModal(page);
  await startButton(page).click();
  await expect(page.getByText("편집기를 준비하고 있어요")).toBeVisible();
  await expectNoResidue(page);
  await expect(page).toHaveURL(/\/template/);
  await expect(page.getByRole("dialog").locator("[data-preview-frame]")).toHaveCSS("opacity", "1");
  release();
  // 붙잡혀 있던 첫 이동이 먼저 끝나면 버튼은 이미 없다.
  await startButton(page).click({ timeout: 2_000 }).catch(() => {});
  await expect(page).toHaveURL(/\/edit$/);
  await waitForEditorReady(page);
  await expectNoResidue(page);
});

test("이동을 기다리다 뒤로 가면 폰과 시작 요청을 함께 거둔다", async ({ page }) => {
  const release = await holdEditorRoute(page);
  await openModal(page);
  await startButton(page).click();
  await expect(page.locator("html")).toHaveAttribute("data-phone-transition", "holding");
  expect(await page.evaluate((key) => localStorage.getItem(key), payloadKey)).not.toBeNull();
  await page.goBack();
  await expectNoResidue(page);
  expect(await page.evaluate((key) => localStorage.getItem(key), payloadKey)).toBeNull();
  release();
});

for (const [name, finish] of Object.entries({
  "3초가 지나": async () => {},
  "화면 폭이 바뀌어": async (page: Page) => { await page.setViewportSize({ width: 900, height: 700 }); },
})) {
  test(`${name} 폰이 먼저 사라진 뒤 뒤로 가도 시작 요청을 거둔다`, async ({ page }) => {
    const release = await holdEditorRoute(page);
    await openModal(page);
    await startButton(page).click();
    await expect(page.locator("html")).toHaveAttribute("data-phone-transition", "holding");
    await finish(page);
    await expectNoResidue(page);
    expect(await page.evaluate((key) => localStorage.getItem(key), payloadKey)).not.toBeNull();
    await page.goBack();
    await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), payloadKey)).toBeNull();
    release();
  });
}

test("이동을 기다리다 이전 문서로 돌아가도 시작 요청을 거둔다", async ({ page }) => {
  await page.goto("/guide");
  await page.goto("/template?tab=personal");
  const release = await holdEditorRoute(page);
  await openModal(page);
  await startButton(page).click();
  await expect(page.locator("html")).toHaveAttribute("data-phone-transition", "holding");
  await page.goBack();
  await expect(page).toHaveURL(/\/guide$/);
  expect(await page.evaluate((key) => localStorage.getItem(key), payloadKey)).toBeNull();
  release();
});

test("삭제된 템플릿의 오류 화면은 폰이 가리지 않는다", async ({ page }) => {
  await openModal(page);
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const request = indexedDB.open("kakaotalk-theme-maker"); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    await new Promise<void>((resolve) => { const tx = db.transaction("user-templates", "readwrite"); tx.objectStore("user-templates").delete("handoff-test"); tx.oncomplete = () => resolve(); });
    db.close();
  });
  await startButton(page).click();
  await expect(page.getByRole("heading", { name: "저장한 템플릿을 찾을 수 없습니다." })).toBeVisible();
  await expectNoResidue(page);
  expect(await marks(page)).toEqual(["holding", "disposed"]);
});

test("다른 탭이 편집 중이면 잠금 화면을 가리지 않는다", async ({ page, context }) => {
  const other = await context.newPage();
  await other.goto("/edit");
  await waitForEditorReady(other);
  await openModal(page);
  await startButton(page).click();
  await expect(page.getByRole("heading", { name: "다른 탭에서 편집 중입니다." })).toBeVisible();
  await expectNoResidue(page);
});

async function openModalWithRecentWork(page: Page, beforeGallery: () => Promise<void> = async () => {}) {
  await page.goto("/edit");
  await waitForEditorReady(page);
  await uploadSlotImage(page, { name: "recent.png", rgb: [40, 170, 120] });
  await expectAutosaveSaved(page);
  await beforeGallery();
  await page.goto("/template");
  await page.getByRole("tab", { name: "내 템플릿", exact: true }).click();
  await openModal(page);
}

test("최근 작업이 있으면 새로 시작을 고른 뒤에만 폰을 옮긴다", async ({ page }) => {
  await openModalWithRecentWork(page);
  await startButton(page).click();
  await expect(page.getByRole("dialog", { name: "최근 작업이 있어요" })).toBeVisible();
  expect(await marks(page)).toEqual([]);
  await page.getByRole("button", { name: "새로 시작" }).click();
  await waitForEditorReady(page);
  await expect.poll(() => marks(page)).toEqual(["holding", "measured", "moving", "revealed", "disposed"]);
  await expectNoResidue(page);
});

test("새로 시작한 뒤 이동을 기다리며 다시 눌러도 선택창이 열리지 않고, 폰이 사라지면 다시 고를 수 있다", async ({ page }) => {
  let release = () => {};
  // 모달을 열면 `/edit`를 미리 받으므로 그 전에 붙잡는다.
  await openModalWithRecentWork(page, async () => { release = await holdEditorRoute(page); });
  const conflict = page.getByRole("dialog", { name: "최근 작업이 있어요" });
  await startButton(page).click();
  await page.getByRole("button", { name: "새로 시작" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-phone-transition", "holding");
  await startButton(page).click();
  await expect(page.locator("html")).toHaveAttribute("data-phone-transition", "holding");
  await expect(conflict).toHaveCount(0);
  await expectNoResidue(page);
  await startButton(page).click();
  await expect(conflict).toBeVisible();
  await conflict.getByRole("button", { name: "최근 작업 계속하기" }).click();
  release();
  await expect(page).toHaveURL(/\/edit$/);
  await waitForEditorReady(page);
});

test(`${roundTrips}번 오가도 남는 것이 없다`, async ({ page }) => {
  test.setTimeout(60_000 + roundTrips * 10_000);
  for (let trip = 0; trip < roundTrips; trip += 1) {
    await openModal(page);
    await startButton(page).click();
    await waitForEditorReady(page);
    await expectNoResidue(page);
    await page.goBack();
    await expect(page).toHaveURL(/\/template/);
    await expectNoResidue(page);
    const tab = page.getByRole("tab", { name: "내 템플릿", exact: true });
    if (await tab.getAttribute("aria-selected") !== "true") await tab.click();
  }
  expect((await marks(page)).filter((state) => state === "revealed")).toHaveLength(roundTrips);
});
