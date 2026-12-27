import { renderToString } from "react-dom/server";
import GuidePage from "@/app/guide/page";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { appThemeFileNotice } from "@/lib/runtime/appChannel";
import GuideClient from "./GuideClient";

const { track, channel } = vi.hoisted(() => ({
  track: vi.fn(), channel: { isAndroidPlayApp: false },
}));
vi.mock("@/components/layout/SiteHeader", () => ({ default: () => null }));
vi.mock("@/lib/analytics/ga4", () => ({ trackAnalyticsEvent: track }));
vi.mock("@/components/runtime/AppChannelProvider", () => ({ useAppChannel: () => channel }));
vi.mock("./EasyStepMedia", () => ({ EasyStepMediaFrame: ({ label }: { label: string }) => <span>{label}</span> }));

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/guide");
  channel.isAndroidPlayApp = false;
  vi.clearAllMocks();
});

it("기기 전환과 방문 기록 이동 시 공통 편집을 유지하고 적용 단계와 목차를 바꾼다", () => {
  const { container } = render(<GuideClient initialPlatform="android" />);
  const first = container.querySelector("#step-1");
  expect(first).toHaveTextContent("AI 테마 생성");
  expect(screen.getByText("AI 테마 생성으로 시작하려면 화면").closest("details")).toBeInTheDocument();
  expect(container.querySelector("#step-8")).toHaveTextContent("설치를 멈추고");
  expect(container).not.toHaveTextContent(/그냥 진행|무시하고 설치/);
  fireEvent.mouseDown(screen.getByRole("tab", { name: "iOS" }), { button: 0 });
  expect(window.location.search).toBe("?platform=ios");
  expect(container.querySelector("#step-1")).toBe(first);
  expect(container.querySelector("#step-7")).toHaveTextContent(".ktheme");
  expect(container.querySelector("#step-8")).toHaveTextContent("Safari");
  expect(screen.getByRole("link", { name: /받은 파일 찾기/ })).toHaveAttribute("href", "#step-8");
  expect(container.querySelector("#step-9")).toHaveTextContent("나에게");
  expect(track).toHaveBeenLastCalledWith("install_guide_viewed", { platform: "ios" });
  window.history.replaceState(null, "", "/guide");
  fireEvent(window, new PopStateEvent("popstate"));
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

it("두 기기의 적용 본문을 서버에서 렌더하고 쿼리로 아이폰을 선택한다", async () => {
  const page = await GuidePage({ searchParams: Promise.resolve({ platform: "ios" }) });
  const html = renderToString(page);
  expect(html).toContain("아이폰용 테마 이름");
  expect(html).toContain("갤럭시용 앱 이름");
  expect(html.match(/id="step-7"/g)).toHaveLength(1);
  const { container } = render(page);
  expect(screen.getByRole("tab", { name: "iOS" })).toHaveAttribute("aria-selected", "true");
  expect(container.querySelector("#step-7")).toHaveTextContent(".ktheme");
});

it("본문 링크의 위치와 목적지를 기록하고 상단에서 적용 기기를 바꾼다", () => {
  const { container } = render(<GuideClient initialPlatform="android" />);
  for (const [destination, sources] of [
    ["template", ["hero", "step_1", "step_6", "footer"]],
    ["edit", ["hero", "step_6", "footer"]],
  ] as const) {
    const links = container.querySelectorAll(`a[href="/${destination}"]`);
    expect(links).toHaveLength(sources.length);
    links.forEach((link, index) => {
      link.addEventListener("click", (event) => event.preventDefault());
      fireEvent.click(link);
      expect(track).toHaveBeenLastCalledWith("growth_cta_clicked", {
        page_type: "guide", page_key: "guide", cta: `${sources[index]}_${destination}`, platform: "android",
      });
    });
  }
  expect(screen.getAllByRole("link", { name: /Google Play 프로텍트/ })).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "아이폰" }));
  expect(window.location.search).toBe("?platform=ios");
  expect(container.querySelector("#step-9")).toHaveTextContent("나에게");
});

it("아이폰 문제 해결로 직접 들어온 뒤 7단계로 이동해도 아이폰 안내를 유지한다", () => {
  window.history.replaceState(null, "", "/guide#ios-troubleshooting");
  const { container } = render(<GuideClient initialPlatform="android" />);
  expect(window.location.search + window.location.hash).toBe("?platform=ios#ios-troubleshooting");
  window.history.pushState(null, "", "#step-7");
  fireEvent(window, new HashChangeEvent("hashchange"));
  expect(container.querySelector("#step-7")).toHaveTextContent(".ktheme");
  expect(screen.getByRole("tab", { name: "iOS" })).toHaveAttribute("aria-selected", "true");
});
