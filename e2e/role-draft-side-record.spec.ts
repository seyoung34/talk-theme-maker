import { expect, test } from "./fixtures/test";
import { expectAutosaveSaved, uploadSlotImage, waitForEditorReady } from "./fixtures/editor";
import { openGalleryWithUserTemplate, startButton, templateCard } from "./fixtures/gallery";
import type { Page } from "@playwright/test";

/**
 * role 모델 S2 — `roleDraft` 보조 레코드(`role-draft-side:` 접두 키).
 *
 * 구버전 앱은 자동 저장 레코드를 통째로 다시 쓰며 `roleDraft`를 잃는다. 그 동작은 실제 구버전 빌드를 띄우지 않고
 * **본 레코드를 IndexedDB로 직접 덮어써서** 흉내 낸다(최상위 필드·`createdAt`만 남기고 `schema`/`roleDraft`/`mirrorSig`를 모르는 레코드).
 *
 * 읽기 플래그(`NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED=1`)를 **켠 빌드**에서만 보조 레코드를 만들고 읽는다.
 * 꺼진 빌드에서는 보조 키가 한 번도 생기지 않는 것만 확인한다. 플래그를 켠 빌드로 돌리는 방법은 `e2e/AGENTS.md`.
 */
const androidOnlyRole = "feature_primary_pressed_color";
const iosOnlyRole = "chat_button_background_color";
const autosaveDebounceMs = 2_500;
const flagOn = process.env.NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED?.trim() === "1";
const sideKey = "role-draft-side:autosave:editor-autosave:user";

type Snapshot = { platform: string; roleDraft: null | { colors: Record<string, string | undefined> } };
const snapshot = (page: Page) => page.evaluate(() => (window as unknown as { __editorDebug: { snapshot: () => Snapshot } }).__editorDebug.snapshot());
/**
 * 편집기가 "준비됨"(편집 종료 버튼·파일 입력)이 된 뒤에도 복원된 정본이 채워지는 데 시간이 걸릴 수 있다(부하에서 빈 상태·부분 상태가 먼저 보인다).
 * 색이 채워지고 400ms 동안 같은 값이 유지될 때까지 기다린 스냅샷을 쓴다. 숨겨진 값이 "없어야 한다"는 단정이 복원 전에 통과하지 않게 한다.
 */
async function settledSnapshot(page: Page) {
  let previous = "";
  let stableSince = 0;
  let latest: Snapshot | undefined;
  await expect.poll(async () => {
    latest = await snapshot(page);
    const text = JSON.stringify(latest.roleDraft?.colors ?? {});
    const filled = Object.keys(latest.roleDraft?.colors ?? {}).length > 0;
    if (text !== previous) {
      previous = text;
      stableSince = Date.now();
      return false;
    }
    return filled && Date.now() - stableSince >= 400;
  }, { timeout: 15_000, intervals: [100] }).toBe(true);
  return latest!;
}

const switchTo = (page: Page, platform: "android" | "ios") =>
  page.evaluate((next) => (window as unknown as { __editorDebug: { switchPlatform: (p: string) => unknown } }).__editorDebug.switchPlatform(next), platform);
const setColor = (page: Page, role: string, value: string) =>
  page.evaluate(([r, v]) => (window as unknown as { __editorDebug: { setColorByRole: (r: string, v: string) => boolean } }).__editorDebug.setColorByRole(r, v), [role, value]);

/** 자동 저장 store의 레코드를 읽는다(구버전이 하는 `get`과 같다). */
const readAutosaveStore = (page: Page, key: string) =>
  page.evaluate(
    (id) => new Promise<unknown>((resolve, reject) => {
      const open = indexedDB.open("kakaotalk-theme-maker");
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const request = db.transaction("editor-autosave-drafts", "readonly").objectStore("editor-autosave-drafts").get(id);
        request.onsuccess = () => { db.close(); resolve(request.result ?? null); };
        request.onerror = () => { db.close(); reject(request.error); };
      };
    }),
    key,
  );

/**
 * 구버전 앱이 자동 저장을 다시 쓰는 동작: 같은 id로 통째로 `put`하고 `schema`/`roleDraft`/`mirrorSig`는 모른다.
 * `recreate`면 구버전이 먼저 지우고(초기화) 새로 만든 것처럼 `createdAt`을 바꾼다. 보조 레코드는 건드리지 않는다.
 * 최상위(활성 플랫폼)의 모든 색 슬롯을 표식 값으로 바꿔 "구버전에서 한 활성 플랫폼 편집"을 표현한다
 * (한 슬롯만 바꾸면 자동 팔레트 효과가 복원 직후 그 슬롯을 다시 쓰는 경우에 흔들린다).
 */
const oldBuildOverwrite = (page: Page, options: { titleColor: string; recreate?: boolean }) =>
  page.evaluate(
    ({ titleColor, recreate }) => new Promise<{ editedSlots: number }>((resolve, reject) => {
      const open = indexedDB.open("kakaotalk-theme-maker");
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction("editor-autosave-drafts", "readwrite");
        const store = tx.objectStore("editor-autosave-drafts");
        const get = store.get("editor-autosave:user");
        get.onsuccess = () => {
          const existing = get.result as Record<string, unknown> & { draft: { colors: Record<string, string> }; createdAt: number; updatedAt: number };
          const slots = Object.keys(existing.draft.colors);
          const colors = Object.fromEntries(slots.map((slot) => [slot, titleColor]));
          const rewritten: Record<string, unknown> = { ...existing, draft: { ...existing.draft, colors }, updatedAt: existing.updatedAt + 1 };
          delete rewritten.schema;
          delete rewritten.roleDraft;
          delete rewritten.mirrorSig;
          if (recreate) rewritten.createdAt = existing.createdAt + 12345;
          store.put(rewritten);
          tx.oncomplete = () => { db.close(); resolve({ editedSlots: slots.length }); };
        };
        tx.onerror = () => reject(tx.error);
      };
    }),
    options,
  );

/**
 * 구버전이 복구 초안·내 템플릿을 같은 최상위 필드로 다시 쓰는 동작: `schema`/`roleDraft`/`mirrorSig`만 모른다(`createdAt`·토큰은 그대로).
 * `key`가 없으면 그 store의 모든 레코드에 적용한다.
 */
const oldBuildStripRoleFields = (page: Page, store: string, key?: string) =>
  page.evaluate(
    ({ storeName, id }) => new Promise<number>((resolve, reject) => {
      const open = indexedDB.open("kakaotalk-theme-maker");
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction(storeName, "readwrite");
        const objectStore = tx.objectStore(storeName);
        const all = objectStore.getAll();
        all.onsuccess = () => {
          let changed = 0;
          for (const record of all.result as Record<string, unknown>[]) {
            if (id && record.id !== id) continue;
            const rewritten = { ...record };
            delete rewritten.schema;
            delete rewritten.roleDraft;
            delete rewritten.mirrorSig;
            objectStore.put(rewritten);
            changed += 1;
          }
          tx.oncomplete = () => { db.close(); resolve(changed); };
        };
        tx.onerror = () => reject(tx.error);
      };
    }),
    { storeName: store, id: key },
  );

test.describe("roleDraft 보조 레코드: 구버전 덮어쓰기 뒤에도 숨겨진 role 보존", () => {
  test.skip(!flagOn, "읽기 플래그를 켠 빌드(NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED=1)에서만 실행한다.");

  async function makeHiddenValues(page: Page) {
    await page.goto("/edit");
    await waitForEditorReady(page);
    expect(await setColor(page, androidOnlyRole, "#FF334455")).toBe(true);
    await uploadSlotImage(page, { name: "e2e-side.png", rgb: [200, 40, 120], size: 24 });
    expect(await switchTo(page, "ios")).toEqual({ ok: true });
    expect(await setColor(page, iosOnlyRole, "#FF0A0B0C")).toBe(true);
    // 전환 뒤 상태까지 저장될 때까지 기다린다.
    await page.waitForTimeout(autosaveDebounceMs + 1_000);
    await expectAutosaveSaved(page);
  }

  test("자동 저장이 보조 레코드를 쓰고, 구버전이 본 레코드를 덮어쓴 뒤 이어서 편집해도 숨겨진 Android 전용 값이 남는다", async ({ page }) => {
    await makeHiddenValues(page);
    const side = (await readAutosaveStore(page, sideKey)) as { binding: string; roleDraft: { colors: Record<string, string> } } | null;
    expect(side).not.toBeNull();
    expect(side?.roleDraft.colors[androidOnlyRole]).toBe("#FF334455");
    expect(side?.roleDraft.colors[iosOnlyRole]).toBe("#FF0A0B0C");

    // 편집기를 떠난 상태에서(언로드) 구버전이 본 레코드를 덮어쓴다.
    await page.goto("/");
    const overwritten = await oldBuildOverwrite(page, { titleColor: "#FF123456" });
    const main = (await readAutosaveStore(page, "editor-autosave:user")) as Record<string, unknown>;
    expect(main.roleDraft).toBeUndefined();
    expect(main.schema).toBeUndefined();

    await page.goto("/edit");
    await waitForEditorReady(page);
    const state = await settledSnapshot(page);
    expect(state.platform).toBe("ios");
    // 구버전에서 한 활성 플랫폼 편집이 이긴다.
    // iOS 채팅방 배경은 완전 불투명한 색의 알파 FF를 생략해 복원할 수 있다.
    expect(state.roleDraft?.colors.chat_background_color).toMatch(/^#(?:FF)?123456$/);
    expect(overwritten.editedSlots).toBeGreaterThan(0);
    // 숨겨진 Android 전용 값이 보조 레코드에서 살아 돌아온다(iOS 값은 구버전의 최상위가 정본이라 구버전이 모르면 비어 있다).
    expect(state.roleDraft?.colors[androidOnlyRole]).toBe("#FF334455");

    // 다시 Android로 전환해도 값이 그대로이고, 새 저장이 보조 레코드를 새 정본으로 갱신한다.
    expect(await switchTo(page, "android")).toEqual({ ok: true });
    expect((await settledSnapshot(page)).roleDraft?.colors[androidOnlyRole]).toBe("#FF334455");
    await page.waitForTimeout(autosaveDebounceMs + 1_000);
    await expectAutosaveSaved(page);
    const mainAfter = (await readAutosaveStore(page, "editor-autosave:user")) as Record<string, unknown>;
    expect(mainAfter.schema).toBe(2);
  });

  test("내 템플릿: 구버전이 레코드를 다시 써도(roleDraft 없음) 다시 열면 숨겨진 Android 전용 값이 남는다", async ({ page }) => {
    await page.goto("/edit");
    await waitForEditorReady(page);
    expect(await setColor(page, androidOnlyRole, "#FF334455")).toBe(true);
    expect(await switchTo(page, "ios")).toEqual({ ok: true });
    expect(await setColor(page, iosOnlyRole, "#FF0A0B0C")).toBe(true);
    await page.getByRole("button", { name: "내 템플릿으로 저장" }).click();
    await expect(page.getByRole("heading", { name: "내 템플릿 저장" })).toBeVisible();
    await page.getByRole("button", { name: "저장", exact: true }).click();
    await expect(page.getByRole("heading", { name: "내 템플릿 저장" })).toHaveCount(0);

    const stripped = await oldBuildStripRoleFields(page, "user-templates");
    expect(stripped).toBe(1);

    await page.reload();
    await waitForEditorReady(page);
    const state = await settledSnapshot(page);
    expect(state.platform).toBe("ios");
    expect(state.roleDraft?.colors[androidOnlyRole]).toBe("#FF334455");
    expect(state.roleDraft?.colors[iosOnlyRole]).toBe("#FF0A0B0C"); // iOS 값은 구버전이 다시 쓴 최상위에도 들어 있다
  });

  test("복구 초안: 구버전이 레코드를 다시 써도(roleDraft 없음) 로그인 뒤 복구하면 숨겨진 Android 전용 값이 남는다", async ({ page }) => {
    await page.route("**/api/me", (route) => route.fulfill({ status: 401, contentType: "application/json", body: "{}" }));
    await page.route("**/api/credits/signup-bonus", (route) => route.fulfill({ status: 401, contentType: "application/json", body: "{}" }));
    await page.goto("/edit");
    await waitForEditorReady(page);
    expect(await setColor(page, androidOnlyRole, "#FF334455")).toBe(true);
    expect(await switchTo(page, "ios")).toEqual({ ok: true });
    expect(await setColor(page, iosOnlyRole, "#FF0A0B0C")).toBe(true);
    await page.getByRole("button", { name: "다운로드", exact: true }).click();
    await page.getByRole("button", { name: "로그인·가입 후 받기" }).click();
    await expect(page).toHaveURL(/\/login\?/);
    const returnTo = new URL(page.url()).searchParams.get("returnTo");
    expect(returnTo).toMatch(/^\/edit\?resume=/);
    expect(await readAutosaveStore(page, "role-draft-side:recovery:editor-recovery:user")).not.toBeNull();

    expect(await oldBuildStripRoleFields(page, "editor-recovery-drafts", "editor-recovery:user")).toBe(1);
    await page.goto(returnTo!);
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("button", { name: "다운로드 창 닫기" }).click();
    await waitForEditorReady(page);
    const state = await settledSnapshot(page);
    expect(state.platform).toBe("ios");
    expect(state.roleDraft?.colors[androidOnlyRole]).toBe("#FF334455");
  });

  test("구버전이 초기화 뒤 새로 만든 레코드(createdAt 다름)에는 옛 숨겨진 값이 붙지 않는다", async ({ page }) => {
    await makeHiddenValues(page);
    await page.goto("/");
    await oldBuildOverwrite(page, { titleColor: "#FF123456", recreate: true });

    await page.goto("/edit");
    await waitForEditorReady(page);
    const state = await settledSnapshot(page);
    expect(state.roleDraft?.colors[androidOnlyRole]).toBeUndefined();
  });

  test("새 테마로 시작하면 첫 편집이 저장될 때 본 레코드와 보조 레코드가 함께 교체된다", async ({ page }) => {
    await makeHiddenValues(page);
    expect(await readAutosaveStore(page, sideKey)).not.toBeNull();

    // 내 템플릿으로 새로 시작한다. 편집하기 전에는 이전 작업이 그대로 남는다.
    await openGalleryWithUserTemplate(page, "새로 시작할 템플릿");
    await templateCard(page, "새로 시작할 템플릿").click();
    await startButton(page).click();
    await page.getByRole("button", { name: "선택한 내 템플릿 열기" }).click();
    await waitForEditorReady(page);
    expect(((await readAutosaveStore(page, sideKey)) as { roleDraft: { colors: Record<string, string> } }).roleDraft.colors[androidOnlyRole]).toBe("#FF334455");

    await uploadSlotImage(page, { name: "e2e-side-new.png", rgb: [20, 80, 200], size: 24 });
    // "저장됨" 배지는 이전 작업의 저장 때문에 이미 떠 있다. debounce(2.5초)가 끝나 새 내용이 저장될 때까지 기다린다.
    await page.waitForTimeout(autosaveDebounceMs + 1_000);
    await expectAutosaveSaved(page);
    const side = (await readAutosaveStore(page, sideKey)) as { roleDraft: { colors: Record<string, string> } } | null;
    expect(side?.roleDraft.colors[androidOnlyRole]).toBeUndefined();
    expect(side?.roleDraft.colors[iosOnlyRole]).toBeUndefined();
    expect((await settledSnapshot(page)).roleDraft?.colors[androidOnlyRole]).toBeUndefined();
  });
});

test.describe("플래그가 꺼진 빌드", () => {
  test.skip(flagOn, "읽기 플래그가 꺼진 빌드에서만 실행한다.");

  test("자동 저장은 지금처럼 본 레코드만 쓰고 보조 키를 만들지 않는다", async ({ page }) => {
    await page.goto("/edit");
    await waitForEditorReady(page);
    await uploadSlotImage(page, { name: "e2e-side-off.png", rgb: [60, 90, 200] });
    await expectAutosaveSaved(page);
    const main = (await readAutosaveStore(page, "editor-autosave:user")) as Record<string, unknown> | null;
    expect(main?.schema).toBe(2); // 본 레코드는 지금과 같다(roleDraft 추가 필드 포함)
    expect(await readAutosaveStore(page, sideKey)).toBeNull();
  });
});
