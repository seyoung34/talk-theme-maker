import TemplateAiPromptBar from "../template/TemplateAiPromptBar";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { dismissTopLayer } from "@/lib/runtime/appBack";
import type { AppChannel } from "@/lib/runtime/appChannel";
import { AppChannelProvider } from "./AppChannelProvider";
import { AppTabBar } from "./AppTabBar";

const nav = vi.hoisted(() => ({ pathname: "/template", search: "", replace: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname, useSearchParams: () => new URLSearchParams(nav.search), useRouter: () => ({ replace: nav.replace, push: vi.fn() }) }));
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

function show(pathname: string, search = "", channel: AppChannel = "android-play") {
  nav.pathname = pathname;
  nav.search = search;
  return render(<AppChannelProvider initialChannel={channel}><AppTabBar /></AppChannelProvider>);
}

it.each([["/template", "", "테마 템플릿"], ["/template", "tab=basic", "테마 템플릿"], ["/template", "tab=ai", "AI 테마 생성"], ["/template", "tab=personal", "내 템플릿"], ["/account", "", "마이"]])("marks the current tab on %s?%s", (pathname, search, label) => {
  show(pathname, search);
  expect(screen.getAllByRole("link")).toHaveLength(4);
  expect(screen.getByRole("link", { name: label })).toHaveAttribute("aria-current", "page");
});
it.each(["/edit", "/login", "/login/reset-password", "/account/inquiries", "/credits", "/guide"])("is hidden on %s", (pathname) => {
  show(pathname);
  expect(screen.queryByRole("navigation")).toBeNull();
});
it("never renders on web", () => {
  show("/template", "", "web");
  expect(screen.queryByRole("navigation")).toBeNull();
});
it("returns to the template tab before the app is minimized", () => {
  show("/account");
  expect(dismissTopLayer()).toBe(true);
  expect(nav.replace).toHaveBeenCalledWith("/template?tab=basic");
  cleanup();
  show("/template", "tab=basic");
  expect(dismissTopLayer()).toBe(false);
});

it("lifts only the composer when the visual viewport shrinks", () => {
  const viewport = Object.assign(new EventTarget(), { height: 840, offsetTop: 0 });
  vi.stubGlobal("visualViewport", viewport);
  vi.stubGlobal("innerHeight", 840);
  show("/template", "tab=ai");
  render(<TemplateAiPromptBar platform="android" busy={false} error={null} suggestions={[]} onConceptChange={vi.fn()} onSubmit={vi.fn()} onOpenSuggestion={vi.fn()} />);
  const bar = screen.getByRole("navigation");
  const panel = screen.getByRole("region", { name: "한 줄로 테마 만들기" });
  act(() => {
    screen.getByRole("textbox").focus();
    viewport.height = 500;
    viewport.offsetTop = 20;
    viewport.dispatchEvent(new Event("resize"));
  });
  expect(panel.style.bottom).toBe("328px");
  expect(bar).toHaveClass("fixed", "bottom-0");
  expect(bar).not.toBeVisible();
  act(() => {
    vi.stubGlobal("innerHeight", 500);
    viewport.offsetTop = 0;
    window.dispatchEvent(new Event("resize"));
  });
  expect(bar.style.bottom).toBe("-340px");
  expect(panel.style.bottom).toBe("8px");
  act(() => {
    vi.stubGlobal("innerHeight", 840);
    viewport.height = 840;
    viewport.offsetTop = 0;
    viewport.dispatchEvent(new Event("resize"));
  });
  expect(bar).toBeVisible();
  expect(panel.style.bottom).not.toBe("328px");
});
