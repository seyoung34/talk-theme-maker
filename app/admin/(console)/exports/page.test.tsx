import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ExportHistoryPage from "../export-history/page";
import AdminExportsPage from "./page";

const mocks = vi.hoisted(() => ({
  admin: vi.fn(), redirect: vi.fn(), diagnostics: vi.fn(), catalog: vi.fn(), usage: vi.fn(),
}));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/supabase/auth", () => ({ requireAdmin: mocks.admin }));
vi.mock("@/lib/admin/loadExportDiagnostics", () => ({ loadExportDiagnostics: mocks.diagnostics }));
vi.mock("@/lib/admin/loadExportCatalogObservation", () => ({ loadExportCatalogObservation: mocks.catalog }));
vi.mock("@/lib/admin/loadExportTemplateUsage", () => ({ loadExportTemplateUsage: mocks.usage }));
vi.mock("@/components/admin/ExportHistory", () => ({ ExportHistory: () => <p>history list</p> }));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const page = async (params: Record<string, string>) => render(await AdminExportsPage({ searchParams: Promise.resolve(params) }));

it("renders the history tab without running any diagnostics query", async () => {
  await page({ tab: "history", job: "abc" });
  expect(screen.getByText("history list")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "내역" })).toHaveAttribute("aria-current", "page");
  expect(mocks.admin).toHaveBeenCalledWith("/admin/exports?tab=history&job=abc");
  for (const load of [mocks.diagnostics, mocks.catalog, mocks.usage]) expect(load).not.toHaveBeenCalled();
});

it("defaults to diagnostics, links job IDs to their history preview and skips the history list", async () => {
  const job = { id: "job-1", platform: "ios", backend: "worker", stage: "build", created_at: "2026-01-01T00:00:00Z" };
  mocks.diagnostics.mockResolvedValue({ ok: true, value: { summary: [], failures: [], catalog: [], recent: [], stale: [job], stale_count: 1 } });
  mocks.catalog.mockResolvedValue({ ok: false });
  mocks.usage.mockResolvedValue({ ok: false });
  await page({});
  expect(screen.getByRole("link", { name: "진단" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("link", { name: "job-1" })).toHaveAttribute("href", "/admin/exports?tab=history&job=job-1");
  expect(screen.queryByText("history list")).toBeNull();
});

it("redirects the old history address and keeps its query", async () => {
  await ExportHistoryPage({ searchParams: Promise.resolve({ platform: "ios", q: "abc" }) });
  expect(mocks.redirect).toHaveBeenCalledWith("/admin/exports?platform=ios&q=abc&tab=history");
});
