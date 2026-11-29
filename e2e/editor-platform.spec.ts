import { expect, test } from "./fixtures/test";
import { expectAutosaveSaved, readRenderedUploadImage, uploadSlotImage, waitForEditorReady } from "./fixtures/editor";
import { createSolidPng } from "./fixtures/image";

test("양 플랫폼의 이미지가 전환과 새로고침 뒤에도 각각 보존된다", async ({ page }) => {
  await page.goto("/edit");
  await waitForEditorReady(page);
  await uploadSlotImage(page, { name: "android.png", rgb: [220, 30, 90] });
  const android = await readRenderedUploadImage(page);

  await page.getByRole("group", { name: "편집 플랫폼" }).getByRole("button", { name: "iOS" }).click();
  await uploadSlotImage(page, { name: "ios.png", rgb: [30, 90, 220] });
  const ios = await readRenderedUploadImage(page);
  expect(ios.rgb).toEqual([30, 90, 220]);
  await expectAutosaveSaved(page);

  await page.reload();
  const resume = page.getByRole("button", { name: "이어서 편집" });
  await expect(resume).toBeVisible();
  await resume.click();
  await waitForEditorReady(page);
  expect(await readRenderedUploadImage(page)).toEqual(ios);
  await page.getByRole("group", { name: "편집 플랫폼" }).getByRole("button", { name: "Android" }).click();
  expect(await readRenderedUploadImage(page)).toEqual(android);
  await page.getByRole("group", { name: "편집 플랫폼" }).getByRole("button", { name: "iOS" }).click();
  expect(await readRenderedUploadImage(page)).toEqual(ios);

  await page.getByRole("button", { name: "내 템플릿으로 저장" }).click();
  await page.getByPlaceholder("템플릿 이름").fill("두 플랫폼 테스트");
  await page.getByRole("dialog", { name: "내 템플릿 저장" }).getByRole("button", { name: "저장", exact: true }).click();
  await expect(page.getByText("두 플랫폼 테스트 템플릿을 이 브라우저에 저장했습니다.")).toBeVisible();
  await page.reload();
  await waitForEditorReady(page);
  expect(await readRenderedUploadImage(page)).toEqual(ios);
  await page.getByRole("group", { name: "편집 플랫폼" }).getByRole("button", { name: "Android" }).click();
  expect(await readRenderedUploadImage(page)).toEqual(android);
});

test("전환한 플랫폼의 이미지가 각 내보내기 요청에 들어간다", async ({ page }) => {
  await page.route("**/api/me", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ user: { id: "test-user" }, credits: 10 }) }));
  await page.route("**/api/credits/signup-bonus", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "{}" }));
  const bodies: Record<string, Buffer> = {};
  await page.route(/\/api\/export\/(android|ios)$/, async (route) => {
    const platform = new URL(route.request().url()).pathname.split("/").pop()!;
    bodies[platform] = route.request().postDataBuffer()!;
    await route.fulfill({ status: 200, contentType: "application/octet-stream", body: "test" });
  });
  await page.goto("/edit");
  await waitForEditorReady(page);
  await uploadSlotImage(page, { name: "android.png", rgb: [220, 30, 90] });
  await page.getByRole("group", { name: "편집 플랫폼" }).getByRole("button", { name: "iOS" }).click();
  await uploadSlotImage(page, { name: "ios.png", rgb: [30, 90, 220] });
  for (const platform of ["ios", "android"] as const) {
    if (platform === "android") await page.getByRole("group", { name: "편집 플랫폼" }).getByRole("button", { name: "Android" }).click();
    await page.getByRole("button", { name: "다운로드", exact: true }).click();
    await page.getByRole("button", { name: "테마 파일 받기" }).click();
    await expect(page.getByText("다운로드를 시작했어요")).toBeVisible({ timeout: 60_000 });
    await page.getByRole("button", { name: "다운로드 창 닫기" }).click();
  }
  expect(bodies.ios.includes(createSolidPng(24, 24, [30, 90, 220]))).toBe(true);
  expect(bodies.android.includes(createSolidPng(24, 24, [220, 30, 90]))).toBe(true);
});

test("로그인 후 내보내기 복구에서도 다른 플랫폼의 이미지가 남는다", async ({ page }) => {
  await page.route("**/api/me", (route) => route.fulfill({ status: 401, contentType: "application/json", body: "{}" }));
  await page.route("**/api/credits/signup-bonus", (route) => route.fulfill({ status: 401, contentType: "application/json", body: "{}" }));
  await page.goto("/edit");
  await waitForEditorReady(page);
  await uploadSlotImage(page, { name: "android.png", rgb: [220, 30, 90] });
  const android = await readRenderedUploadImage(page);
  await page.getByRole("group", { name: "편집 플랫폼" }).getByRole("button", { name: "iOS" }).click();
  await uploadSlotImage(page, { name: "ios.png", rgb: [30, 90, 220] });
  const ios = await readRenderedUploadImage(page);
  await page.getByRole("button", { name: "다운로드", exact: true }).click();
  await page.getByLabel("테마 이름").fill("복구 테스트");
  await page.getByRole("button", { name: "로그인·가입 후 받기" }).click();
  await expect(page).toHaveURL(/\/login\?/);
  const returnTo = new URL(page.url()).searchParams.get("returnTo");
  expect(returnTo).toMatch(/^\/edit\?resume=/);
  await page.goto(returnTo!);
  await expect(page.getByText("이전 내보내기 준비 작업을 복원했어요. 내용을 확인한 뒤 내보내세요.")).toBeVisible();
  await page.getByRole("button", { name: "다운로드 창 닫기" }).click();
  await waitForEditorReady(page);
  expect(await readRenderedUploadImage(page)).toEqual(ios);
  await page.getByRole("group", { name: "편집 플랫폼" }).getByRole("button", { name: "Android" }).click();
  expect(await readRenderedUploadImage(page)).toEqual(android);
});
