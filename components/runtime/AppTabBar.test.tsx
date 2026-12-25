import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { dismissTopLayer } from "@/lib/runtime/appBack";
import type { AppChannel } from "@/lib/runtime/appChannel";
import { AppChannelProvider } from "./AppChannelProvider";
import { AppTabBar } from "./AppTabBar";

const nav = vi.hoisted(() => ({ pathname: "/template", search: "", replace: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname, useSearchParams: () => new URLSearchParams(nav.search), useRouter: () => ({ replace: nav.replace, push: vi.fn() }) }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

function show(pathname: string, search = "", channel: AppChannel = "android-play") {
  nav.pathname = pathname;
  nav.search = search;
  return render(<AppChannelProvider initialChannel={channel}><AppTabBar /></AppChannelProvider>);
}

it.each([["/template", "", "템플릿"], ["/template", "tab=ai", "AI 만들기"], ["/template", "tab=personal", "내 테마"], ["/account", "", "마이"]])("marks the current tab on %s?%s", (pathname, search, label) => {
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
  expect(nav.replace).toHaveBeenCalledWith("/template");
  cleanup();
  show("/template");
  expect(dismissTopLayer()).toBe(false);
});
