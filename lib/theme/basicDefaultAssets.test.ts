import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getThemeSlots } from "@/lib/theme/templates";

describe.each(["android", "ios"] as const)("%s basic 기본 에셋", (platform) => {
  it("매니페스트의 기본 경로가 모두 public/에 있다", () => {
    const urls = getThemeSlots(platform).flatMap((slot) => [slot.defaultAssetUrls?.basic, slot.defaultPreviewAssetUrls?.basic]);
    expect(urls.filter((url) => url && !existsSync(`public${url}`))).toEqual([]);
  });
});

// 기본 파일이 없으면 Android 샘플 프로젝트의 스플래시가 그대로 APK에 남는다.
it("Android 세로·가로 스플래시에 basic 기본 파일이 있다", () => {
  const slots = getThemeSlots("android");
  for (const role of ["splash", "splash_landscape"]) {
    expect(slots.find((slot) => slot.role === role)?.defaultAssetUrls?.basic, role).toBeTruthy();
  }
});
