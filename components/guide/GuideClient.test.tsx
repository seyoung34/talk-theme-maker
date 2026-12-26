import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { appThemeFileNotice } from "@/lib/runtime/appChannel";
import GuideClient from "./GuideClient";

const { push, track, channel } = vi.hoisted(() => ({
  push: vi.fn(), track: vi.fn(), channel: { isAndroidPlayApp: false },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/analytics/ga4", () => ({ trackAnalyticsEvent: track }));
vi.mock("@/components/runtime/AppChannelProvider", () => ({ useAppChannel: () => channel }));
vi.mock("./EasyStepMedia", () => ({ EasyStepMediaFrame: ({ label }: { label: string }) => <span>{label}</span> }));

afterEach(() => {
  cleanup();
  channel.isAndroidPlayApp = false;
  vi.clearAllMocks();
});

it("기기 전환과 방문 기록 이동 시 공통 편집을 유지하고 적용 단계와 목차를 바꾼다", () => {
  const { container, rerender } = render(<GuideClient initialPlatform="android" />);
  const first = container.querySelector("#step-1");
  expect(first).toHaveTextContent("AI 테마 생성");
  expect(screen.getByText("AI 테마 생성으로 시작하려면 화면").closest("details")).toBeInTheDocument();
  expect(container.querySelector("#step-8")).toHaveTextContent("설치를 멈추고");
  expect(container).not.toHaveTextContent(/그냥 진행|무시하고 설치/);
  fireEvent.mouseDown(screen.getByRole("tab", { name: "iOS" }), { button: 0 });
  expect(push).toHaveBeenCalledWith("/guide?platform=ios", { scroll: false });
  rerender(<GuideClient initialPlatform="ios" />);
  expect(container.querySelector("#step-1")).toBe(first);
  expect(container.querySelector("#step-7")).toHaveTextContent(".ktheme");
  expect(container.querySelector("#step-8")).toHaveTextContent("Safari");
  expect(screen.getByRole("link", { name: /받은 파일 찾기/ })).toHaveAttribute("href", "#step-8");
  expect(container.querySelector("#step-9")).toHaveTextContent("나에게");
  expect(track).toHaveBeenLastCalledWith("install_guide_viewed", { platform: "ios" });
  rerender(<GuideClient initialPlatform="android" />);
  expect(container.querySelector("#step-9")).toBeNull();
  expect(track).toHaveBeenLastCalledWith("install_guide_viewed", { platform: "android" });
});

it("앱에서는 계정 저장과 공용 파일 안내만 제공한다", () => {
  channel.isAndroidPlayApp = true;
  const { container } = render(<GuideClient initialPlatform="android" />);
  expect(container).toHaveTextContent("··· → 계정에 저장 → 테마 저장");
  expect(screen.getByText(appThemeFileNotice)).toBeInTheDocument();
  expect(screen.getAllByRole("link")).toHaveLength(1);
  expect(screen.getByRole("link")).toHaveAttribute("href", "/template");
  expect(container).not.toHaveTextContent(/다운로드|QR/);
  expect(track).not.toHaveBeenCalled();
});
