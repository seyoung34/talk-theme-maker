import type { Page } from "@playwright/test";
import { expectAutosaveSaved, uploadSlotImage, waitForEditorReady } from "./fixtures/editor";
import { openGalleryWithUserTemplate, startButton, templateCard } from "./fixtures/gallery";
import { expect, test } from "./fixtures/test";

type Phone = { kind: "held" | "modal" | "editor"; x: number; y: number; width: number; height: number };
type Sample = { at: number; state: string | null; skeleton: number; slots: number; phones: Phone[]; entryOpacity: number | null; loading: boolean };
declare global { interface Window { __phoneSamples?: Sample[]; __phoneSampling?: boolean; __editPushes?: number; __startedAt?: number } }

const templateName = "전환 테스트";
const payloadKey = "kakaotalk-theme-maker:template-start:v1";
const viewports = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } };
const roundTrips = Number(process.env.PHONE_TRANSITION_ROUND_TRIPS ?? 5);
/** 편집기가 폰보다 먼저 준비되면 `waiting`을 거치지 않는다. */
const finished = /^flying,(waiting,)?(flying,waiting,)?arriving,revealed,disposed$/;
const marks = (page: Page) => page.evaluate(() => performance.getEntriesByType("mark").map((entry) => entry.name).filter((name) => name.startsWith("tt-phone-transition-")).map((name) => name.slice("tt-phone-transition-".length)));

async function openModal(page: Page) {
  await templateCard(page, templateName).click();
  await expect(startButton(page)).toBeVisible();
  // 원본을 읽기 전에는 스켈레톤이라 이미지가 없고 버튼도 잠겨 있다.
  await expect(startButton(page)).toBeEnabled();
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
        const scrim = document.querySelector("[data-phone-transition-scrim]");
        const slots = [...document.querySelectorAll("[data-editor-skeleton-phone]")].filter((slot) => slot.getBoundingClientRect().width > 0 && getComputedStyle(slot).visibility !== "hidden").length;
        samples.push({ at: performance.now(), skeleton: scrim?.querySelector("[data-editor-skeleton]") ? opacityOf(scrim) : 0, slots, state: document.documentElement.getAttribute("data-phone-transition"), phones, entryOpacity: entry ? opacityOf(entry) : null, loading: Boolean(loading && getComputedStyle(loading).visibility !== "hidden") });
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
    window.addEventListener("click", () => { window.__startedAt = performance.now(); }, true);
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
    // 두 번째 누름은 삼켜지므로 첫 클릭 시각이 남는다.
    await startButton(page).evaluate((button: HTMLElement) => { button.click(); });
    const startedAt = await page.evaluate(() => window.__startedAt!);
    await startButton(page).click({ force: true, timeout: 1_000 }).catch(() => {});
    await expect(page).toHaveURL(/\/edit$/);
    await expect(page.getByRole("button", { name: "편집 종료" })).toBeVisible();
    await expect.poll(async () => (await marks(page)).join()).toMatch(finished);
    await expectNoResidue(page);
    await page.waitForTimeout(100);
    if (shots) await page.screenshot({ path: `${shots}/${name}-editor.png` });

    const samples = await page.evaluate(() => { window.__phoneSampling = false; return window.__phoneSamples!; });
    expect(samples.filter((sample) => sample.phones.length === 0), "폰이 없는 프레임").toEqual([]);
    expect(samples.filter((sample) => sample.entryOpacity !== null && sample.entryOpacity < 1), "등장 효과가 남은 프레임").toEqual([]);
    // 편집기를 기다리지 않고 누른 직후에 움직이기 시작한다.
    const origin = samples.find((sample) => sample.phones[0].kind === "modal")!.phones[0];
    const departed = samples.find(({ phones: [phone] }) => phone.kind === "held" && Math.hypot(phone.x - origin.x, phone.y - origin.y) + Math.abs(phone.width - origin.width) > 1)!;
    const departedMs = departed.at - startedAt;
    const { flyingMs, readyMs } = await page.evaluate((from) => {
      const at = (name: string) => performance.getEntriesByName(name).at(-1)!.startTime - from;
      return { flyingMs: at("tt-phone-transition-flying"), readyMs: at("tt-edit-preview-ready") };
    }, startedAt);
    expect(flyingMs, "이동을 시작시킨 시각").toBeLessThanOrEqual(100);
    // 화면에 보인 시각은 영상 녹화와 병렬 실행의 부하를 타므로 편집기 준비와의 순서만 단정하고 값은 기록한다.
    expect(departedMs, "움직임이 보인 시각").toBeLessThan(readyMs);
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
    // 준비 화면으로 미리 짚은 자리가 실제 자리와 같다. 다르면 도착한 뒤 한 번 더 움직인다.
    const steps = samples.flatMap(({ at, phones }) => phones.filter((phone) => phone.kind === "held").map((phone) => ({ at, phone })));
    const arrivedMs = steps.find(({ phone }) => Math.hypot(phone.x - landed.x, phone.y - landed.y) <= 1)!.at - startedAt;
    test.info().annotations.push({ type: "phone-transition", description: `${name}: flying ${flyingMs.toFixed(0)}ms, visible ${departedMs.toFixed(0)}ms, editor ready ${readyMs.toFixed(0)}ms, within 1px ${arrivedMs.toFixed(0)}ms` });
    console.log(test.info().annotations.at(-1)!.description);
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
  test(`${name}: 준비가 3초를 넘기면 폰은 먼저 착지하고 편집기 모양의 준비 화면이 기다린다`, async ({ page }) => {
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
    expect(await marks(page)).toEqual(["flying", "waiting"]);
    // 폰은 준비 화면의 폰 자리에 정확히 놓여 있다.
    const gap = await page.evaluate(() => {
      const held = document.querySelector("[data-phone-transition-phone]")!.getBoundingClientRect();
      const slot = [...document.querySelectorAll("[data-phone-transition-scrim] [data-editor-skeleton-phone]")].map((element) => element.getBoundingClientRect()).find((rect) => rect.width > 0)!;
      return Math.max(Math.abs(held.x - slot.x), Math.abs(held.y - slot.y), Math.abs(held.width - slot.width), Math.abs(held.height - slot.height));
    });
    expect(gap).toBeLessThanOrEqual(1);
    const shots = process.env.PHONE_TRANSITION_SCREENSHOT_DIR;
    if (shots) await page.screenshot({ path: `${shots}/${name}-skeleton.png` });
    await expect.poll(async () => (await marks(page)).join()).toMatch(finished);
    await expectNoResidue(page);
    const samples = await page.evaluate(() => { window.__phoneSampling = false; return window.__phoneSamples!; });
    expect(samples.filter((sample) => sample.loading), "로딩 화면이 보인 프레임").toEqual([]);
    expect(samples.filter((sample) => sample.state === "waiting" && sample.skeleton < 1), "준비 화면이 없는 대기 프레임").toEqual([]);
    expect(samples.filter((sample) => sample.state && sample.slots > 0), "폰 자리 표시가 폰과 겹친 프레임").toEqual([]);
    // 준비 화면은 한 번에 사라지지 않고, 다 걷힌 뒤에 폰을 바꾼다.
    expect(samples.filter((sample) => sample.state === "arriving" && sample.skeleton > 0.05 && sample.skeleton < 0.95).length, "교차 표시 프레임").toBeGreaterThan(1);
    expect(samples.filter((sample) => sample.state === "revealed" && sample.skeleton > 0.01), "준비 화면이 남은 채 바꾼 프레임").toEqual([]);
    // 착지한 자리에서 교체가 끝날 때까지 폰이 움직이지 않는다.
    const rest = samples.slice(samples.findIndex((sample) => sample.state === "waiting")).flatMap((sample) => sample.phones);
    for (const key of ["x", "y", "width", "height"] as const) expect(Math.max(...rest.map((phone) => phone[key])) - Math.min(...rest.map((phone) => phone[key])), `착지 뒤 ${key} 변화`).toBeLessThanOrEqual(1);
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

test("움직임 줄이기에서는 이동 없이 자리를 옮겨 놓고 바로 바꾼다", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openModal(page);
  await startButton(page).click();
  await waitForEditorReady(page);
  await expect.poll(() => marks(page)).toEqual(["waiting", "revealed", "disposed"]);
  await expectNoResidue(page);
});

test("느린 이동은 잠시 뒤 알리고 3초에 모달을 되돌려 다시 시작할 수 있다", async ({ page }) => {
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
  await expect(page.locator("html")).toHaveAttribute("data-phone-transition", /^(flying|waiting)$/);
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
    await expect(page.locator("html")).toHaveAttribute("data-phone-transition", /^(flying|waiting)$/);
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
  await expect(page.locator("html")).toHaveAttribute("data-phone-transition", /^(flying|waiting)$/);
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
  expect((await marks(page)).join()).toMatch(/^flying,(waiting,)?disposed$/);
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

test("최근 작업이 있으면 새 테마로 시작을 고른 뒤에만 폰을 옮긴다", async ({ page }) => {
  await openModalWithRecentWork(page);
  await startButton(page).click();
  await expect(page.getByRole("dialog", { name: "어떤 작업을 열까요?" })).toBeVisible();
  expect(await marks(page)).toEqual([]);
  await page.getByRole("button", { name: "선택한 내 템플릿 열기" }).click();
  await waitForEditorReady(page);
  await expect.poll(async () => (await marks(page)).join()).toMatch(finished);
  await expectNoResidue(page);
});

test("확인창이 닫히면 모달의 폰을 잠깐 보인 뒤 떠난다", async ({ page }) => {
  await openModalWithRecentWork(page);
  await startButton(page).click();
  await page.evaluate(() => { window.__phoneSampling = true; });
  await page.getByRole("button", { name: "선택한 내 템플릿 열기" }).click();
  await waitForEditorReady(page);
  await expectNoResidue(page);
  const { waited, samples } = await page.evaluate(() => {
    window.__phoneSampling = false;
    return { waited: performance.getEntriesByName("tt-phone-transition-flying").at(-1)!.startTime - window.__startedAt!, samples: window.__phoneSamples! };
  });
  expect(waited).toBeGreaterThanOrEqual(140);
  expect(waited).toBeLessThanOrEqual(600);
  expect(samples.filter((sample) => sample.phones.length === 0), "폰이 없는 프레임").toEqual([]);
});

for (const [name, viewport] of Object.entries(viewports)) {
  test(`${name}: 최근 작업도 보던 폰이 편집기로 옮겨 간다`, async ({ page }) => {
    // 업로드 도우미는 데스크톱 편집기에서 동작한다. 작업을 만든 뒤에 폭을 바꾼다.
    await openModalWithRecentWork(page);
    await page.setViewportSize(viewport);
    await page.getByRole("button", { name: "닫기", exact: true }).click();
    await page.getByRole("button", { name: "최근 작업 미리보기" }).click();
    const dialog = page.getByRole("dialog", { name: "최근 작업 미리보기" });
    await expect(dialog.locator(".skeleton-shimmer")).toHaveCount(0);
    await dialog.getByRole("button", { name: "이어서 편집" }).click();
    await expect(page.getByRole("button", { name: "편집 종료" })).toBeVisible();
    await expect.poll(async () => (await marks(page)).join()).toMatch(finished);
    await expectNoResidue(page);
  });
}

test("새로 시작한 뒤 이동을 기다리며 다시 눌러도 선택창이 열리지 않고, 폰이 사라지면 다시 고를 수 있다", async ({ page }) => {
  let release = () => {};
  // 모달을 열면 `/edit`를 미리 받으므로 그 전에 붙잡는다.
  await openModalWithRecentWork(page, async () => { release = await holdEditorRoute(page); });
  const conflict = page.getByRole("dialog", { name: "어떤 작업을 열까요?" });
  await startButton(page).click();
  await page.getByRole("button", { name: "선택한 내 템플릿 열기" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-phone-transition", /^(flying|waiting)$/);
  await startButton(page).click();
  await expect(page.locator("html")).toHaveAttribute("data-phone-transition", /^(flying|waiting)$/);
  await expect(conflict).toHaveCount(0);
  await expectNoResidue(page);
  await startButton(page).click();
  await expect(conflict).toBeVisible();
  await conflict.getByRole("button", { name: "최근 작업 이어서 편집" }).click();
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
