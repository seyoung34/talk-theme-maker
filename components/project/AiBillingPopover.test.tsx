import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AiBillingPopover } from "./AiBillingPopover";
import { trackAiInteraction } from "@/lib/analytics/aiFunnel";
import { fetchAiEngineConfig } from "@/lib/theme/engineResult/client";
vi.mock("@/lib/analytics/aiFunnel", () => ({ trackAiInteraction: vi.fn() }));
vi.mock("@/lib/theme/engineResult/client", () => ({ fetchAiEngineConfig: vi.fn() }));
beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);
it("shows revision pricing and closes on Escape", async () => {
  render(<AiBillingPopover revision billing={{ credits: 3, generateCost: 2, revisionCost: 1, freeRevisionsPerJob: 2, freeRevisionsRemaining: 1 }} />);
  fireEvent.click(screen.getByRole("button", { name: "크레딧 및 사용 안내" }));
  expect(await screen.findByText("무료 수정 1회 남음")).toBeTruthy();
  expect(screen.getByText("보유 3크레딧")).toBeTruthy();
  expect(screen.getByText(/실패한 수정은 자동 환불/)).toBeTruthy();
  expect(screen.getByText(/매일 1회 무료/)).toBeTruthy();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByText("무료 수정 1회 남음")).toBeNull();
});
it("shows generation refund copy without revision copy for general users", async () => {
  render(<AiBillingPopover billing={{ credits: 3, generateCost: 2, revisionCost: 1, freeRevisionsPerJob: 2, freeRevisionsRemaining: 1 }} />);
  fireEvent.click(screen.getByRole("button", { name: "크레딧 및 사용 안내" }));
  expect(await screen.findByText("생성 예상 2크레딧")).toBeTruthy();
  expect(screen.getByText(/생성 실패 시 예약된 크레딧은 자동 환불돼요\./)).toBeTruthy();
  expect(screen.queryByText(/무료 수정/)).toBeNull();
  expect(screen.queryByText(/실패한 수정/)).toBeNull();
});
it.each([undefined, 0, 5])("reports known credits and omits unknown credits: %s", async credits => {
  const billing = credits === undefined ? undefined : { credits, generateCost: 1, revisionCost: 1, freeRevisionsPerJob: 1, freeRevisionsRemaining: 1 };
  render(<AiBillingPopover billing={billing} />);
  fireEvent.click(screen.getByRole("button", { name: "크레딧 및 사용 안내" }));
  await waitFor(() => expect(trackAiInteraction).toHaveBeenCalledExactlyOnceWith("ai_billing_popover_opened", { context: "edit", revision: false, ...(credits === undefined ? {} : { credits_remaining: credits }) }));
});
it.each(["missing", "failure"])("omits unavailable fetched balance: %s", async scenario => {
  if (scenario === "failure") vi.mocked(fetchAiEngineConfig).mockRejectedValue(new Error("offline"));
  else vi.mocked(fetchAiEngineConfig).mockResolvedValue({ engineConfigured: true, billing: null } as never);
  render(<AiBillingPopover fetchOnOpen context="template" />);
  fireEvent.click(screen.getByRole("button", { name: "크레딧 및 사용 안내" }));
  await waitFor(() => expect(trackAiInteraction).toHaveBeenCalledExactlyOnceWith("ai_billing_popover_opened", { context: "template", revision: false }));
});
