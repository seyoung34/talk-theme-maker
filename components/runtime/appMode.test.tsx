import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AppChannelProvider } from "./AppChannelProvider";
import GuideClient from "@/components/guide/GuideClient";
import SiteFooter from "@/components/layout/SiteFooter";
import { PolicyLink } from "@/components/policy/PolicyLink";
import { AccountSavedThemes } from "@/components/account/AccountSavedThemes";
import { dismissTopLayer } from "@/lib/runtime/appBack";
import CreditsClient from "@/components/billing/CreditsClient";
import AccountClient from "@/components/account/AccountClient";
import InAppBrowserNotice from "@/components/common/InAppBrowserNotice";
import { ExportDialog } from "@/components/project/dialogs/ExportDialog";
import { ExportInstallGuide } from "@/components/project/dialogs/ExportInstallGuide";
import type { AppChannel } from "@/lib/runtime/appChannel";
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/account" }));
vi.mock("@/components/layout/SiteHeader", () => ({ default: () => <header data-testid="site-header" /> }));
vi.mock("@/lib/billing/signupBonusClient", () => ({ claimSignupBonusFromClient: async () => null }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ user: null, credits: 0, exports: [], ledger: [] })));
});
function mode(channel: AppChannel, child: React.ReactNode) { return <AppChannelProvider initialChannel={channel}>{child}</AppChannelProvider>; }
it("keeps the web credit product and promotion UI", () => {
  render(mode("web", <CreditsClient />));
  expect(screen.getByText("충전 상품 선택")).toBeTruthy();
  expect(screen.getByText("이벤트 코드 등록")).toBeTruthy();
});
it("replaces even a direct install guide mount with the saved notice", () => {
  const { container } = render(mode("android-play", <ExportInstallGuide result={{ platform: "android", mode: "apk", fileName: "theme.apk", downloadSessionId: "test", exportJobId: "test" }} onClose={vi.fn()} deviceTypeOverride="desktop" />));
  expect(screen.getByText(/내 계정에 테마가 저장되었어요/)).toBeTruthy();
  expect(container.querySelector("a, svg")).toBeNull();
  expect(container.textContent).not.toContain(".apk");
});
it("shows only the balance and free quota in Play mode", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ user: { id: "u" }, credits: 7, exports: [], ledger: [], exportQuota: { used: 1, limit: 3, remaining: 2, resetsAt: "", overflowMode: "credit" } })));
  render(mode("android-play", <CreditsClient />));
  expect(await screen.findByText("7")).toBeTruthy();
  expect(screen.getByText("2/3회")).toBeTruthy();
  expect(screen.getByText("크레딧 충전은 준비 중이에요.")).toBeTruthy();
  expect(document.querySelector('a[href*="groble"], input')).toBeNull();
  expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toEqual(["/api/me"]);
});
it.each(["web", "android-play"] as const)("names the account theme list for the %s channel", async channel => {
  render(mode(channel, <AccountClient />));
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(await screen.findByText(channel === "web" ? "아직 받은 파일이 없어요" : "아직 저장한 테마가 없어요")).toBeTruthy();
  expect(Boolean(screen.queryByText("충전하기"))).toBe(channel === "web");
});
it.each(["web", "android-play"] as const)("keeps install choices web-only in %s", channel => {
  render(mode(channel, <ExportDialog isExporting={false} isExportQueued={false} isPreparingExport={false} preparationError={null} downloadResult={null}
    platform="android" exportMode="apk" exportName="Theme" progressStep={0} elapsedSeconds={0}
    accountState={null} isAccountLoading={false}
    onClose={vi.fn()} onModeChange={vi.fn()} onNameChange={vi.fn()} onLogin={vi.fn()} onBuyCredits={vi.fn()} onRetryPreparation={vi.fn()} onSubmit={vi.fn()} />));
  expect(Boolean(screen.queryByText("내가 바로 설치"))).toBe(channel === "web");
  if (channel === "android-play") expect(document.querySelector("svg[aria-label*=QR]")).toBeNull();
});
it("suppresses the escape banner in Play mode", () => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Android Instagram TalkThemeAndroid/1");
  render(mode("android-play", <InAppBrowserNotice ready hasRecentWork />));
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("recovers the channel after a static page initializes it as web", async () => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Android TalkThemeAndroid/1");
  const view = render(mode("web", <CreditsClient />));
  await screen.findByText("크레딧 충전은 준비 중이에요.");
  expect(screen.queryByText("충전 상품 선택")).toBeNull();
  view.rerender(mode("web", <AccountClient />));
  expect(await screen.findByText("아직 저장한 테마가 없어요")).toBeTruthy();
});
it("blocks checkout at execution time when a web view gains a native bridge", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ user: { id: "u" }, credits: 1, exports: [], ledger: [] })));
  render(mode("web", <CreditsClient />));
  const buy = await screen.findByRole("button", { name: /원 결제하기/ });
  await waitFor(() => expect(buy).not.toBeDisabled());
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android" };
  fireEvent.click(buy);
  expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).includes("checkout/prepare"))).toBe(false);
  delete window.Capacitor;
});
it("blocks a previously rendered download action when the UA becomes native", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ user: { id: "u" }, credits: 1, ledger: [], exports: [{ id: "job", platform: "android", status: "succeeded", export_name: "Theme", export_mode: "apk", credit_cost: 1, created_at: new Date().toISOString() }] })));
  render(mode("web", <AccountClient />));
  const download = await screen.findByRole("button", { name: "다시 받기" });
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("TalkThemeAndroid/1");
  fireEvent.click(download);
  expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).includes("/download?"))).toBe(false);
});
it.each([false, true])("uses saving-only progress copy (queued=%s)", queued => {
  render(mode("android-play", <ExportDialog isExporting isExportQueued={queued} isPreparingExport={false} preparationError={null} downloadResult={null}
    platform="android" exportMode="apk" exportName="Theme" progressStep={1} elapsedSeconds={2} accountState={null} isAccountLoading={false}
    onClose={vi.fn()} onModeChange={vi.fn()} onNameChange={vi.fn()} onLogin={vi.fn()} onBuyCredits={vi.fn()} onRetryPreparation={vi.fn()} onSubmit={vi.fn()} />));
  expect(screen.getByRole("dialog").textContent).not.toMatch(/APK|다운로드|충전/);
  expect(screen.getByRole("dialog").textContent).toContain("저장");
});
it("embeds the app guide without a nested main", () => {
  const { container } = render(mode("android-play", <main><GuideClient initialPlatform="android" /></main>));
  expect(container.querySelectorAll("main")).toHaveLength(1);
});
it("explains the finished theme file only as text in the app guide", () => {
  const { container } = render(mode("android-play", <GuideClient initialPlatform="android" />));
  expect(screen.getByText(/카카오톡에 적용하는 테마 파일은 앱에서 받을 수 없고/)).toBeTruthy();
  expect(Array.from(container.querySelectorAll("a"), (link) => link.getAttribute("href"))).toEqual(["/template"]);
});
it.each(["web", "android-play"] as const)("shows the footer on web only (%s)", (channel) => {
  const { container } = render(mode(channel, <SiteFooter />));
  expect(Boolean(container.querySelector("footer"))).toBe(channel === "web");
});
it("keeps policies, business info and the non-affiliation notice reachable in the logged-out app account", async () => {
  const { container } = render(mode("android-play", <AccountClient />));
  await screen.findByRole("link", { name: "로그인" });
  const hrefs = Array.from(container.querySelectorAll("a"), (link) => link.getAttribute("href"));
  for (const href of ["/notice", "/guide", "/account/inquiries", "/support", "/terms", "/privacy", "/refund", "/copyright"]) expect(hrefs).toContain(href);
  expect(screen.getByText(/주식회사 카카오와 제휴·후원·협력 관계가 없으며/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "로그아웃" })).toBeNull();
});
it.each([["account", <AccountClient key="a" />], ["my themes", <AccountSavedThemes key="s" />]] as const)("lists saved themes read-only in the app %s", async (_name, child) => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ user: { id: "u" }, credits: 1, ledger: [], exports: [
    { id: "done", platform: "android", status: "succeeded", export_name: "봄 테마", file_name: "spring.apk", application_id: "com.kakao.talk.theme.spring", export_mode: "apk", credit_cost: 1, created_at: new Date().toISOString() },
    { id: "old", platform: "android", status: "succeeded", export_name: null, file_name: "old.apk", export_mode: "apk", credit_cost: 1, created_at: "2020-01-01T00:00:00Z" },
  ] })));
  const { container } = render(mode("android-play", child));
  expect(await screen.findByText("봄 테마")).toBeTruthy();
  expect(screen.getByText("이름 없는 테마")).toBeTruthy();
  expect(container.textContent).not.toMatch(/apk|다시 받기|다운로드|com\.kakao/i);
  expect(container.querySelector("a[download], a[href*='/api/export']")).toBeNull();
  expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).includes("/download"))).toBe(false);
});
it("opens policies in a sheet in the app and in a new tab on web", async () => {
  const web = render(mode("web", <PolicyLink slug="terms">약관</PolicyLink>));
  expect(screen.getByRole("link", { name: "약관" })).toHaveAttribute("target", "_blank");
  web.unmount();
  render(mode("android-play", <><input defaultValue="입력한 이메일" aria-label="이메일" /><PolicyLink slug="terms">약관</PolicyLink></>));
  expect(screen.queryByRole("link")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "약관" }));
  expect(await screen.findByRole("dialog", { name: "이용약관" })).toBeTruthy();
  expect(await screen.findByText(/^시행일/, {}, { timeout: 5000 })).toBeTruthy();
  act(() => { expect(dismissTopLayer()).toBe(true); });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByLabelText("이메일")).toHaveValue("입력한 이메일");
});
