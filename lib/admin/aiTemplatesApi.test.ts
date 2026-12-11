import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/notices/adminApi", () => ({ denyNonAdmin: vi.fn() }));
vi.mock("@/lib/supabase/auth", () => ({ getCurrentAdmin: vi.fn().mockResolvedValue({ user: { id: "actor" } }) }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: vi.fn() }));
import { denyNonAdmin } from "@/lib/notices/adminApi";
import { createAdminClient } from "@/lib/supabase/server";
import { adminTemplates, listTemplates } from "./aiTemplatesApi";
describe("admin AI template API", () => {
  beforeEach(() => vi.clearAllMocks());
  it("denies unauthenticated writes before database access", async () => {
    vi.mocked(denyNonAdmin).mockResolvedValue(new Response(null, { status: 401 }) as never);
    expect((await adminTemplates(new Request("http://localhost", { method: "POST" }))).status).toBe(401);
    expect(createAdminClient).not.toHaveBeenCalled();
  });
  it("returns Korean validation failures", async () => {
    vi.mocked(denyNonAdmin).mockResolvedValue(null);
    vi.mocked(createAdminClient).mockReturnValue({} as never);
    const response = await adminTemplates(new Request("http://localhost", { method: "POST", body: "{}" }));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("슬러그");
  });
  it("filters and orders public results, dropping unknown style only", async () => {
    const query = { select: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), eq: vi.fn().mockResolvedValue({ data: [{ slug: "sample", title: "title", prompt_ko: "prompt", subject_highlight: "", style_template_id: "removed", thumbnail_path: "/images/ai-templates/paper.webp", sort_order: 1, created_by: "secret" }], error: null }) };
    vi.mocked(createAdminClient).mockReturnValue({ from: vi.fn().mockReturnValue(query) } as never);
    const rows = await listTemplates(true);
    expect(query.eq).toHaveBeenCalledWith("is_public", true);
    expect(query.order.mock.calls).toEqual([["sort_order"], ["created_at"]]);
    expect(rows[0]).toMatchObject({ slug: "sample", styleTemplateId: undefined });
    expect(rows[0]).not.toHaveProperty("created_by");
  });
});
