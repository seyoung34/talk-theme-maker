import { resetEditorSession, settle, switchDevice, waitForEditorReady, waitForMobileEditorReady } from "./shared.mjs";

export const guideExportDialog = {
  id: "export-dialog",
  title: "테마 파일 만들기",
  description: "기기를 전환한 뒤 형식과 크레딧을 확인합니다",
  async run(ctx) {
    const { page, baseURL, hold, click, dismissNotices, offCamera, platform } = ctx;
    const mobile = page.viewportSize().width < 1024;
    await offCamera(async () => {
      await resetEditorSession(page, baseURL);
      await page.goto(`${baseURL}/edit`);
      await (mobile ? waitForMobileEditorReady : waitForEditorReady)(page);
      await dismissNotices();
      await switchDevice({ page, click: locator => locator.click(), hold: () => page.waitForTimeout(350) }, platform === "ios" ? "android" : "ios");
      await settle(page);
    });
    await hold(0.5);
    await switchDevice(ctx, platform);
    if (mobile) await click(page.getByRole("button", { name: "편집 메뉴" }));
    await click(page.getByRole("button", { name: "다운로드", exact: true }));
    const cta = page.getByRole("button", { name: /테마 파일 받기/ });
    await cta.waitFor();
    if (ctx.captureEnv === "mock") await page.getByText(/오늘 무료/).waitFor();
    await hold(1);
    if (platform !== "ios") {
      await ctx.point(page.locator('[aria-label="출력 형식"]').first());
      await hold(1);
      await ctx.unpoint();
    }
    // 실제 내보내기 작업을 만들지 않는다.
    await ctx.point(cta);
    await hold(1.8);
    await ctx.unpoint();
  },
};

export const guideExportDialogMobile = guideExportDialog;
export const iosMakeFile = { ...guideExportDialog, id: "ios-make-file", platform: "ios" };
