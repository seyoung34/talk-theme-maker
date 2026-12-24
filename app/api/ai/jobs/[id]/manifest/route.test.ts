import { beforeEach, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";
import fixture from "@/lib/theme/engineResult/fixtures/fake-provider-result.json";
import { GET } from "./route";

const mocks = vi.hoisted(() => ({ access: vi.fn(), find: vi.fn(), fetch: vi.fn() }));
vi.mock("@/lib/billing/generationCredits", () => ({ findGeneration: mocks.find }));
vi.mock("@/lib/theme/server/aiGenerationHistory", () => ({
  historyBestEffort: async () => {}, saveHistoryManifest: vi.fn(), hydrateHistoryConcept: vi.fn(),
}));
vi.mock("@/lib/theme/server/aiEngineProxy", () => ({
  requireAiPilotAccess: mocks.access,
  getEngineConfig: () => ({ baseUrl: "https://engine.invalid" }),
  isValidJobId: () => true,
  getEngineHeaders: async () => ({}), fetchEngine: mocks.fetch,
  readEngineJson: (response: Response) => response.json(), engineStatus: (status: number) => status,
  engineFetchError: () => NextResponse.json({}, { status: 502 }), engineNotConfiguredResponse: vi.fn(),
}));
beforeEach(() => {
  vi.clearAllMocks();
  mocks.access.mockResolvedValue({ ok: true, ownerRef: "owner" });
  mocks.find.mockResolvedValue({ id: "owned" });
});
const get = () => GET(new Request("https://app.invalid/api/ai/jobs/job/manifest"), { params: Promise.resolve({ id: fixture.jobId }) });

it("passes signed asset fields with private no-store", async () => {
  const manifest = structuredClone(fixture);
  const fields = { signedUrl: "https://storage.googleapis.com/bucket/asset?signature=secret", signedUrlExpiresAt: "2027-01-01T00:00:00Z" };
  Object.assign(manifest.assets[0], fields);
  mocks.fetch.mockResolvedValue(Response.json(manifest));
  const response = await get();
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect((await response.json()).assets[0]).toMatchObject(fields);
});

it("marks access failures private no-store as well", async () => {
  mocks.access.mockResolvedValue({ ok: false, response: NextResponse.json({}, { status: 403 }) });
  const response = await get();
  expect(response.status).toBe(403);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
});
