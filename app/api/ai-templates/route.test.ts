import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/admin/aiTemplatesApi", () => ({ listTemplates: vi.fn() }));
import { listTemplates } from "@/lib/admin/aiTemplatesApi";
import { GET } from "./route";
describe("public AI templates", () => {
  beforeEach(() => vi.resetAllMocks());
  it("requests only public templates and caches successful empty lists", async () => {
    vi.mocked(listTemplates).mockResolvedValue([]);
    const response = await GET();
    expect(listTemplates).toHaveBeenCalledWith(true);
    expect(await response.json()).toEqual({ templates: [] });
    expect(response.headers.get("Cache-Control")).toBe("public, s-maxage=60, stale-while-revalidate=300");
  });
  it("does not cache database failures", async () => {
    vi.mocked(listTemplates).mockRejectedValue(new Error("private details"));
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("private details");
    expect(response.headers.get("Cache-Control")).toBeNull();
  });
});
