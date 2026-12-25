// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { getAndroidRasterPlan, isAndroidDerivedLauncherRole, readAndroidDensity } from "@/lib/theme/android/assetCompiler";

describe("Android 파생 이미지 출력 규격", () => {
  it("원형 launcher는 density별 정사각형을 쓴다", () => {
    expect(getAndroidRasterPlan({ role: "launcher_round" }, "src/main/res/mipmap-xhdpi/ic_launcher_round.png")).toEqual({ width: 96, height: 96, mode: "cover" });
  });

  it("기본 foreground는 같은 크기의 투명 레이어로 만든다", () => {
    expect(getAndroidRasterPlan({ role: "launcher_foreground" }, "src/main/res/mipmap-xxhdpi/ic_launcher_foreground.png", true)).toEqual({ width: 324, height: 324, mode: "transparent" });
    expect(isAndroidDerivedLauncherRole("launcher_foreground")).toBe(true);
    expect(isAndroidDerivedLauncherRole("splash")).toBe(false);
  });

  it("density를 경로에서 안전하게 읽는다", () => {
    expect(readAndroidDensity("src/main/res/mipmap-hdpi/ic_launcher.png")).toBe("hdpi");
    expect(readAndroidDensity("src/main/theme/drawable-sw600dp/theme_splash_image.png")).toBeUndefined();
  });
});
