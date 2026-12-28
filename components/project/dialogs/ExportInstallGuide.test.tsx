import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExportInstallGuide } from "./ExportInstallGuide";
import { detectDeviceType } from "@/lib/browser/inAppBrowser";
import * as ga4 from "@/lib/analytics/ga4";

vi.mock("@/lib/analytics/ga4", () => ({
  trackAnalyticsEvent: vi.fn(),
}));

const trackMock = vi.mocked(ga4.trackAnalyticsEvent);

describe("detectDeviceType", () => {
  it("classifies mobile and desktop user agents", () => {
    expect(detectDeviceType("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148")).toBe("mobile");
    expect(detectDeviceType("Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 Mobile Safari/537.36")).toBe("mobile");
    expect(detectDeviceType("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36")).toBe("desktop");
  });
});

describe("ExportInstallGuide", () => {
  beforeEach(() => {
    trackMock.mockClear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("renders iOS .ktheme compact guide with file name and fires install_guide_open once", () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <ExportInstallGuide
        result={{ platform: "ios", mode: "ktheme", fileName: "cream-cat.ktheme", downloadSessionId: "s-ios-1" }}
        onClose={onClose}
        deviceTypeOverride="mobile"
      />,
    );

    expect(screen.getAllByText(/cream-cat\.ktheme/).length).toBeGreaterThan(0);
    expect(screen.getByText(/다운로드 목록 열기/)).toBeTruthy();
    expect(screen.getByText(/카카오톡 ‘나에게’로 보내기/)).toBeTruthy();
    expect(screen.getByText(/7일 내 무료 재다운로드/)).toBeTruthy();
    expect(screen.queryByTestId("desktop-qr-handoff-card")).toBeNull();
    expect(screen.queryByRole("img", { name: /QR 코드/ })).toBeNull();
    expect(screen.getByRole("link", { name: /마이페이지 내보내기 이력/ }).getAttribute("href")).toBe("/account#exports");
    expect(screen.getByRole("link", { name: /상세 가이드 새 탭으로 보기/ }).getAttribute("href")).toBe("/guide?platform=ios#step-8");
    expect(screen.getByRole("link", { name: /상세 가이드 새 탭으로 보기/ }).getAttribute("target")).toBe("_blank");

    expect(trackMock).toHaveBeenCalledTimes(1);
    expect(trackMock).toHaveBeenCalledWith("install_guide_open", { platform: "ios", device_type: "mobile" });

    // Re-rendering with same session does not duplicate event
    rerender(
      <ExportInstallGuide
        result={{ platform: "ios", mode: "ktheme", fileName: "cream-cat.ktheme", downloadSessionId: "s-ios-1" }}
        onClose={onClose}
        deviceTypeOverride="mobile"
      />,
    );
    expect(trackMock).toHaveBeenCalledTimes(1);
  });

  it("renders Android .apk guide with official safety warning (no blind bypass)", () => {
    render(
      <ExportInstallGuide
        result={{ platform: "android", mode: "apk", fileName: "cream-cat.apk", downloadSessionId: "s-and-1" }}
        onClose={vi.fn()}
        deviceTypeOverride="mobile"
      />,
    );

    expect(screen.getAllByText(/cream-cat\.apk/).length).toBeGreaterThan(0);
    expect(screen.getByText(/카카오톡 설정 > 테마/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /상세 가이드 새 탭으로 보기/ })).toHaveAttribute("href", "/guide?platform=android#step-8");
    expect(screen.getByText(/파일 이름과 출처를 확인하고 TalkTheme에서 방금 만든 테마가 맞으면 설치를 진행해요/)).toBeTruthy();
    expect(screen.queryByText(/무시하고 설치/)).toBeNull();
    expect(trackMock).toHaveBeenCalledWith("install_guide_open", { platform: "android", device_type: "mobile" });
  });

  it.each([["apk", false], ["apk-zip", true]] as const)("ZIP 안내는 ZIP을 받았을 때만 보여 준다 (%s)", (mode, expected) => {
    const { container } = render(
      <ExportInstallGuide
        result={{ platform: "android", mode, fileName: "theme-file", downloadSessionId: `s-${mode}` }}
        onClose={vi.fn()}
        deviceTypeOverride="mobile"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "막혔어요" }));
    fireEvent.click(screen.getByRole("button", { name: "보안 경고" }));

    expect(container.textContent?.includes("ZIP은 먼저 압축을 풀어요.")).toBe(expected);
    expect(screen.getByRole("link", { name: /보안·설치 안내 보기/ })).toHaveAttribute("href", "/guide?platform=android#step-8");
  });

  it("shows PC re-download guidance with local safe QR code when downloaded on desktop", () => {
    const jobId = "123e4567-e89b-12d3-a456-426614174000";
    render(
      <ExportInstallGuide
        result={{
          platform: "ios",
          mode: "ktheme",
          fileName: "pc-secret-theme.ktheme",
          downloadSessionId: "s-pc-1",
          exportJobId: jobId,
        }}
        onClose={vi.fn()}
        deviceTypeOverride="desktop"
        handoffOriginOverride="https://talktheme.shop"
      />,
    );

    expect(screen.getByTestId("desktop-qr-handoff-card")).toBeTruthy();
    expect(screen.getByText("PC에서 다운로드했어요")).toBeTruthy();
    expect(screen.getByText(/휴대폰 카메라로 스캔해 같은 계정으로 로그인하면/)).toBeTruthy();
    expect(screen.getByText(/7일 내 다시 받을 수 있어요/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /마이페이지 내보내기 이력/ }).getAttribute("href")).toBe(
      `/account?highlight=${jobId}#exports`,
    );

    const qrSvg = screen.getByRole("img", { name: /QR 코드/ });
    const qrValue = qrSvg.getAttribute("data-qr-value");
    expect(qrValue).toBe(`https://talktheme.shop/account?highlight=${jobId}#exports`);
    expect(qrValue).not.toContain("pc-secret-theme.ktheme");
    expect(qrValue).not.toContain("Signature");
    expect(qrValue).not.toContain("token");
    expect(qrSvg.querySelector("path")?.getAttribute("d")).toBeTruthy();

    expect(trackMock).toHaveBeenCalledWith("install_guide_open", { platform: "ios", device_type: "desktop" });
  });

  it("never renders QR code on mobile devices even when exportJobId is provided", () => {
    render(
      <ExportInstallGuide
        result={{
          platform: "android",
          mode: "apk",
          fileName: "mobile-theme.apk",
          downloadSessionId: "s-mob-1",
          exportJobId: "123e4567-e89b-12d3-a456-426614174000",
        }}
        onClose={vi.fn()}
        deviceTypeOverride="mobile"
        handoffOriginOverride="https://talktheme.shop"
      />,
    );

    expect(screen.queryByTestId("desktop-qr-handoff-card")).toBeNull();
    expect(screen.queryByRole("img", { name: /QR 코드/ })).toBeNull();
  });

  it("handles [적용했어요] with thank-you message, GA4 event, and auto-close", () => {
    const onClose = vi.fn();
    render(
      <ExportInstallGuide
        result={{ platform: "ios", mode: "ktheme", fileName: "ok.ktheme", downloadSessionId: "s-ok-1" }}
        onClose={onClose}
        deviceTypeOverride="mobile"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "적용했어요" }));
    expect(screen.getByText(/알려 주셔서 고마워요/)).toBeTruthy();
    expect(trackMock).toHaveBeenCalledWith("install_answer", {
      answer: "ok",
      platform: "ios",
      device_type: "mobile",
    });

    act(() => {
      vi.advanceTimersByTime(950);
    });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("handles [나중에] by sending later event without reason and closing immediately", () => {
    const onClose = vi.fn();
    render(
      <ExportInstallGuide
        result={{ platform: "android", mode: "apk", fileName: "later.apk", downloadSessionId: "s-later-1" }}
        onClose={onClose}
        deviceTypeOverride="desktop"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "나중에" }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(trackMock).toHaveBeenCalledWith("install_answer", {
      answer: "later",
      platform: "android",
      device_type: "desktop",
    });
  });

  it.each([
    ["다운로드 위치 못 찾음", "download_location"],
    ["공유 대상 없음", "share_target"],
    ["보안 경고", "security_warning"],
    ["테마 목록에 안 보임", "theme_list_missing"],
    ["모양이 다름", "visual_mismatch"],
  ] as const)("handles [막혔어요] reason '%s' -> %s with instant help and dedupes answer", (label, code) => {
    render(
      <ExportInstallGuide
        result={{ platform: "ios", mode: "ktheme", fileName: "blocked.ktheme", downloadSessionId: `s-blocked-${code}` }}
        onClose={vi.fn()}
        deviceTypeOverride="mobile"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "막혔어요" }));
    fireEvent.click(screen.getByRole("button", { name: label }));

    const answerCalls = trackMock.mock.calls.filter(([name]) => name === "install_answer");
    expect(answerCalls).toHaveLength(1);
    expect(answerCalls[0]?.[1]).toEqual({
      answer: "blocked",
      platform: "ios",
      device_type: "mobile",
      reason: code,
    });

    // Clicking another chip in the same session should NOT send a second install_answer
    const altLabel = label === "모양이 다름" ? "공유 대상 없음" : "모양이 다름";
    fireEvent.click(screen.getByRole("button", { name: altLabel }));
    expect(trackMock.mock.calls.filter(([name]) => name === "install_answer")).toHaveLength(1);
  });

  it("shows exact link target for download_location help", () => {
    render(
      <ExportInstallGuide
        result={{ platform: "android", mode: "apk", fileName: "help.apk", downloadSessionId: "s-help-1" }}
        onClose={vi.fn()}
        deviceTypeOverride="mobile"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "막혔어요" }));
    fireEvent.click(screen.getByRole("button", { name: "다운로드 위치 못 찾음" }));
    expect(screen.getByRole("link", { name: "마이페이지에서 무료로 다시 받기" }).getAttribute("href")).toBe("/account#exports");
  });
});
