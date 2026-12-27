import { existsSync } from "node:fs";
import sharp from "sharp";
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

// 꼬리는 위쪽 모서리에서 바깥으로 뻗는다. 상대 첫 말풍선은 왼쪽, 내 첫 말풍선은 오른쪽이어야 한다.
it.each(["android", "ios"] as const)("%s basic 첫 말풍선의 꼬리 방향이 후보·편집기 파일 모두 맞다", async (platform) => {
  for (const [role, tail] of [["bubble_you_1", "left"], ["bubble_me_1", "right"]] as const) {
    const slot = getThemeSlots(platform).find((item) => item.role === role)!;
    for (const url of new Set([slot.defaultAssetUrls!.basic!, slot.defaultPreviewAssetUrls?.basic ?? slot.defaultAssetUrls!.basic!])) {
      const border = url.endsWith(".9.png") ? 1 : 0;
      const { data, info } = await sharp(`public${url}`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const y = border + 3;
      const opaque = Array.from({ length: info.width - border * 2 }, (_, x) => data[(y * info.width + x + border) * 4 + 3] > 128);
      const left = opaque.indexOf(true);
      const right = opaque.length - 1 - opaque.lastIndexOf(true);
      expect(tail === "left" ? left < right : right < left, `${url} left=${left} right=${right}`).toBe(true);
    }
  }
});
