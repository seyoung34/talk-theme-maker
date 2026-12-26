import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { createStoredZipBytes } from "@/lib/theme/project/zip";
import { readExportPreview } from "./readExportPreview";

const bytes = readFileSync("public/template-assets/basic/ios/chatroomBubbleSend01.png");
const css = new TextEncoder().encode("MainViewStyle-Primary\n{\n background-color: #112233;\n}");
it("reads CSS and scaled images from iOS packages", async () => {
  const archive = createStoredZipBytes([{ path: "Images/chatroomBubbleSend01@3x.png", bytes }, { path: "KakaoTalkTheme.css", bytes: css }]);
  const data = await readExportPreview(archive.slice().buffer, "ios");
  expect(data.colors["ios-main-background-color"]).toBe("#112233");
  expect(data.analysis.resources[0].role).toBe("bubble_me_1");
});
it("reads the iOS tab background after the exported section comment", async () => {
  const tabCss = new TextEncoder().encode("/* TabBar Style */\nTabBarStyle-Main\n{\n    background-color: #11223380;\n}");
  const archive = createStoredZipBytes([{ path: "KakaoTalkTheme.css", bytes: tabCss }]);
  const data = await readExportPreview(archive.slice().buffer, "ios");
  expect(data.colors["ios-tab-background-color"]).toBe("#80112233");
});
it("maps compiled APK drawables and avoids stripping the border twice", async () => {
  const archive = createStoredZipBytes([{ path: "res/drawable-xxhdpi-v4/theme_chatroom_bubble_me_01_image.9.png", bytes }]);
  const data = await readExportPreview(archive.slice().buffer, "android");
  expect(data.analysis.resources[0].role).toBe("bubble_me_1");
  expect(data.analysis.files[0].name).not.toContain(".9.");
});
it("rejects excessive counts and oversized entries before extraction", async () => {
  const archive = createStoredZipBytes([{ path: "KakaoTalkTheme.css", bytes: css }]).slice();
  const view = new DataView(archive.buffer);
  view.setUint16(archive.length - 12, 2049, true);
  await expect(readExportPreview(archive.buffer, "ios")).rejects.toThrow("invalid_zip");
  view.setUint16(archive.length - 12, 1, true);
  view.setUint32(view.getUint32(archive.length - 6, true) + 24, 0xffffffff, true);
  await expect(readExportPreview(archive.buffer, "ios")).rejects.toThrow("entry_limit");
});
