import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import AccountClient from "./AccountClient";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/layout/SiteHeader", () => ({ default: () => null }));
vi.mock("@/components/account/AccountCarousel", () => ({ default: ({ pages }: { pages: React.ReactNode }) => <>{pages}</> }));
vi.mock("@/lib/billing/signupBonusClient", () => ({ claimSignupBonusFromClient: vi.fn().mockResolvedValue(null) }));

afterEach(() => vi.unstubAllGlobals());

it.each(["android", "ios"])("shows status refresh without cancellation for a pending %s export", async (platform) => {
  const fetchMock = vi.fn(async (url: string) => ({
    ok: true,
    headers: new Headers({ "content-type": "application/json" }),
    json: async () => url === "/api/me" ? {
      user: { id: "u", email: "test@example.com" }, credits: 1, ledger: [],
      exports: [{ id: "job-1", platform, status: "pending", export_name: "Pending theme", export_mode: platform === "ios" ? "ktheme" : "apk", credit_cost: 1, created_at: "2026-12-24T00:00:00Z" }],
    } : { status: "pending" },
  }));
  vi.stubGlobal("fetch", fetchMock);
  render(<AccountClient />);
  const refresh = await screen.findByRole("button", { name: "상태 확인" });
  expect(screen.queryByRole("button", { name: /내보내기 취소|작업 취소/ })).toBeNull();
  fireEvent.click(refresh);
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(`/api/export/${platform}/status?jobId=job-1`, { cache: "no-store" }));
  expect(fetchMock.mock.calls.every(([url]) => !url.includes("/cancel"))).toBe(true);
});
