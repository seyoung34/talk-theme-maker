import { afterEach, expect, it, vi } from "vitest";
import { restoreTemplateAiProject } from "./restoreTemplateAiProject";
import fixture from "./fixtures/fake-provider-result.json";
const mocks = vi.hoisted(() => ({ download: vi.fn(), assemble: vi.fn() }));
vi.mock("./client", () => ({ downloadAiJobResult: mocks.download }));
vi.mock("./applyToEditor", () => ({ assembleEngineResultForEditor: mocks.assemble }));
vi.mock("./aiProject", async original => ({ ...await original<typeof import("./aiProject")>(), captureBaseline: () => ({ bubble_me_1: "original" }) }));
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });
it("restores panel metadata and original baseline without receiving the saved draft", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ engineJobId: fixture.jobId, concept: "고양이", thread: [] })));
  mocks.download.mockResolvedValue({ manifest: fixture, files: new Map() });
  mocks.assemble.mockResolvedValue({ ok: true, manifest: fixture, roleDraft: {} });
  const panel = await restoreTemplateAiProject(fixture.jobId, "ios", "basic");
  expect(panel).toMatchObject({ jobId: fixture.jobId, prompt: "고양이", baseline: { bubble_me_1: "original" } });
});
it.each([403, 404, 500])("silently skips inaccessible metadata (%s)", async status => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status })));
  expect(await restoreTemplateAiProject("job", "ios", "basic")).toBeUndefined();
  expect(mocks.download).not.toHaveBeenCalled();
});
it("silently skips expired engine files", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ engineJobId: "job" })));
  mocks.download.mockRejectedValue(new Error("expired"));
  expect(await restoreTemplateAiProject("job", "ios", "basic")).toBeUndefined();
});
