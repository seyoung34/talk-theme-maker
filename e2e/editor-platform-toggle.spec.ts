import { expect, test } from "./fixtures/test";
import { expectAutosaveSaved, readRenderedUploadImage, uploadSlotImage, waitForEditorReady } from "./fixtures/editor";
import type { Page } from "@playwright/test";

/**
 * role 모델 2b-2b — 편집기 플랫폼 토글과 기기 프레임 미리보기.
 *
 * 토글은 기능 플래그(`NEXT_PUBLIC_PLATFORM_TOGGLE_ENABLED=1`) + 읽기 플래그(`NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED=1`)
 * + 관리자 세션 + 일반 사용자 편집기에서만 보인다. 두 플래그는 빌드 시점 값이라, 켠 빌드와 끈 빌드에서 서로 다른 describe가 돈다.
 * 관리자 세션은 `/api/session` 응답을 모의해 만든다(공용 fixture의 비로그인 응답을 덮어쓴다).
 */
const toggleFlagOn = process.env.NEXT_PUBLIC_PLATFORM_TOGGLE_ENABLED?.trim() === "1";
const readFlagOn = process.env.NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED?.trim() === "1";
const flagsOn = toggleFlagOn && readFlagOn;
// role 모델 3a: 시스템 템플릿을 양쪽 variant 합쳐 열고 저장 없이 전환한다. 꺼짐(기본)이면 합침 표시가 있어도 전환은 거부된다.
const switchFlagOn = process.env.NEXT_PUBLIC_SYSTEM_TEMPLATE_SWITCH_ENABLED?.trim() === "1";

/** 자동 저장 레코드를 "시스템 템플릿에서 시작해 아직 내 템플릿으로 저장하지 않은 작업"으로 바꾼다(합침 표시는 선택). */
async function markAutosaveAsSystemTemplate(page: Page, roleMerge?: { variantIds: Record<string, string> }) {
  await page.evaluate(async (merge) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("kakaotalk-theme-maker");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("editor-autosave-drafts", "readwrite");
      const store = tx.objectStore("editor-autosave-drafts");
      const get = store.get("editor-autosave:user");
      get.onsuccess = () => {
        const record = get.result;
        record.source.activeSystemTemplate = {
          id: "system-template:e2e-android", bundleId: "system-bundle:e2e", title: "e2e 시스템 템플릿", tags: [], status: "published", visibility: "public", pricingType: "free",
          ...(merge ? { roleMerge: merge } : {}),
        };
        delete record.source.activeUserTemplate;
        store.put(record);
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, roleMerge);
}

const asAdmin = (page: Page) =>
  page.route("**/api/session", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ user: { email: "admin@example.test", displayName: "관리자" }, isAdmin: true }) }),
  );
const toggle = (page: Page) => page.getByRole("group", { name: "편집 플랫폼" });
// 채팅방 레이어는 항상 숨김으로 함께 렌더되므로, "보이는" 프레임만 센다.
const frame = (page: Page, platform: "android" | "ios") => page.locator(`[data-preview-frame="${platform}"]:visible`);

test.describe("플랫폼 토글 (토글·읽기 플래그를 켠 빌드)", () => {
  test.skip(!flagsOn, "NEXT_PUBLIC_PLATFORM_TOGGLE_ENABLED=1, NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED=1 빌드에서만 실행한다.");

  test("관리자 세션: 전환해도 값이 유지되고 새로고침 뒤 활성 플랫폼과 값이 돌아온다", async ({ page }) => {
    await asAdmin(page);
    await page.goto("/edit");
    await waitForEditorReady(page);
    await expect(toggle(page)).toBeVisible();
    await expect(toggle(page).getByRole("button", { name: "Android" })).toHaveAttribute("aria-pressed", "true");
    await expect(frame(page, "android")).toHaveCount(1);

    const uploaded = { name: "e2e-toggle.png", rgb: [200, 40, 120] as const, size: 24 };
    await uploadSlotImage(page, uploaded);
    await expectAutosaveSaved(page);
    expect((await readRenderedUploadImage(page)).rgb).toEqual([...uploaded.rgb]);

    await toggle(page).getByRole("button", { name: "iOS" }).click();
    await expect(toggle(page).getByRole("button", { name: "iOS" })).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => page.evaluate(() => localStorage.getItem("kakaotalk-theme-maker:last-platform:v1"))).toBe("ios");
    await expect(frame(page, "ios")).toHaveCount(1);
    await expect(frame(page, "android")).toHaveCount(0);
    // 같은 role의 값은 플랫폼이 바뀌어도 그대로 그려진다(값 복제 없음).
    expect((await readRenderedUploadImage(page)).rgb).toEqual([...uploaded.rgb]);

    // 전환 직후 자동 저장(debounce 2.5초)을 기다린 뒤 새로고침한다.
    await page.waitForTimeout(3_500);
    await expectAutosaveSaved(page);
    await page.reload();
    await page.getByRole("button", { name: "이어서 편집" }).click();
    await waitForEditorReady(page);
    await expect(toggle(page).getByRole("button", { name: "iOS" })).toHaveAttribute("aria-pressed", "true");
    expect((await readRenderedUploadImage(page)).rgb).toEqual([...uploaded.rgb]);

    await toggle(page).getByRole("button", { name: "Android" }).click();
    await expect(toggle(page).getByRole("button", { name: "Android" })).toHaveAttribute("aria-pressed", "true");
    expect((await readRenderedUploadImage(page)).rgb).toEqual([...uploaded.rgb]);
  });

  test("프레임은 채팅방·메인·탭·더보기에만 적용되고 잠금·공통 화면은 기존 표현을 유지한다", async ({ page }) => {
    await asAdmin(page);
    await page.goto("/edit");
    await waitForEditorReady(page);
    for (const name of ["친구·메인", "채팅·탭바", "더보기", "채팅방"]) {
      await page.getByRole("navigation", { name: "화면 선택" }).getByRole("button", { name }).click();
      await expect(page.locator("[data-preview-frame]:visible")).toHaveCount(1);
    }
    for (const name of ["잠금화면", "공통 리소스"]) {
      await page.getByRole("navigation", { name: "화면 선택" }).getByRole("button", { name }).click();
      await expect(page.locator("[data-preview-frame]:visible")).toHaveCount(0);
    }
  });

  test("일반 세션(관리자 아님): 토글 없이 데스크톱 프레임과 플랫폼 표시가 나온다", async ({ page }) => {
    await page.goto("/edit");
    await waitForEditorReady(page);
    await expect(toggle(page)).toHaveCount(0);
    await expect(page.locator("[data-platform-toggle]")).toHaveCount(0);
    await expect(page.locator("[data-preview-frame]:visible")).toHaveCount(1);
    await expect(page.getByText("Android", { exact: true }).first()).toBeVisible();
  });

  test("저장하지 않은 시스템 템플릿은 반대 플랫폼이 비활성이고 \"내 템플릿 저장 후 전환\"을 알린다", async ({ page }) => {
    await asAdmin(page);
    await page.goto("/edit");
    await waitForEditorReady(page);
    await uploadSlotImage(page, { name: "e2e-system.png", rgb: [20, 160, 90] });
    await expectAutosaveSaved(page);
    // 자동 저장 레코드를 "시스템 템플릿에서 시작해 아직 내 템플릿으로 저장하지 않은 작업"으로 바꿔 이어하기로 연다.
    await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open("kakaotalk-theme-maker");
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("editor-autosave-drafts", "readwrite");
        const store = tx.objectStore("editor-autosave-drafts");
        const get = store.get("editor-autosave:user");
        get.onsuccess = () => {
          const record = get.result;
          record.source.activeSystemTemplate = { id: "system-template:e2e", title: "e2e 시스템 템플릿", tags: [], status: "published", visibility: "public", pricingType: "free" };
          delete record.source.activeUserTemplate;
          store.put(record);
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    });
    await page.reload();
    await page.getByRole("button", { name: "이어서 편집" }).click();
    await waitForEditorReady(page);
    await expect(toggle(page).getByRole("button", { name: "iOS" })).toBeDisabled();
    await expect(toggle(page).getByRole("button", { name: "Android" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText("내 템플릿 저장 후 전환")).toBeVisible();
  });

  test("시스템 템플릿 전환 플래그가 꺼진 빌드: 합침 표시가 있어도 반대 플랫폼은 비활성이고 기존 안내를 보인다 (3a)", async ({ page }) => {
    test.skip(switchFlagOn, "NEXT_PUBLIC_SYSTEM_TEMPLATE_SWITCH_ENABLED가 꺼진 빌드에서만 실행한다.");
    await asAdmin(page);
    await page.goto("/edit");
    await waitForEditorReady(page);
    await uploadSlotImage(page, { name: "e2e-merged-off.png", rgb: [90, 30, 200] });
    await expectAutosaveSaved(page);
    await markAutosaveAsSystemTemplate(page, { variantIds: { android: "system-template:e2e-android", ios: "system-template:e2e-ios" } });
    await page.reload();
    await page.getByRole("button", { name: "이어서 편집" }).click();
    await waitForEditorReady(page);
    await expect(toggle(page).getByRole("button", { name: "iOS" })).toBeDisabled();
    await expect(page.getByText("내 템플릿 저장 후 전환")).toBeVisible();
  });

  test("양쪽 variant를 합쳐 연 시스템 템플릿은 저장 없이 전환되고 새로고침 뒤에도 유지된다 (3a)", async ({ page }) => {
    test.skip(!switchFlagOn, "NEXT_PUBLIC_SYSTEM_TEMPLATE_SWITCH_ENABLED=1 빌드에서만 실행한다.");
    await asAdmin(page);
    await page.goto("/edit");
    await waitForEditorReady(page);
    const uploaded = { name: "e2e-merged.png", rgb: [30, 90, 200] as const, size: 24 };
    await uploadSlotImage(page, uploaded);
    await expectAutosaveSaved(page);
    // 합침 자체(서버 variant 두 개 읽기)는 e2e 빌드에 Supabase가 없어 Vitest(useEditorBootstrap.systemMerge)가 덮는다.
    await markAutosaveAsSystemTemplate(page, { variantIds: { android: "system-template:e2e-android", ios: "system-template:e2e-ios" } });
    await page.reload();
    await page.getByRole("button", { name: "이어서 편집" }).click();
    await waitForEditorReady(page);
    await expect(toggle(page).getByRole("button", { name: "iOS" })).toBeEnabled();
    await expect(page.getByText("내 템플릿 저장 후 전환")).toHaveCount(0);

    await toggle(page).getByRole("button", { name: "iOS" }).click();
    await expect(toggle(page).getByRole("button", { name: "iOS" })).toHaveAttribute("aria-pressed", "true");
    expect((await readRenderedUploadImage(page)).rgb).toEqual([...uploaded.rgb]);

    await page.waitForTimeout(3_500);
    await expectAutosaveSaved(page);
    await page.reload();
    await page.getByRole("button", { name: "이어서 편집" }).click();
    await waitForEditorReady(page);
    await expect(toggle(page).getByRole("button", { name: "iOS" })).toHaveAttribute("aria-pressed", "true");
    await expect(toggle(page).getByRole("button", { name: "Android" })).toBeEnabled();
    await toggle(page).getByRole("button", { name: "Android" }).click();
    await expect(toggle(page).getByRole("button", { name: "Android" })).toHaveAttribute("aria-pressed", "true");
    expect((await readRenderedUploadImage(page)).rgb).toEqual([...uploaded.rgb]);
  });
});

test.describe("토글 플래그가 꺼진 빌드", () => {
  test.skip(toggleFlagOn, "NEXT_PUBLIC_PLATFORM_TOGGLE_ENABLED가 꺼진 빌드에서만 실행한다.");

  test("관리자 세션이어도 토글은 없고 데스크톱 프레임은 보이며 세션 요청도 늘지 않는다", async ({ page }) => {
    const sessionRequests: string[] = [];
    page.on("request", (request) => { if (request.url().includes("/api/session")) sessionRequests.push(request.url()); });
    await asAdmin(page);
    await page.goto("/edit");
    await waitForEditorReady(page);
    await expect(toggle(page)).toHaveCount(0);
    await expect(page.locator("[data-platform-toggle]")).toHaveCount(0);
    await expect(page.locator("[data-preview-frame]:visible")).toHaveCount(1);
    await expect(page.getByText("Android", { exact: true }).first()).toBeVisible();
    expect(sessionRequests).toHaveLength(0);
  });
});
