import { type Locator, type Page } from "@playwright/test";
import { waitForEditorReady } from "./editor";

/**
 * 템플릿 갤러리 카드.
 *
 * `TemplateCard`는 `<article>` 안에 카드 전체를 덮는 오버레이 `<button>`(`absolute inset-0 z-10`)을 둔다.
 * 그래서 카드 자체를 클릭하면 그 버튼이 눌린다.
 *
 * 예전에는 `<article>`에 `role="button"`이 붙어 있어 스펙이 `article[role="button"]`으로 찾았다.
 * 마크업이 바뀐 뒤에도 선택자가 그대로 남아 스펙이 조용히 어긋났고, 갤러리가 비어 있는 E2E 환경에서는
 * 빈 상태 분기로 빠져 한동안 드러나지도 않았다. 카드를 찾는 방법은 여기 한 곳에만 둔다.
 */
export function templateCards(page: Page): Locator {
  return page.locator("article");
}

export function templateCard(page: Page, text: string): Locator {
  return templateCards(page).filter({ hasText: text });
}

/** 모달의 시작 버튼. 플랫폼 토글을 켠 빌드에서는 플랫폼별 버튼 대신 하나만 보인다. */
export function startButton(page: Page): Locator {
  return page.getByRole("dialog").getByRole("button", { name: /^(Android 편집 계속하기|선택한 템플릿으로 시작)$/ });
}

/** 배경 이미지가 있는 내 템플릿(`handoff-test`)을 심고 갤러리의 "내 템플릿" 탭을 연다. E2E 빌드에는 시스템 템플릿이 없다. */
export async function openGalleryWithUserTemplate(page: Page, templateName: string) {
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
}
