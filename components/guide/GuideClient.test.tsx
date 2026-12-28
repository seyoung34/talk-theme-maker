import { existsSync } from "node:fs";
import { renderToString } from "react-dom/server";
import GuidePage from "@/app/guide/page";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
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
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it("기기 전환과 방문 기록 이동 시 공통 편집을 유지하고 적용 단계와 목차를 바꾼다", () => {
  const { container } = render(<GuideClient initialPlatform="android" />);
  const first = container.querySelector("#step-1");
  expect(first).toHaveTextContent("AI 테마 생성");
  expect(screen.getByText("AI 테마 생성으로 시작하려면 화면").closest("details")).toBeInTheDocument();
  expect(container.querySelector("#step-8")).toHaveTextContent("파일 이름과 출처를 확인하고");
  const shots = Array.from(container.querySelectorAll("#step-8 img"), (image) => image.getAttribute("src")!);
  expect(shots).toHaveLength(8);
  for (const src of shots) expect(existsSync(`public${src}`), src).toBe(true);
  expect(container.querySelector('a[href^="/guide/"]')).toBeNull();
  fireEvent.click(screen.getAllByRole("button", { name: "아이폰" })[1]);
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
  expect(container.firstElementChild).toHaveClass("min-h-screen", "bg-[var(--tt-canvas)]");
  expect(container).toHaveTextContent("··· → 계정에 저장 → 테마 저장");
  expect(screen.getByText(appThemeFileNotice)).toBeInTheDocument();
  expect(screen.getAllByRole("link")).toHaveLength(1);
  expect(screen.getByRole("link")).toHaveAttribute("href", "/template");
  expect(container).not.toHaveTextContent(/다운로드|QR|APK/);
  expect(track).not.toHaveBeenCalled();
});

it("두 기기의 적용 본문을 서버에서 렌더하고 쿼리로 아이폰을 선택한다", async () => {
  const page = await GuidePage({ searchParams: Promise.resolve({ platform: "ios" }) });
  const html = renderToString(page);
  expect(html).toContain("아이폰용 테마 이름");
  expect(html).toContain("갤럭시용 앱 이름");
  const ids = Array.from(html.matchAll(/ id="([^"]+)"/g), (match) => match[1]);
  expect(new Set(ids).size).toBe(ids.length);
  expect(html.match(/id="step-7"/g)).toHaveLength(1);
  const { container } = render(page);
  expect(screen.getAllByRole("button", { name: "아이폰" })[0]).toHaveAttribute("aria-pressed", "true");
  expect(container.querySelector("#step-7")).toHaveTextContent(".ktheme");
});

it("본문 링크의 위치와 목적지를 기록하고 상단에서 적용 기기를 바꾼다", () => {
  const { container } = render(<GuideClient initialPlatform="android" />);
  for (const [destination, sources] of [
    ["template", ["hero", "step_1", "step_6", "footer"]],
    ["edit", ["hero", "footer"]],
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
  fireEvent.click(screen.getAllByRole("button", { name: "아이폰" })[0]);
  expect(window.location.search).toBe("?platform=ios");
  expect(container.querySelector("#step-9")).toHaveTextContent("나에게");
});

it("아이폰 문제 해결로 직접 들어온 뒤 7단계로 이동해도 아이폰 안내를 유지한다", () => {
  window.history.replaceState(null, "", "/guide#ios-troubleshooting");
  const { container } = render(<GuideClient initialPlatform="android" />);
  expect(track).toHaveBeenCalledTimes(1);
  expect(window.location.search + window.location.hash).toBe("?platform=ios#ios-troubleshooting");
  window.history.pushState(null, "", "#step-7");
  fireEvent(window, new HashChangeEvent("hashchange"));
  expect(container.querySelector("#step-7")).toHaveTextContent(".ktheme");
  expect(screen.getAllByRole("button", { name: "아이폰" })[0]).toHaveAttribute("aria-pressed", "true");
});

it("갤럭시 문제 해결 링크가 아이폰 쿼리보다 우선하고 수동 전환 시 해시를 지운다", () => {
  window.history.replaceState(null, "", "/guide?platform=ios#android-troubleshooting");
  render(<GuideClient initialPlatform="ios" />);
  expect(window.location.search).toBe("?platform=android");
  expect(screen.getByRole("link", { name: "문제가 생겼을 때" })).toHaveAttribute("href", "#android-troubleshooting");
  fireEvent.click(screen.getAllByRole("button", { name: "아이폰" })[0]);
  expect(window.location.hash).toBe("");
  expect(window.location.search).toBe("?platform=ios");
});

it("문서 끝에서는 목차의 마지막 항목을 표시하고 위로 올라가면 지나온 단계로 되돌린다", () => {
  let notify: (entries: { isIntersecting: boolean; target: Element }[]) => void = () => {};
  vi.stubGlobal("IntersectionObserver", class {
    // next/link도 관찰자를 만들므로 목차용만 잡는다.
    constructor(callback: typeof notify, options?: { rootMargin?: string }) { if (options?.rootMargin?.includes("-80%")) notify = callback; }
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  vi.stubGlobal("innerHeight", 1200);
  vi.stubGlobal("scrollY", 1000);
  vi.spyOn(document.documentElement, "scrollHeight", "get").mockReturnValue(5000);
  const { container } = render(<GuideClient initialPlatform="android" />);
  const current = () => container.querySelector('nav [aria-current="location"]')?.getAttribute("href");
  act(() => notify([{ isIntersecting: true, target: container.querySelector("#step-8")! }]));
  expect(current()).toBe("#step-8");
  vi.stubGlobal("scrollY", 3800);
  fireEvent.scroll(window);
  expect(current()).toBe("#android-troubleshooting");
  vi.stubGlobal("scrollY", 3000);
  fireEvent.scroll(window);
  expect(current()).toBe("#step-8");
});
