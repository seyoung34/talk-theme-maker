import { expect, test } from "./fixtures/test";
import { expectAutosaveSaved, readRenderedUploadImage, uploadSlotImage, waitForEditorReady } from "./fixtures/editor";
import type { Page } from "@playwright/test";

/**
 * role 모델 2b-2a — 편집기 상태가 `RoleDraft`(정본)를 들고 플랫폼 전환을 투영 재선택으로 처리한다.
 *
 * 이 스위트는 읽기 플래그(`NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED=1`)를 **켠 빌드**에서만 의미가 있다. 플래그가 꺼진 빌드에서는
 * 전환이 항상 거부되므로(아래 마지막 테스트) 나머지는 건너뛴다. 토글 UI는 다음 조각(2b-2b)이라, 전환·값 입력은
 * e2e 전용 손잡이(`window.__editorDebug`, `NEXT_PUBLIC_E2E_EDITOR_DEBUG=1` 빌드에서만 붙는다)로 한다.
 *
 * 숨겨진 role: Android 전용 `feature_primary_pressed_color`, iOS 전용 `chat_button_background_color`.
 */
const androidOnlyRole = "feature_primary_pressed_color";
const iosOnlyRole = "chat_button_background_color";
/** `useEditorAutosave`의 debounce(2.5초). 스펙이 앱 모듈을 import하지 않도록 값만 맞춘다. */
const autosaveDebounceMs = 2_500;
const flagOn = process.env.NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED?.trim() === "1";

type Snapshot = { platform: string; roleDraft: null | { colors: Record<string, string | undefined>; uploadRoles: string[]; selectionRoles: number } };

const snapshot = (page: Page) => page.evaluate(() => (window as unknown as { __editorDebug: { snapshot: () => Snapshot } }).__editorDebug.snapshot());
const switchTo = (page: Page, platform: "android" | "ios") =>
  page.evaluate((next) => (window as unknown as { __editorDebug: { switchPlatform: (p: string) => unknown } }).__editorDebug.switchPlatform(next), platform);
const setColor = (page: Page, role: string, value: string) =>
  page.evaluate(([r, v]) => (window as unknown as { __editorDebug: { setColorByRole: (r: string, v: string) => boolean } }).__editorDebug.setColorByRole(r, v), [role, value]);

test.describe("편집기 플랫폼 전환 (정본 투영 재선택)", () => {
  test.skip(!flagOn, "읽기 플래그를 켠 빌드(NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED=1)에서만 실행한다.");

  test("편집 → 전환 → 새로고침: 활성 플랫폼과 양쪽 플랫폼 전용 값이 모두 보존된다", async ({ page }) => {
    await page.goto("/edit");
    await waitForEditorReady(page);

    // Android: 숨겨질 값(Android 전용 색)과 공통 업로드를 만든다.
    expect(await setColor(page, androidOnlyRole, "#FF334455")).toBe(true);
    const uploaded = { name: "e2e-switch.png", rgb: [200, 40, 120] as const, size: 24 };
    await uploadSlotImage(page, uploaded);
    await expectAutosaveSaved(page);
    const androidImage = await readRenderedUploadImage(page);
    expect(androidImage.rgb).toEqual([...uploaded.rgb]);

    // iOS로 전환: 숨겨진 Android 전용 값은 정본에 남고, iOS 전용 값을 새로 만든다.
    expect(await switchTo(page, "ios")).toEqual({ ok: true });
    let state = await snapshot(page);
    expect(state.platform).toBe("ios");
    expect(state.roleDraft?.colors[androidOnlyRole]).toBe("#FF334455");
    expect(state.roleDraft?.uploadRoles.length).toBeGreaterThan(0);
    expect(await setColor(page, androidOnlyRole, "#FF000000")).toBe(false); // iOS에는 슬롯이 없다.
    expect(await setColor(page, iosOnlyRole, "#FF0A0B0C")).toBe(true);
    // 공통 업로드는 iOS 화면에도 그대로 그려진다.
    expect((await readRenderedUploadImage(page)).rgb).toEqual([...uploaded.rgb]);
    // "저장됨" 배지는 직전 저장 때문에 이미 떠 있다. debounce(2.5초)가 끝나 전환 뒤 상태가 저장될 때까지 기다린다.
    await page.waitForTimeout(autosaveDebounceMs + 1_000);
    await expectAutosaveSaved(page);

    // 새로고침: 활성 플랫폼(iOS)과 두 전용 값이 모두 돌아온다.
    await page.reload();
    await page.getByRole("button", { name: "이어서 편집" }).click();
    await waitForEditorReady(page);
    state = await snapshot(page);
    expect(state.platform).toBe("ios");
    expect(state.roleDraft?.colors[androidOnlyRole]).toBe("#FF334455");
    expect(state.roleDraft?.colors[iosOnlyRole]).toBe("#FF0A0B0C");

    // Android로 돌아와도 업로드 바이트와 전용 값이 그대로다(왕복 불변).
    expect(await switchTo(page, "android")).toEqual({ ok: true });
    expect((await readRenderedUploadImage(page)).rgb).toEqual([...uploaded.rgb]);
    state = await snapshot(page);
    expect(state.roleDraft?.colors[androidOnlyRole]).toBe("#FF334455");
    expect(state.roleDraft?.colors[iosOnlyRole]).toBe("#FF0A0B0C");
  });

  test("전환만 해도(다른 편집 없이) 활성 플랫폼이 자동 저장되어 새로고침 뒤 유지된다", async ({ page }) => {
    await page.goto("/edit");
    await waitForEditorReady(page);
    await uploadSlotImage(page, { name: "e2e-switch-only.png", rgb: [60, 90, 200] });
    await expectAutosaveSaved(page);

    expect(await switchTo(page, "ios")).toEqual({ ok: true });
    await page.waitForTimeout(autosaveDebounceMs + 1_000);
    await expectAutosaveSaved(page);

    await page.reload();
    await page.getByRole("button", { name: "이어서 편집" }).click();
    await waitForEditorReady(page);
    expect((await snapshot(page)).platform).toBe("ios");
  });

  test("전환만으로는 저장 안 한 변경이 되지 않는다(이탈 경고 없음)", async ({ page }) => {
    await page.goto("/edit");
    await waitForEditorReady(page);
    expect(await switchTo(page, "ios")).toEqual({ ok: true });
    expect(await switchTo(page, "android")).toEqual({ ok: true });
    // 변경이 없으면 종료 확인 없이 바로 나간다.
    await page.getByRole("button", { name: "편집 종료" }).click();
    await expect(page).toHaveURL(/\/template$/);
  });

  test("내 템플릿으로 저장하면 숨겨진 role까지 저장되고 다시 열면 이어진다", async ({ page }) => {
    await page.goto("/edit");
    await waitForEditorReady(page);
    expect(await setColor(page, androidOnlyRole, "#FF334455")).toBe(true);
    await uploadSlotImage(page, { name: "e2e-switch-save.png", rgb: [20, 160, 90] });
    expect(await switchTo(page, "ios")).toEqual({ ok: true });
    expect(await setColor(page, iosOnlyRole, "#FF0A0B0C")).toBe(true);

    await page.getByRole("button", { name: "내 템플릿으로 저장" }).click();
    await expect(page.getByRole("heading", { name: "내 템플릿 저장" })).toBeVisible();
    await page.getByRole("button", { name: "저장", exact: true }).click();
    await expect(page.getByRole("heading", { name: "내 템플릿 저장" })).toHaveCount(0);

    await page.reload();
    await waitForEditorReady(page);
    const state = await snapshot(page);
    expect(state.platform).toBe("ios");
    expect(state.roleDraft?.colors[androidOnlyRole]).toBe("#FF334455");
    expect(state.roleDraft?.colors[iosOnlyRole]).toBe("#FF0A0B0C");
  });

  test("불러오기 실패 뒤 \"기본 템플릿으로 시작\"은 Android 기본 정본으로 돌아가고 전환이 정상 동작한다", async ({ page }) => {
    // 없는 시스템 템플릿을 iOS로 여는 세션 → 불러오기 실패 화면(편집기 상태는 iOS).
    await page.goto("/");
    await page.evaluate(() => localStorage.setItem(
      "kakaotalk-theme-maker:editor-session:user:v1",
      JSON.stringify({ templateId: "basic", platform: "ios", systemTemplateId: "system-template:missing", editMode: "user" }),
    ));
    await page.goto("/edit");
    const startDefault = page.getByRole("button", { name: "기본 템플릿으로 시작" });
    await expect(startDefault).toBeVisible();
    expect((await snapshot(page)).platform).toBe("ios");

    await startDefault.click();
    await waitForEditorReady(page);
    const state = await snapshot(page);
    expect(state.platform).toBe("android");
    expect(state.roleDraft).not.toBeNull();
    // 자동 팔레트가 색을 쓰므로 colors가 비어 있지는 않다. 숨겨진 값이 없다는 것만 본다(이 시나리오에서 전환은 값을 만들지도 지우지도 않는다).
    const sorted = (colors: Record<string, string | undefined> | undefined) => JSON.stringify(Object.entries(colors ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)));
    const before = sorted(state.roleDraft?.colors);
    expect(await switchTo(page, "ios")).toEqual({ ok: true });
    expect(await switchTo(page, "android")).toEqual({ ok: true });
    const after = await snapshot(page);
    expect(after.platform).toBe("android");
    expect(after.roleDraft?.colors[androidOnlyRole]).toBeUndefined();
    expect(after.roleDraft?.colors[iosOnlyRole]).toBeUndefined();
    expect(sorted(after.roleDraft?.colors)).toBe(before);
  });

  test("새로 시작하면 숨겨진 role 값까지 지워진다", async ({ page }) => {
    await page.goto("/edit");
    await waitForEditorReady(page);
    expect(await setColor(page, androidOnlyRole, "#FF334455")).toBe(true);
    expect(await switchTo(page, "ios")).toEqual({ ok: true });
    expect(await setColor(page, iosOnlyRole, "#FF0A0B0C")).toBe(true);
    await page.waitForTimeout(autosaveDebounceMs + 1_000);
    await expectAutosaveSaved(page);

    await page.reload();
    await page.getByRole("button", { name: "새로 시작" }).click();
    await waitForEditorReady(page);
    const state = await snapshot(page);
    expect(state.roleDraft?.colors[androidOnlyRole]).toBeUndefined();
    expect(state.roleDraft?.colors[iosOnlyRole]).toBeUndefined();

    await page.reload();
    await waitForEditorReady(page);
    await expect(page.getByRole("button", { name: "이어서 편집" })).toHaveCount(0);
    expect((await snapshot(page)).roleDraft?.colors[androidOnlyRole]).toBeUndefined();
  });
});

test.describe("플래그가 꺼진 빌드", () => {
  test.skip(flagOn, "읽기 플래그가 꺼진 빌드에서만 실행한다.");

  test("정본을 만들지 않고 플랫폼 전환을 거부한다", async ({ page }) => {
    await page.goto("/edit");
    await waitForEditorReady(page);
    expect((await snapshot(page)).roleDraft).toBeNull();
    expect(await switchTo(page, "ios")).toEqual({ ok: false, reason: "disabled" });
    expect((await snapshot(page)).platform).toBe("android");
  });
});
