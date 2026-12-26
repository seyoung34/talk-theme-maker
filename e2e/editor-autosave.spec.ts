import { expect, test } from "./fixtures/test";
import {
  expectAutosaveSaved,
  readRenderedUploadImage,
  uploadSlotImage,
  waitForEditorReady,
} from "./fixtures/editor";
import { openGalleryWithUserTemplate, startButton, templateCard } from "./fixtures/gallery";

const resumeHeading = "어떤 작업을 열까요?";
const restoredNotice = "이전 편집을 이어서 열었어요";

/**
 * UX-001 / SQ-20~25 — 저장하지 않은 편집 상태의 자동 저장과 복구.
 *
 * 이 스위트가 존재하는 이유는 단위 테스트가 닿지 못하는 지점이 있기 때문이다. 자동 저장은 업로드한
 * `File`을 IndexedDB에 structured clone으로 넣는데, `fake-indexeddb`는 `File`을 메타데이터만 남은
 * 객체로 낮춘다. 그래서 "레코드가 저장됐다"까지는 vitest로 확인할 수 있어도 **이미지의 바이트가
 * 실제로 돌아오는지**는 실제 브라우저에서만 확인할 수 있다. 자동 저장에서 가장 중요한 부분이 그것이다.
 */
test.describe("편집기 자동 저장", () => {
  test("인라인 이름이 자동 저장 후 복원된다", async ({ page }) => {
    await page.goto("/edit");
    await waitForEditorReady(page);
    await page.getByTitle("이름 수정", { exact: true }).filter({ visible: true }).click();
    const input = page.getByRole("textbox", { name: "템플릿 이름", exact: true });
    await input.fill("이름 자동 저장");
    await input.press("Enter");
    await expectAutosaveSaved(page);
    await page.reload();
    await waitForEditorReady(page);
    await expect(page.getByRole("button", { name: "이름 자동 저장", exact: true }).filter({ visible: true })).toBeVisible();
  });

  test("업로드한 이미지가 새로고침 뒤 바이트까지 그대로 복원된다", async ({ page }) => {
    const uploaded = { name: "e2e-autosave.png", rgb: [220, 30, 90] as const, size: 24 };

    await page.goto("/edit");
    await waitForEditorReady(page);
    await uploadSlotImage(page, uploaded);
    await expectAutosaveSaved(page);

    const before = await readRenderedUploadImage(page);
    expect(before.rgb).toEqual([...uploaded.rgb]);

    await page.reload();

    // 새로고침은 하던 작업을 계속하겠다는 뜻이다. 묻지 않고 복원한 뒤 알린다.
    await waitForEditorReady(page);
    await expect(page.getByText(restoredNotice).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: resumeHeading })).toHaveCount(0);

    const after = await readRenderedUploadImage(page);
    expect(after).toEqual(before);
  });

  test("debounce가 끝나기 전에 내부 종료해도 마지막 변경을 저장한다", async ({ page }) => {
    const uploaded = { name: "e2e-exit-flush.png", rgb: [240, 80, 30] as const, size: 24 };

    await page.goto("/edit");
    await waitForEditorReady(page);
    await uploadSlotImage(page, uploaded);

    // autosaveDebounceMs(2.5초)를 기다리지 않고 종료한다. 묻지 않고 저장한 뒤 나간다.
    await page.getByRole("button", { name: "편집 종료" }).click();
    await expect(page).toHaveURL(/\/template$/);

    await page.getByRole("tab", { name: "내 템플릿", exact: true }).click();
    const recentWorkCard = templateCard(page, "최근 작업");
    await expect(recentWorkCard).toBeVisible();
    await recentWorkCard.click();
    await page.getByRole("dialog").getByRole("button", { name: "이어서 편집" }).click();
    await expect(page).toHaveURL(/\/edit$/);
    await waitForEditorReady(page);

    const restored = await readRenderedUploadImage(page);
    expect(restored.rgb).toEqual([...uploaded.rgb]);
  });

  test("새 테마로 시작하면 첫 편집이 저장될 때 최근 작업을 교체한다", async ({ page }) => {
    await page.goto("/edit");
    await waitForEditorReady(page);
    await uploadSlotImage(page, { name: "e2e-discard.png", rgb: [30, 120, 240] });
    await expectAutosaveSaved(page);

    await openGalleryWithUserTemplate(page, "교체할 템플릿");
    await templateCard(page, "교체할 템플릿").click();
    await startButton(page).click();
    await page.getByRole("button", { name: "선택한 내 템플릿 열기" }).click();
    await waitForEditorReady(page);
    await uploadSlotImage(page, { name: "e2e-replacement.png", rgb: [200, 60, 60] });
    // "저장됨" 배지는 이전 작업의 저장 때문에 이미 떠 있다. debounce(2.5초)가 끝나 새 내용이 저장될 때까지 기다린다.
    await page.waitForTimeout(3_500);
    await expectAutosaveSaved(page);

    await page.reload();
    await waitForEditorReady(page);
    await expect(page.getByRole("heading", { name: resumeHeading })).toHaveCount(0);
    expect((await readRenderedUploadImage(page)).rgb).toEqual([200, 60, 60]);
  });

  test("확인창을 닫거나 ESC를 누르면 보던 미리보기로 돌아가고, 최근 작업은 남는다", async ({ page }) => {
    await page.goto("/edit");
    await waitForEditorReady(page);
    await uploadSlotImage(page, { name: "e2e-close-dialog.png", rgb: [90, 40, 210] });
    await expectAutosaveSaved(page);

    await openGalleryWithUserTemplate(page, "확인창 템플릿");
    await templateCard(page, "확인창 템플릿").click();
    const start = startButton(page);
    const conflict = page.getByRole("dialog", { name: resumeHeading });
    await start.click();
    await conflict.getByRole("button", { name: "닫기" }).click();
    await expect(conflict).toHaveCount(0);
    await start.click();
    await expect(conflict).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(conflict).toHaveCount(0);
    await expect(start).toBeVisible();
    await expect(page).toHaveURL(/\/template/);

    // 결정을 미뤘으므로 최근 작업은 그대로다.
    await start.click();
    await conflict.getByRole("button", { name: "최근 작업 이어서 편집" }).click();
    await waitForEditorReady(page);

    const restored = await readRenderedUploadImage(page);
    expect(restored.rgb).toEqual([90, 40, 210]);
  });

  test("아무것도 편집하지 않으면 최근 작업을 만들지 않는다", async ({ page }) => {
    // 템플릿 로드와 배경 hydration을 사용자 변경으로 세면, 열어만 두고 나간 사용자에게도
    // 복원 안내와 확인창이 떠서 신뢰를 잃는다. 코드리뷰에서 실제로 발견됐던 회귀다.
    await page.clock.install();
    await page.goto("/edit");
    await waitForEditorReady(page);
    await page.clock.fastForward(5_000);

    await page.reload();

    await waitForEditorReady(page);
    await expect(page.getByText(restoredNotice)).toHaveCount(0);
  });

  test("내 템플릿으로 저장하면 자동 저장 초안을 정리한다", async ({ page }) => {
    // SQ-25 정리 정책: 저장된 템플릿으로 되찾을 수 있게 된 시점에만 초안을 지운다.
    await page.goto("/edit");
    await waitForEditorReady(page);
    await uploadSlotImage(page, { name: "e2e-saved.png", rgb: [10, 40, 200] });
    await expectAutosaveSaved(page);

    await page.getByRole("button", { name: "내 템플릿으로 저장" }).click();
    await expect(page.getByRole("heading", { name: "내 템플릿 저장" })).toBeVisible();
    await page.getByRole("button", { name: "저장", exact: true }).click();

    await expect(page.getByRole("heading", { name: "내 템플릿 저장" })).toHaveCount(0);

    await page.reload();
    await waitForEditorReady(page);
    await expect(page.getByText(restoredNotice)).toHaveCount(0);
  });

  test("최근 작업은 내 템플릿 최상단에서 계속할 수 있다", async ({ page }) => {
    await page.goto("/edit");
    await waitForEditorReady(page);
    await uploadSlotImage(page, { name: "e2e-recent.png", rgb: [80, 110, 220] });
    await expectAutosaveSaved(page);

    await page.getByRole("button", { name: "편집 종료" }).click();
    await expect(page).toHaveURL(/\/template$/);

    await page.getByRole("tab", { name: "내 템플릿", exact: true }).click();
    const recentWorkCard = templateCard(page, "최근 작업");
    await expect(recentWorkCard).toBeVisible();
    await expect(recentWorkCard.getByText("자동 저장", { exact: true })).toBeVisible();
    await recentWorkCard.click();

    // 다른 카드와 같이 미리보기를 먼저 보이고, 거기서 이어서 편집한다.
    const preview = page.getByRole("dialog");
    await expect(preview).toBeVisible();
    await expect(page).toHaveURL(/\/template/);
    await preview.getByRole("button", { name: "이어서 편집" }).click();

    await expect(page).toHaveURL(/\/edit$/);
    await waitForEditorReady(page);
    const restored = await readRenderedUploadImage(page);
    expect(restored.rgb).toEqual([80, 110, 220]);
  });

  test("새 템플릿을 열어도 첫 변경 전에는 기존 최근 작업을 유지한다", async ({ page }) => {
    await page.goto("/edit");
    await waitForEditorReady(page);
    await uploadSlotImage(page, { name: "e2e-before-replace.png", rgb: [180, 70, 90] });
    await expectAutosaveSaved(page);

    await page.getByRole("button", { name: "내 템플릿으로 저장" }).click();
    await page.getByPlaceholder("템플릿 이름").fill("교체 테스트");
    await page.getByRole("button", { name: "저장", exact: true }).click();
    await expect(page.getByRole("heading", { name: "내 템플릿 저장" })).toHaveCount(0);

    await uploadSlotImage(page, { name: "e2e-kept-recent.png", rgb: [40, 170, 120] });
    await expectAutosaveSaved(page);
    await page.getByRole("button", { name: "편집 종료" }).click();

    await page.getByRole("tab", { name: "내 템플릿", exact: true }).click();
    await templateCard(page, "저장본 미리보기").click();
    await startButton(page).click();
    await expect(page.getByRole("heading", { name: resumeHeading })).toBeVisible();
    await page.getByRole("button", { name: "선택한 내 템플릿 열기" }).click();
    await waitForEditorReady(page);

    // 아무것도 바꾸지 않고 나왔으므로 replace 의도는 아직 실행되지 않아야 한다.
    // 불러온 템플릿 자체가 기준선이라 잃을 변경이 없고, 이탈 확인도 묻지 않는다.
    await page.getByRole("button", { name: "편집 종료" }).click();
    await expect(page).toHaveURL(/\/template/);
    await page.getByRole("tab", { name: "내 템플릿", exact: true }).click();
    await expect(templateCard(page, "최근 작업")).toBeVisible();
  });
});

test.describe("단일 편집 탭", () => {
  test("두 번째 편집 탭을 차단하고 갤러리 복귀만 제공한다", async ({ page, context }) => {
    await page.goto("/edit");
    await waitForEditorReady(page);

    const secondPage = await context.newPage();
    await secondPage.goto("/edit");
    await expect(secondPage.getByRole("heading", { name: "다른 탭에서 편집 중입니다." })).toBeVisible();
    await secondPage.getByRole("button", { name: "템플릿 갤러리로 돌아가기" }).click();
    await expect(secondPage).toHaveURL(/\/template$/);

    // 차단 화면의 버튼도 leaveEditor()를 거쳐야 가드 엔트리가 남지 않는다. 남으면 여기서 뒤로가기를
    // 눌렀을 때 /edit(차단 화면)으로 되돌아간다.
    await secondPage.goBack();
    await expect(secondPage).not.toHaveURL(/\/edit$/);
  });
});

/**
 * editor-exit-and-resume-dialog-plan.md의 작업 1 — `/edit`의 popstate 히스토리 가드가 이탈 경로마다
 * 엔트리를 일관되지 않게 남겨, 뒤로가기를 반복하면 `/edit`으로 재진입하던 문제의 회귀 테스트.
 * `leaveEditor()`가 `history.back()`으로 가드를 실제로 소비한 뒤 `replace`하므로, 아래 모든 이탈
 * 경로에서 이탈 직후 다시 뒤로가기를 눌러도 `/edit`으로 돌아오면 안 된다.
 */
test.describe("이탈 히스토리", () => {
  test("변경 없이 뒤로가기를 누르면 갤러리로 이동하고, 다시 뒤로가기를 눌러도 편집기로 돌아오지 않는다", async ({ page }) => {
    await page.goto("/template");
    await page.goto("/edit");
    await waitForEditorReady(page);

    await page.goBack();
    await expect(page).toHaveURL(/\/template$/);

    await page.goBack();
    await expect(page).not.toHaveURL(/\/edit$/);
  });

  test("저장이 끝난 변경은 뒤로가기에서 묻지 않고 나가며, 다시 뒤로가기를 눌러도 편집기로 돌아오지 않는다", async ({ page }) => {
    await page.goto("/template");
    await page.goto("/edit");
    await waitForEditorReady(page);
    await uploadSlotImage(page, { name: "e2e-back-saved.png", rgb: [200, 40, 120] });
    await expectAutosaveSaved(page);

    await page.goBack();
    await expect(page).toHaveURL(/\/template$/);
    await expect(page.getByRole("heading", { name: "편집을 종료할까요?" })).toHaveCount(0);

    await page.goBack();
    await expect(page).not.toHaveURL(/\/edit$/);
  });

  test("저장 전에 뒤로가기를 눌러도 묻지 않고 저장한 뒤 나간다", async ({ page }) => {
    await page.goto("/template");
    await page.goto("/edit");
    await waitForEditorReady(page);
    await uploadSlotImage(page, { name: "e2e-back-pending.png", rgb: [120, 40, 200] });

    await page.goBack();
    await expect(page).toHaveURL(/\/template$/);
    await page.getByRole("tab", { name: "내 템플릿", exact: true }).click();
    await expect(templateCard(page, "최근 작업")).toBeVisible();

    await page.goBack();
    await expect(page).not.toHaveURL(/\/edit$/);
  });

  test("헤더의 편집 종료 버튼으로 나간 뒤 뒤로가기를 눌러도 편집기로 돌아오지 않는다", async ({ page }) => {
    // 버튼 종료는 브라우저 뒤로가기를 거치지 않고 leaveEditor()를 바로 부른다. 가드
    // 엔트리를 소비한 적이 없는 경로라, popstate 분기만 고친 수정으로는 여기서 재현됐다.
    await page.goto("/template");
    await page.goto("/edit");
    await waitForEditorReady(page);
    await uploadSlotImage(page, { name: "e2e-exit-button.png", rgb: [40, 200, 160] });
    await expectAutosaveSaved(page);

    await page.getByRole("button", { name: "편집 종료" }).click();
    await expect(page).toHaveURL(/\/template$/);

    await page.goBack();
    await expect(page).not.toHaveURL(/\/edit$/);
  });
});

/**
 * UX-002 / SQ-11 — 이탈 경고는 자동 저장이 있어도 유지한다. debounce 구간과 저장 실패가
 * 남아 있어 대체 관계가 아니다. 다만 **저장되지 않은 변경이 있을 때만** 등록돼야 한다.
 */
test.describe("이탈 경고", () => {
  test("빈 편집기를 떠날 때는 경고하지 않는다", async ({ page }) => {
    const dialogs: string[] = [];
    page.on("dialog", (dialog) => {
      dialogs.push(dialog.type());
      void dialog.accept();
    });

    await page.clock.install();
    await page.goto("/edit");
    await waitForEditorReady(page);
    // 화면 전환은 편집이 아니다. 사용자 제스처를 만들어 브라우저가 경고를 띄울 수 있는 상태로 둔다.
    await page.getByRole("button", { name: "채팅방", exact: true }).first().click();
    await page.clock.fastForward(4_000);

    await page.close({ runBeforeUnload: true });
    await new Promise((resolve) => setTimeout(resolve, 2_000));

    expect(dialogs).toEqual([]);
  });

  for (const { title, saved } of [{ title: "저장되지 않은 편집이 있으면 떠나기 전에 경고한다", saved: false }, { title: "편집이 자동 저장된 뒤에는 경고하지 않는다", saved: true }]) {
    test(title, async ({ page }) => {
      const dialogs: string[] = [];
      page.on("dialog", (dialog) => {
        dialogs.push(dialog.type());
        void dialog.accept();
      });

      await page.goto("/edit");
      await waitForEditorReady(page);
      await uploadSlotImage(page, { name: "e2e-dirty.png", rgb: [10, 200, 40] });
      if (saved) await expectAutosaveSaved(page);

      await page.close({ runBeforeUnload: true });
      await new Promise((resolve) => setTimeout(resolve, 2_000));

      expect(dialogs).toEqual(saved ? [] : ["beforeunload"]);
    });
  }
});
