import { resetEditorSession, settle, switchDevice, waitForEditorReady, waitForMobileEditorReady } from "./shared.mjs";

async function openGallery({ page, baseURL, offCamera }) {
  await offCamera(async () => {
    await resetEditorSession(page, baseURL);
    await page.goto(`${baseURL}/template`);
    await settle(page);
    await page.getByText("테마 템플릿", { exact: true }).first().click();
    // 개발 서버에서만 보이는 진입 카드.
    await page.getByRole("button", { name: /로컬 테스트 템플릿/ }).evaluateAll(nodes => nodes.forEach(node => node.hidden = true));
    await settle(page);
  });
}

export const templateGallery = {
  id: "template-gallery",
  title: "템플릿 고르기",
  description: "템플릿을 미리 보고 편집을 시작합니다",
  async run(ctx) {
    const { page, click, hold, offCamera, dismissNotices } = ctx;
    await openGallery(ctx);
    await hold(0.7);
    await click(page.getByRole("button", { name: /열기$/ }).and(page.locator("article button")).first());
    await hold(1.3);
    await click(page.getByRole("button", { name: "선택한 템플릿으로 시작" }));
    await offCamera(async () => {
      await page.waitForURL(/\/edit$/);
      await (page.viewportSize().width < 1024 ? waitForMobileEditorReady : waitForEditorReady)(page);
      await dismissNotices();
      await settle(page);
    });
    await hold(1.4);
    if (ctx.platform === "ios") await switchDevice(ctx, "ios");
  },
};

export const templateGalleryMobile = templateGallery;
export const templateGalleryIos = templateGallery;
export const templateGalleryIosMobile = templateGallery;

export const aiCreate = {
  id: "ai-create",
  title: "AI 테마 생성",
  description: "스타일과 테마 설명을 조합합니다",
  async run(ctx) {
    if (ctx.captureEnv !== "mock") throw new Error("ai-create requires --env=mock");
    const { page, click, hold, offCamera } = ctx;
    // 스타일 칩의 진입 애니메이션 중 투명한 프레임이 남지 않게 한다.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openGallery(ctx);
    await hold(0.5);
    await click(page.getByText("AI 테마 생성", { exact: true }).first());
    await hold(0.8);
    await click(page.getByRole("button", { name: "픽셀 아트" }));
    await hold(1.4);
    await click(page.getByRole("button", { name: "이 스타일 사용하기" }));
    await page.waitForFunction(() => {
      const chip = document.querySelector('button[aria-label="스타일 제거"]')?.parentElement;
      return chip && Number(getComputedStyle(chip).opacity) > 0.95;
    });
    await hold(0.7);
    const concept = page.getByRole("textbox", { name: "테마 컨셉" });
    await click(concept);
    await concept.fill("밤하늘을 여행하는 고양이");
    await hold(1);
    await click(page.getByRole("button", { name: "AI로 테마 만들기" }));
    await offCamera(async () => {
      await page.getByRole("region", { name: "생성 진행 상태" }).waitFor();
      await settle(page);
    });
    await hold(2);
    await page.emulateMedia({ reducedMotion: "no-preference" });
  },
};
