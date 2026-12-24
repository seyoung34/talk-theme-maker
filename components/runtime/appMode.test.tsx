import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AppChannelProvider } from "./AppChannelProvider";
import GuideClient from "@/components/guide/GuideClient";
import LandingClient from "@/components/landing/LandingClient";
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
  expect(screen.getByText("이벤트 코드가 있나요?")).toBeTruthy();
});
it("replaces even a direct install guide mount with the saved notice", () => {
  const { container } = render(mode("android-play", <ExportInstallGuide result={{ platform: "android", mode: "apk", fileName: "theme.apk", downloadSessionId: "test", exportJobId: "test" }} onClose={vi.fn()} deviceTypeOverride="desktop" />));
  expect(screen.getByText(/내 계정에 테마가 저장되었어요/)).toBeTruthy();
  expect(container.querySelector("a, svg")).toBeNull();
  expect(container.textContent).not.toContain(".apk");
});
it("does not mount external billing or promotion code UI in Play mode", () => {
  render(mode("android-play", <CreditsClient />));
  expect(screen.getByText("Google Play 인앱결제를 준비 중이에요")).toBeTruthy();
  expect(document.querySelector('a[href*="groble"], input')).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});
it.each(["web", "android-play"] as const)("keeps account history web-only in %s", async channel => {
  render(mode(channel, <AccountClient />));
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  const message = screen.queryByText("완성된 Android 테마 파일은 모바일 브라우저(talktheme.shop) 마이페이지에서 받을 수 있어요.");
  expect(Boolean(message)).toBe(channel === "android-play");
  if (channel === "android-play") expect(document.querySelector('a[href*="credits"]')).toBeNull();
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
  await screen.findByText("Google Play 인앱결제를 준비 중이에요");
  expect(screen.queryByText("충전 상품 선택")).toBeNull();
  view.rerender(mode("web", <AccountClient />));
  expect(await screen.findByText(/완성된 Android 테마 파일은 모바일 브라우저/)).toBeTruthy();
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
it("keeps the shared header on the app landing", () => {
  render(mode("android-play", <LandingClient />));
  expect(screen.getByTestId("site-header")).toBeTruthy();
});
